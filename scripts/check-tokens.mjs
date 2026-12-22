#!/usr/bin/env node
// 设计 token 门禁：组件只许读 var.css 的 Scale / Semantic / Derived / Domain 层与本组件 --mw-* 局部变量。
// 规则与理由见 ../DESIGN.md「门禁」。CLI：node scripts/check-tokens.mjs；vitest 经 check-tokens.test.ts 调用。
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const coreSrc = join(root, "packages", "core", "src");
const vueSrc = join(root, "packages", "vue", "src");
const reactSrc = join(root, "packages", "react", "src");
const mpSrc = join(root, "packages", "mp", "src");

const FLOATING = new Set([
  "ActionMenu", "AsyncSearchSelect", "ColorPicker", "ConfirmHost", "DatePicker", "Dialog",
  "HoverCard", "Menu", "MultiSelect", "Popover", "SearchableMultiSelect", "SearchableSelect",
  "Select", "ToastHost", "UserSelect",
  "action-menu", "async-search-select", "color-picker", "confirm-host", "date-picker", "dialog",
  "hover-card", "menu", "multi-select", "popover", "searchable-multi-select", "searchable-select",
  "select", "toast-host", "user-select",
  "MpBackButton", "MpTabBar", "MpComposer", "MpSheet", "MpActionSheet", "MpSelectSheet",
  "MpConfirmHost", "MpToastHost", "navigation", "overlays", "controls", "patterns",
]);
const OPAQUE_BG = /var\(--bg-(surface|raised|sunken|canvas)\)/;
const RAW_CHECKED_PROPS =
  /^(padding|padding-[a-z-]+|margin|margin-[a-z-]+|gap|row-gap|column-gap|border-radius|border-[a-z-]*-radius|font-size|line-height|letter-spacing|box-shadow|outline-offset|font-weight|transition|transition-duration|transition-delay|animation|animation-duration)$/;
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d|\bhsla?\(|\boklch\(|\boklab\(|\b(?:white|black)\b/;
const ALLOWED_EXTERNAL = [/^--reka-/, /^--radix-/, /^--tw-/];
const PI_ICON = /\bpi-[a-z0-9-]+\b|\bprimeicons\b/;
const TEST_FILE_RE = /\.(test|dom\.test)\.(ts|tsx|js|jsx|mjs)$/;

export function scanPiIcons(file, text) {
  const out = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(PI_ICON);
    if (m) out.push({ file, line: i + 1, rule: "no-pi-icon", detail: m[0] });
  }
  return out;
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "dist" || name === "node_modules") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function stripCssComments(css) {
  let out = "";
  let quote = "";
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < css.length) {
        out += css[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = "";
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      out += "  ";
      i += 2;
      while (i < css.length && !(css[i] === "*" && css[i + 1] === "/")) {
        out += css[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i < css.length) {
        out += "  ";
        i += 1;
      }
      continue;
    }
    out += ch;
  }
  return out;
}

function stripTsComments(code) {
  let out = "";
  let quote = "";
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < code.length) {
        out += code[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = "";
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      out += "  ";
      i += 2;
      while (i < code.length && !(code[i] === "*" && code[i + 1] === "/")) {
        out += code[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i < code.length) {
        out += "  ";
        i += 1;
      }
      continue;
    }
    if (ch === "/" && code[i + 1] === "/") {
      out += "  ";
      i += 2;
      while (i < code.length && code[i] !== "\n") {
        out += " ";
        i += 1;
      }
      if (i < code.length) out += "\n";
      continue;
    }
    out += ch;
  }
  return out;
}

function styleBlocks(file) {
  const text = readFileSync(file, "utf8");
  if (!file.endsWith(".vue")) return [{ css: text, offset: 0 }];
  const blocks = [];
  const re = /<style\b[^>]*>([\s\S]*?)<\/style>/g;
  let m;
  while ((m = re.exec(text))) {
    const offset = text.slice(0, m.index + m[0].indexOf(">") + 1).split("\n").length - 1;
    blocks.push({ css: m[1], offset });
  }
  return blocks;
}

function lineIndexAt(text, pos) {
  let line = 0;
  for (let i = 0; i < pos && i < text.length; i += 1) {
    if (text[i] === "\n") line += 1;
  }
  return line;
}

function findTopLevelColon(chunk) {
  let quote = "";
  let parenDepth = 0;
  for (let i = 0; i < chunk.length; i += 1) {
    const ch = chunk[i];
    if (quote) {
      if (ch === "\\" && i + 1 < chunk.length) i += 1;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === "(") parenDepth += 1;
    else if (ch === ")" && parenDepth > 0) parenDepth -= 1;
    else if (ch === ":" && parenDepth === 0) return i;
  }
  return -1;
}

export function parseCssDeclarations(css) {
  const out = [];
  const text = stripCssComments(css);
  const blockStack = [];
  let chunkStart = 0;
  let quote = "";
  let parenDepth = 0;

  const pushDecl = (start, end) => {
    const chunk = text.slice(start, end);
    const colon = findTopLevelColon(chunk);
    if (colon <= 0) return;
    const prop = chunk.slice(0, colon).trim();
    if (!/^-?-?[a-z][a-z0-9-]*$/i.test(prop)) return;
    const lead = chunk.length - chunk.trimStart().length;
    out.push({
      prop,
      value: chunk.slice(colon + 1).trim(),
      line: lineIndexAt(text, start + lead),
      endLine: lineIndexAt(text, end),
      selectors: blockStack.filter(Boolean),
    });
  };

  for (let i = 0; i <= text.length; i += 1) {
    const ch = text[i];
    if (i < text.length && quote) {
      if (ch === "\\" && i + 1 < text.length) i += 1;
      else if (ch === quote) quote = "";
      continue;
    }
    if (i < text.length && (ch === "'" || ch === '"')) {
      quote = ch;
      continue;
    }
    if (i < text.length && ch === "(") {
      parenDepth += 1;
      continue;
    }
    if (i < text.length && ch === ")" && parenDepth > 0) {
      parenDepth -= 1;
      continue;
    }
    if (parenDepth > 0 && i < text.length) continue;

    if (ch === "{") {
      const selector = text.slice(chunkStart, i).trim();
      blockStack.push(selector);
      chunkStart = i + 1;
    } else if (ch === ";") {
      pushDecl(chunkStart, i);
      chunkStart = i + 1;
    } else if (ch === "}" || i === text.length) {
      pushDecl(chunkStart, i);
      if (ch === "}" && blockStack.length) blockStack.pop();
      chunkStart = i + 1;
    }
  }
  return out;
}

function parseVarAt(str, startIdx) {
  // startIdx 指向 "var("
  let depth = 0;
  let quote = "";
  let commaIdx = -1;
  for (let i = startIdx + 3; i < str.length; i += 1) {
    const ch = str[i];
    if (quote) {
      if (ch === "\\" && i + 1 < str.length) i += 1;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        const namePart = commaIdx >= 0 ? str.slice(startIdx + 4, commaIdx) : str.slice(startIdx + 4, i);
        const fallback = commaIdx >= 0 ? str.slice(commaIdx + 1, i).trim() : null;
        return {
          name: namePart.trim(),
          fallback,
          endIdx: i + 1,
          raw: str.slice(startIdx, i + 1),
        };
      }
    } else if (ch === "," && depth === 1 && commaIdx < 0) {
      commaIdx = i;
    }
  }
  return null;
}

export function extractVarCalls(value, ignoreQuotes = false) {
  const calls = [];
  let quote = "";
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (!ignoreQuotes && quote) {
      if (ch === "\\" && i + 1 < value.length) i += 1;
      else if (ch === quote) quote = "";
      continue;
    }
    if (!ignoreQuotes && (ch === "'" || ch === '"')) {
      quote = ch;
      continue;
    }
    if (value.startsWith("var(", i) && (i === 0 || !/[a-zA-Z0-9_-]/.test(value[i - 1]))) {
      const parsed = parseVarAt(value, i);
      if (parsed && /^--[a-zA-Z0-9-]+$/.test(parsed.name)) {
        calls.push({ ...parsed, start: i });
        i = parsed.endIdx - 1;
      }
    }
  }
  return calls;
}

function stripNotPseudos(selector) {
  let out = "";
  for (let i = 0; i < selector.length; i += 1) {
    if (selector.startsWith(":not(", i)) {
      let depth = 0;
      let j = i + 4;
      for (; j < selector.length; j += 1) {
        if (selector[j] === "(") depth += 1;
        else if (selector[j] === ")") {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      i = j;
      continue;
    }
    out += selector[i];
  }
  return out;
}

function selectorTargetsFrost(selectors) {
  return selectors.some((sel) => /\.mw-frost\b/.test(stripNotPseudos(sel)));
}

function selectorIsMaximizedDialog(selectors) {
  return selectors.some((sel) => /\.mw-dialog--maximized\b/.test(stripNotPseudos(sel)));
}

function selectorExcludesFrost(selectors) {
  return selectors.some((sel) => /:not\([^)]*\.mw-frost\b[^)]*\)/.test(sel) && !/\.mw-frost\b/.test(stripNotPseudos(sel)));
}

function hasOpaqueOkComment(sourceLines, startLine, endLine) {
  for (let i = startLine; i <= endLine; i += 1) {
    if ((sourceLines[i] ?? "").includes("opaque-ok")) return true;
  }
  return false;
}

function expandValueVariants(value, localAliases, visited = new Set(), cycles = new Set()) {
  const calls = extractVarCalls(value);
  if (!calls.length) return [value];

  const segments = [];
  let cursor = 0;
  for (const call of calls) {
    const start = value.indexOf(call.raw, cursor);
    if (start < 0) continue;
    if (start > cursor) segments.push([value.slice(cursor, start)]);

    const candidates = [];
    if (visited.has(call.name)) {
      cycles.add(call.name);
      if (call.fallback !== null) {
        candidates.push(...expandValueVariants(call.fallback, localAliases, visited, cycles));
      } else {
        candidates.push("");
      }
    } else if (localAliases && localAliases.has(call.name)) {
      const nextVisited = new Set(visited);
      nextVisited.add(call.name);
      for (const defVal of localAliases.get(call.name)) {
        candidates.push(...expandValueVariants(defVal, localAliases, nextVisited, cycles));
      }
      if (call.fallback !== null) {
        candidates.push(...expandValueVariants(call.fallback, localAliases, visited, cycles));
      }
    } else if (call.fallback !== null) {
      candidates.push(...expandValueVariants(call.fallback, localAliases, visited, cycles));
    } else {
      candidates.push(`var(${call.name})`);
    }
    segments.push([...new Set(candidates)]);
    cursor = start + call.raw.length;
  }
  if (cursor < value.length) segments.push([value.slice(cursor)]);

  let combined = [""];
  for (const seg of segments) {
    const next = [];
    for (const prefix of combined) {
      for (const part of seg) {
        next.push(prefix + part);
        if (next.length >= 24) break;
      }
      if (next.length >= 24) break;
    }
    combined = next;
  }
  return combined;
}

function stripSimpleVars(value) {
  return value.replace(/var\(\s*--[a-zA-Z0-9-]+\s*\)/g, "");
}

function detectAliasCycles(localAliases) {
  const reported = new Set();
  const cycles = [];
  const state = new Map(); // 0=unvisited, 1=visiting, 2=done

  const dfs = (name, stack) => {
    const st = state.get(name) ?? 0;
    if (st === 2) return;
    if (st === 1) {
      const idx = stack.indexOf(name);
      const cyclePath = [...stack.slice(idx), name].join(" -> ");
      const key = stack.slice(idx).slice().sort().join(",");
      if (!reported.has(key)) {
        reported.add(key);
        cycles.push({ name, cyclePath });
      }
      return;
    }
    state.set(name, 1);
    const defs = localAliases.get(name) ?? [];
    for (const defVal of defs) {
      const deps = [];
      const collect = (val) => {
        for (const call of extractVarCalls(val)) {
          deps.push(call.name);
          if (call.fallback !== null) collect(call.fallback);
        }
      };
      collect(defVal);
      for (const dep of deps) {
        if (localAliases.has(dep)) dfs(dep, [...stack, name]);
      }
    }
    state.set(name, 2);
  };

  for (const name of localAliases.keys()) dfs(name, []);
  return cycles;
}

function validateVarTokens(value, ctx, out) {
  const { file, line, isDesktop, activeDefined, legacy, checkPalette, paletteRule } = ctx;
  const visit = (expr) => {
    for (const call of extractVarCalls(expr)) {
      const token = call.name;
      const hasFallback = call.fallback !== null;
      if (!ALLOWED_EXTERNAL.some((re) => re.test(token))) {
        if (isDesktop && (token.startsWith("--mp-") || token.startsWith("--mw-mp-"))) {
          out.push({ file, line, rule: "mobile-token-in-desktop", detail: token });
        } else if (token.startsWith("--mw-") && hasFallback) {
          // 组件局部定制钩子带 fallback：放行钩子名本身，继续校验 fallback 内层
        } else if (!activeDefined.has(token)) {
          out.push({ file, line, rule: "undefined-token", detail: token });
        } else if (legacy.has(token)) {
          out.push({ file, line, rule: "legacy-token", detail: token });
        } else if (checkPalette && token.startsWith("--palette-")) {
          out.push({ file, line, rule: paletteRule, detail: token });
        }
      }
      if (hasFallback) visit(call.fallback);
    }
  };
  visit(value);
}

function checkResolvedValue(prop, rawValue, resolvedVariants, ctx, out) {
  const { file, line, isFloating, selectors, sourceLines, startLine, endLine } = ctx;
  if (!prop.startsWith("--")) {
    for (const resolved of resolvedVariants) {
      const bare = stripSimpleVars(resolved);
      if (COLOR_LITERAL.test(bare)) {
        out.push({ file, line, rule: "color-literal", detail: `${prop}: ${rawValue}` });
        break;
      }
    }
  }
  if (RAW_CHECKED_PROPS.test(prop)) {
    let hitLength = false;
    let hitDuration = false;
    let hitWeight = false;
    for (const resolved of resolvedVariants) {
      const bare = stripSimpleVars(resolved);
      if (!hitLength && !/^(transition|animation)/.test(prop)) {
        const lengths = [...bare.matchAll(/(?<![\w.-])(-?\d*\.?\d+)(px|rem|em)\b/g)]
          .filter(([, n, unit]) => !(unit === "px" && Math.abs(Number(n)) <= 1) && Number(n) !== 0);
        if (lengths.length) {
          hitLength = true;
          out.push({ file, line, rule: "raw-length", detail: `${prop}: ${rawValue}` });
        }
      }
      if (!hitDuration && /^(transition|animation)/.test(prop) && /(?<![\w.-])\d*\.?\d+m?s\b/.test(bare)) {
        hitDuration = true;
        out.push({ file, line, rule: "raw-duration", detail: `${prop}: ${rawValue}` });
      }
      if (!hitWeight && prop === "font-weight" && /\d/.test(bare)) {
        hitWeight = true;
        out.push({ file, line, rule: "raw-font-weight", detail: rawValue });
      }
    }
  }
  if (prop === "z-index") {
    for (const resolved of resolvedVariants) {
      const trimmed = resolved.trim();
      if (/^-?\d+$/.test(trimmed) && Math.abs(Number(trimmed)) > 10) {
        out.push({ file, line, rule: "raw-z-index", detail: rawValue });
        break;
      }
    }
  }
  const frostContext =
    (isFloating || selectorTargetsFrost(selectors)) &&
    !selectorIsMaximizedDialog(selectors) &&
    !selectorExcludesFrost(selectors);
  if (frostContext && /^background/.test(prop)) {
    const hasOpaque = resolvedVariants.some((resolved) => OPAQUE_BG.test(resolved));
    if (hasOpaque && !hasOpaqueOkComment(sourceLines, startLine, endLine)) {
      out.push({ file, line, rule: "opaque-in-frost", detail: `${prop}: ${rawValue}` });
    }
  }
}

export function scanCssText(file, css, options = {}) {
  const {
    definedTokens = new Set(),
    legacy = new Set(),
    localAliases: externalAliases = null,
    isComponent = true,
    isComponentCssOrVue = true,
    isBase = false,
    isDesktop = true,
    isFloating = FLOATING.has(basename(file).replace(/\.(vue|css|tsx?)$/, "")),
    offset = 0,
    sourceLines = css.split("\n"),
    reportCycles = true,
  } = options;

  const out = [];
  const decls = parseCssDeclarations(css);
  const localAliases = new Map();
  if (externalAliases) {
    for (const [k, v] of externalAliases) localAliases.set(k, [...v]);
  }
  const aliasLine = new Map();
  for (const d of decls) {
    if (d.prop.startsWith("--")) {
      if (!localAliases.has(d.prop)) localAliases.set(d.prop, []);
      localAliases.get(d.prop).push(d.value);
      if (!aliasLine.has(d.prop)) aliasLine.set(d.prop, offset + d.line + 1);
    }
  }

  const activeDefined = new Set(definedTokens);
  for (const k of localAliases.keys()) activeDefined.add(k);

  if (reportCycles && isComponent) {
    for (const cyc of detectAliasCycles(localAliases)) {
      out.push({
        file,
        line: aliasLine.get(cyc.name) ?? offset + 1,
        rule: "cyclic-token",
        detail: cyc.cyclePath,
      });
    }
  }

  for (const d of decls) {
    const at = offset + d.line;
    const line = at + 1;
    if (d.prop.startsWith("--") && isComponent && isComponentCssOrVue && !d.prop.startsWith("--mw-") && !d.prop.startsWith("--control-")) {
      out.push({ file, line, rule: "local-token-prefix", detail: `${d.prop}（组件内局部变量必须以 --mw- 开头）` });
    }
    validateVarTokens(
      d.value,
      {
        file,
        line,
        isDesktop,
        activeDefined,
        legacy,
        checkPalette: isComponent || isBase,
        paletteRule: isBase ? "palette-in-base" : "palette-in-component",
      },
      out,
    );
    if (!isComponent) continue;
    const resolvedVariants = expandValueVariants(d.value, localAliases);
    checkResolvedValue(
      d.prop,
      d.value,
      resolvedVariants,
      {
        file,
        line,
        isFloating,
        selectors: d.selectors,
        sourceLines,
        startLine: at,
        endLine: offset + d.endLine,
      },
      out,
    );
  }
  return out;
}

function camelToKebab(prop) {
  if (prop.startsWith("--")) return prop;
  return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function extractBalancedBlock(text, openBraceIdx) {
  let depth = 0;
  let quote = "";
  for (let i = openBraceIdx; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\" && i + 1 < text.length) i += 1;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return { body: text.slice(openBraceIdx + 1, i), endIdx: i + 1 };
    }
  }
  return null;
}

function splitTopLevelCommas(body) {
  const parts = [];
  let start = 0;
  let depth = 0;
  let quote = "";
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quote) {
      if (ch === "\\" && i + 1 < body.length) i += 1;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "{" || ch === "[") depth += 1;
    else if ((ch === ")" || ch === "}" || ch === "]") && depth > 0) depth -= 1;
    else if (ch === "," && depth === 0) {
      parts.push({ text: body.slice(start, i), offset: start });
      start = i + 1;
    }
  }
  parts.push({ text: body.slice(start), offset: start });
  return parts;
}

function parseStyleObjectEntries(body, basePos, cleanCode) {
  const entries = [];
  for (const part of splitTopLevelCommas(body)) {
    const trimmed = part.text.trim();
    if (!trimmed || trimmed.startsWith("...")) continue;
    const colon = findTopLevelColon(part.text);
    if (colon <= 0) continue;
    const rawKey = part.text.slice(0, colon).trim();
    const keyMatch = rawKey.match(/^(?:["']([^"']+)["']|([a-zA-Z_$][\w$-]*))$/);
    if (!keyMatch) continue;
    const key = keyMatch[1] ?? keyMatch[2];
    const prop = camelToKebab(key);
    const valRaw = part.text.slice(colon + 1).trim();
    const lead = part.text.length - part.text.trimStart().length;
    const line = lineIndexAt(cleanCode, basePos + part.offset + lead);
    const endLine = lineIndexAt(cleanCode, basePos + part.offset + part.text.length);

    let literalValue = null;
    if (/^["'][\s\S]*["']$/.test(valRaw)) {
      literalValue = valRaw.slice(1, -1);
    } else if (/^`[^`$]*`$/.test(valRaw)) {
      literalValue = valRaw.slice(1, -1);
    } else if (/^-?\d+(?:\.\d+)?$/.test(valRaw)) {
      literalValue = valRaw;
    }
    entries.push({ prop, rawVal: valRaw, literalValue, line, endLine });
  }
  return entries;
}

function extractInlineStyleObjects(cleanCode) {
  const objects = [];
  // React style={{ ... }} 与 Vue :style="{ ... }"
  const re = /\bstyle=\{\{|\B:style="\{/g;
  let m;
  while ((m = re.exec(cleanCode))) {
    const isJsx = m[0] === "style={{";
    const openIdx = isJsx ? m.index + "style={".length : m.index + ":style=\"".length;
    const block = extractBalancedBlock(cleanCode, openIdx);
    if (!block) continue;
    const tagStart = cleanCode.lastIndexOf("<", m.index);
    const tagHeader = cleanCode.slice(tagStart >= 0 ? tagStart : Math.max(0, m.index - 240), m.index);
    const hasFrostClass = /\bmw-frost\b/.test(tagHeader) && !/\bmw-dialog--maximized\b/.test(tagHeader);
    objects.push({
      entries: parseStyleObjectEntries(block.body, openIdx + 1, cleanCode),
      hasFrostClass,
    });
    re.lastIndex = block.endIdx;
  }
  return objects;
}

export function scanInlineStyleText(file, code, options = {}) {
  const {
    definedTokens = new Set(),
    legacy = new Set(),
    localAliases: externalAliases = null,
    isDesktop = true,
    isFloating = FLOATING.has(basename(file).replace(/\.(vue|css|tsx?)$/, "")),
    sourceLines = code.split("\n"),
  } = options;

  const out = [];
  const clean = stripTsComments(code);
  const localAliases = new Map();
  if (externalAliases) {
    for (const [k, v] of externalAliases) localAliases.set(k, [...v]);
  }
  for (const m of clean.matchAll(/["'](--[a-zA-Z0-9-]+)["']\s*:\s*(?:["']([^"'\n]+)["']|`([^`$\n]+)`)/g)) {
    const prop = m[1];
    const val = m[2] ?? m[3] ?? "";
    if (!localAliases.has(prop)) localAliases.set(prop, []);
    localAliases.get(prop).push(val);
  }
  const activeDefined = new Set(definedTokens);
  for (const k of localAliases.keys()) activeDefined.add(k);

  // 1. 通用 custom property 命名与 var(--*) 引用检查（含多行 var(...)）
  for (const m of clean.matchAll(/["'](--[a-zA-Z0-9-]+)["']\s*:/g)) {
    const prop = m[1];
    const line = lineIndexAt(clean, m.index) + 1;
    if (!prop.startsWith("--mw-") && !prop.startsWith("--control-")) {
      out.push({ file, line, rule: "local-token-prefix", detail: `${prop}（组件内局部变量必须以 --mw- 开头）` });
    }
  }
  for (const call of extractVarCalls(clean, true)) {
    const line = lineIndexAt(clean, call.start) + 1;
    validateVarTokens(
      call.raw,
      {
        file,
        line,
        isDesktop,
        activeDefined,
        legacy,
        checkPalette: true,
        paletteRule: "palette-in-component",
      },
      out,
    );
  }

  // 2. React style={{ ... }} 与 Vue :style="{ ... }" 内联样式对象检查
  for (const obj of extractInlineStyleObjects(clean)) {
    for (const entry of obj.entries) {
      if (entry.literalValue === null) continue;
      let normalized = entry.literalValue;
      // React 数字字面量在长度属性上等价于 px
      if (/^-?\d+(?:\.\d+)?$/.test(normalized) && RAW_CHECKED_PROPS.test(entry.prop) && entry.prop !== "font-weight" && !/^(transition|animation)/.test(entry.prop)) {
        normalized = `${normalized}px`;
      }
      const resolvedVariants = expandValueVariants(normalized, localAliases);
      checkResolvedValue(
        entry.prop,
        entry.literalValue,
        resolvedVariants,
        {
          file,
          line: entry.line + 1,
          isFloating,
          selectors: obj.hasFrostClass ? [".mw-frost"] : [],
          sourceLines,
          startLine: entry.line,
          endLine: entry.endLine,
        },
        out,
      );
    }
  }

  // 3. 静态 HTML style="..." 属性（排除 :style="..."）
  for (const m of clean.matchAll(/(?<![:\w])style="([^"]+)"/g)) {
    const baseLine = lineIndexAt(clean, m.index);
    const css = m[1];
    for (const d of parseCssDeclarations(css)) {
      if (d.prop.startsWith("--") && !d.prop.startsWith("--mw-") && !d.prop.startsWith("--control-")) {
        out.push({ file, line: baseLine + d.line + 1, rule: "local-token-prefix", detail: `${d.prop}（组件内局部变量必须以 --mw- 开头）` });
      }
      const resolvedVariants = expandValueVariants(d.value, localAliases);
      const tagStart = clean.lastIndexOf("<", m.index);
      const tagHeader = clean.slice(tagStart >= 0 ? tagStart : Math.max(0, m.index - 240), m.index);
      const hasFrostClass = /\bmw-frost\b/.test(tagHeader) && !/\bmw-dialog--maximized\b/.test(tagHeader);
      checkResolvedValue(
        d.prop,
        d.value,
        resolvedVariants,
        {
          file,
          line: baseLine + d.line + 1,
          isFloating,
          selectors: hasFrostClass ? [".mw-frost"] : [],
          sourceLines,
          startLine: baseLine + d.line,
          endLine: baseLine + d.endLine,
        },
        out,
      );
    }
  }

  // 按行号排序并去重（var() 可能同时被全局 var 扫描和 inline style 扫描覆盖）
  out.sort((a, b) => a.line - b.line);
  const seen = new Set();
  return out.filter((item) => {
    const k = `${item.file}:${item.line}:${item.rule}:${item.detail}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function componentScopeKey(file) {
  const base = basename(file).replace(/\.(vue|css|tsx?)$/, "");
  return base.toLowerCase().replace(/-/g, "");
}

function collectDefinedFromCss(css) {
  const defs = new Map();
  for (const d of parseCssDeclarations(css)) {
    if (d.prop.startsWith("--")) {
      if (!defs.has(d.prop)) defs.set(d.prop, []);
      defs.get(d.prop).push(d.value);
    }
  }
  return defs;
}

function collectDefinedFromTs(code) {
  const defs = new Map();
  const clean = stripTsComments(code);
  for (const m of clean.matchAll(/["'](--[a-zA-Z0-9-]+)["']\s*:\s*(?:["']([^"'\n]+)["']|`([^`$\n]+)`|([^,\n}]+))?/g)) {
    const prop = m[1];
    const val = m[2] ?? m[3] ?? "";
    if (!defs.has(prop)) defs.set(prop, []);
    if (val) defs.get(prop).push(val.trim());
  }
  return defs;
}

export function checkTokens() {
  const varCss = readFileSync(join(coreSrc, "var.css"), "utf8");
  const legacyBody = varCss.slice(varCss.indexOf("@legacy-start"), varCss.indexOf("@legacy-end"));
  const legacy = new Set([...legacyBody.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  for (const m of varCss.matchAll(/(--color-[a-z0-9-]+-rgb)\s*:/g)) {
    if (!m[1].startsWith("--color-mark-") && !m[1].startsWith("--color-annotation-")) legacy.add(m[1]);
  }

  const coreComponentCssFiles = walk(join(coreSrc, "styles", "components")).filter((f) => f.endsWith(".css"));
  const vueAllSrc = walk(vueSrc).filter((f) => !TEST_FILE_RE.test(f));
  const vueComponentFiles = walk(join(vueSrc, "components")).filter((f) => f.endsWith(".vue") && !TEST_FILE_RE.test(f));
  const vueScriptFiles = [
    ...walk(join(vueSrc, "components")).filter((f) => f.endsWith(".ts") && !TEST_FILE_RE.test(f)),
    ...walk(join(vueSrc, "lib")).filter((f) => f.endsWith(".ts") && !TEST_FILE_RE.test(f)),
  ];

  const reactAllFiles = existsSync(reactSrc) ? walk(reactSrc) : [];
  const reactVarCssFile = join(reactSrc, "var.css");
  const reactBaseCssFile = join(reactSrc, "base.css");
  const reactCssFiles = reactAllFiles.filter(
    (f) => f.endsWith(".css") && f !== reactVarCssFile && f !== reactBaseCssFile,
  );
  const reactTsFiles = reactAllFiles.filter(
    (f) => /\.(tsx|ts)$/.test(f) && !TEST_FILE_RE.test(f) && !f.includes(`${join(reactSrc, "test-utils")}`) && !f.includes(`${join(reactSrc, "locale")}`),
  );
  const reactScanFiles = reactAllFiles.filter((f) => /\.(css|tsx|ts)$/.test(f) && !TEST_FILE_RE.test(f));

  const mpComponentCssFile = join(mpSrc, "styles", "mp-components.css");
  const mpSubComponentCssFiles = walk(join(mpSrc, "styles", "components")).filter((f) => f.endsWith(".css"));
  const mpBaseCssFile = join(mpSrc, "styles", "mp-base.css");
  const mobileTokensCssFile = join(coreSrc, "mobile-tokens.css");
  const mpVueFiles = walk(join(mpSrc, "components")).filter((f) => f.endsWith(".vue") && !TEST_FILE_RE.test(f));
  const mpLibFiles = walk(join(mpSrc, "lib")).filter((f) => f.endsWith(".ts") && !TEST_FILE_RE.test(f));
  const mpComponentFiles = [
    ...(existsSync(mpComponentCssFile) ? [mpComponentCssFile] : []),
    ...mpSubComponentCssFiles,
    ...mpVueFiles,
  ];

  const componentFiles = [...coreComponentCssFiles, ...vueComponentFiles, ...reactCssFiles, ...mpComponentFiles];
  const baseCssFiles = [
    join(coreSrc, "base.css"),
    ...(existsSync(reactBaseCssFile) ? [reactBaseCssFile] : []),
    ...(existsSync(mpBaseCssFile) ? [mpBaseCssFile] : []),
  ];
  const desktopFiles = new Set([
    join(coreSrc, "var.css"),
    join(coreSrc, "base.css"),
    join(coreSrc, "components.css"),
    ...coreComponentCssFiles,
    ...vueComponentFiles,
    ...vueScriptFiles,
    ...(existsSync(reactVarCssFile) ? [reactVarCssFile] : []),
    ...(existsSync(reactBaseCssFile) ? [reactBaseCssFile] : []),
    ...reactCssFiles,
    ...reactTsFiles,
  ]);

  // 共享层 token 集合（桌面 / 移动严格分层）
  const desktopSharedFiles = [
    join(coreSrc, "var.css"),
    join(coreSrc, "base.css"),
    join(coreSrc, "components.css"),
    ...(existsSync(reactVarCssFile) ? [reactVarCssFile] : []),
    ...(existsSync(reactBaseCssFile) ? [reactBaseCssFile] : []),
  ];
  const mobileSharedFiles = [
    ...desktopSharedFiles,
    ...(existsSync(mobileTokensCssFile) ? [mobileTokensCssFile] : []),
    ...(existsSync(mpBaseCssFile) ? [mpBaseCssFile] : []),
    ...(existsSync(mpComponentCssFile) ? [mpComponentCssFile] : []),
  ];
  const desktopSharedDefined = new Set();
  for (const file of desktopSharedFiles) {
    if (!existsSync(file)) continue;
    for (const { css } of styleBlocks(file)) {
      for (const k of collectDefinedFromCss(css).keys()) desktopSharedDefined.add(k);
    }
  }
  const mobileSharedDefined = new Set(desktopSharedDefined);
  for (const file of mobileSharedFiles) {
    if (!existsSync(file)) continue;
    for (const { css } of styleBlocks(file)) {
      for (const k of collectDefinedFromCss(css).keys()) mobileSharedDefined.add(k);
    }
  }

  // 组件局部作用域（按「组件 + 共享层」归组，防止跨组件 --mw-* 静默泄漏）
  const scopeAliases = new Map();
  const addScopeDefs = (scopeId, defs) => {
    if (!scopeAliases.has(scopeId)) scopeAliases.set(scopeId, new Map());
    const bucket = scopeAliases.get(scopeId);
    for (const [k, vals] of defs) {
      if (!bucket.has(k)) bucket.set(k, []);
      bucket.get(k).push(...vals);
    }
  };
  const fileScopeId = (file) => {
    if (
      coreComponentCssFiles.includes(file) ||
      vueComponentFiles.includes(file) ||
      reactTsFiles.some((rf) => rf === file && rf.includes(`${join(reactSrc, "components")}`)) ||
      reactCssFiles.includes(file)
    ) {
      return `desktop:${componentScopeKey(file)}`;
    }
    return `file:${file}`;
  };

  for (const file of [...coreComponentCssFiles, ...vueComponentFiles, ...reactCssFiles, ...mpComponentFiles]) {
    const sid = fileScopeId(file);
    for (const { css } of styleBlocks(file)) {
      addScopeDefs(sid, collectDefinedFromCss(css));
    }
    if (file.endsWith(".vue")) {
      addScopeDefs(sid, collectDefinedFromTs(readFileSync(file, "utf8")));
    }
  }
  for (const file of [...reactTsFiles, ...vueScriptFiles, ...mpLibFiles]) {
    addScopeDefs(fileScopeId(file), collectDefinedFromTs(readFileSync(file, "utf8")));
  }

  const violations = [];
  const pushViolation = (v) =>
    violations.push({ ...v, file: v.file.startsWith(root) ? relative(root, v.file) : v.file });

  // 1. 移动端选择器作用域检查
  const mobileStyleFiles = [
    ...(existsSync(mobileTokensCssFile) ? [mobileTokensCssFile] : []),
    ...(existsSync(mpBaseCssFile) ? [mpBaseCssFile] : []),
    ...(existsSync(mpComponentCssFile) ? [mpComponentCssFile] : []),
    ...mpSubComponentCssFiles,
  ];
  for (const file of mobileStyleFiles) {
    const clean = stripCssComments(readFileSync(file, "utf8"));
    for (const m of clean.matchAll(/([^{};]+)\{/g)) {
      const rawSelector = m[1].trim();
      if (!rawSelector || rawSelector.startsWith("@") || /^(from|to|\d+%)$/.test(rawSelector)) continue;
      const line = clean.slice(0, m.index + (m[1].length - m[1].trimStart().length)).split("\n").length - 1;
      for (const part of rawSelector.split(",").map((s) => s.trim()).filter(Boolean)) {
        if (/(^|[^\w-]):root\b/.test(part) || !/^(page\b|\.mw-mp-root\b|\.mw-mp-[a-z0-9-])/.test(part)) {
          pushViolation({
            file,
            line: line + 1,
            rule: "mobile-scope-leak",
            detail: `${part}（移动端样式必须限定在 page / .mw-mp-root / .mw-mp-* 作用域内）`,
          });
        }
      }
    }
  }

  // 2. base.css / components.css / 组件 CSS & Vue <style>
  for (const file of [...baseCssFiles, join(coreSrc, "components.css"), ...componentFiles]) {
    const isDesktop = desktopFiles.has(file);
    const sharedDefined = isDesktop ? desktopSharedDefined : mobileSharedDefined;
    const isBase = baseCssFiles.includes(file);
    const isComponent = !isBase;
    const isComponentCssOrVue =
      file.endsWith(".vue") ||
      coreComponentCssFiles.includes(file) ||
      reactCssFiles.includes(file) ||
      file === mpComponentCssFile ||
      mpSubComponentCssFiles.includes(file);
    const sid = fileScopeId(file);
    const localAliases = isComponent ? (scopeAliases.get(sid) ?? new Map()) : new Map();
    const rawText = readFileSync(file, "utf8");
    const sourceLines = rawText.split("\n");
    const name = basename(file).replace(/\.(vue|css)$/, "");
    const blocks = styleBlocks(file);

    for (let idx = 0; idx < blocks.length; idx += 1) {
      const { css, offset } = blocks[idx];
      for (const v of scanCssText(file, css, {
        definedTokens: sharedDefined,
        legacy,
        localAliases,
        isComponent,
        isComponentCssOrVue,
        isBase,
        isDesktop,
        isFloating: FLOATING.has(name),
        offset,
        sourceLines,
        reportCycles: idx === 0,
      })) {
        pushViolation(v);
      }
    }
  }

  // 3. Vue <template>/<script>（含 components/{admin,site} 与 lib）+ React TS/TSX + MP TS/Vue 内联样式与 token
  for (const file of [...vueComponentFiles, ...vueScriptFiles, ...reactTsFiles, ...mpVueFiles, ...mpLibFiles]) {
    const isDesktop = desktopFiles.has(file);
    const sharedDefined = isDesktop ? desktopSharedDefined : mobileSharedDefined;
    const sid = fileScopeId(file);
    const localAliases = scopeAliases.get(sid) ?? new Map();
    const rawText = readFileSync(file, "utf8");
    const code = file.endsWith(".vue") ? rawText.replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, (m) => m.replace(/[^\n]/g, " ")) : rawText;
    const name = basename(file).replace(/\.(vue|tsx?)$/, "");
    for (const v of scanInlineStyleText(file, code, {
      definedTokens: sharedDefined,
      legacy,
      localAliases,
      isDesktop,
      isFloating: FLOATING.has(name),
      sourceLines: rawText.split("\n"),
    })) {
      pushViolation(v);
    }
  }

  // 4. 遗留 pi-* 图标扫描（递归覆盖 vue/components/{admin,site}, vue/lib, react, mp）
  for (const file of [
    join(coreSrc, "components.css"),
    ...coreComponentCssFiles,
    ...mpComponentFiles,
    ...mpLibFiles,
    ...vueAllSrc.filter((f) => /\.(vue|ts|css)$/.test(f)),
    ...reactScanFiles,
  ]) {
    violations.push(...scanPiIcons(relative(root, file), readFileSync(file, "utf8")));
  }

  const deduped = [];
  const seen = new Set();
  for (const v of violations) {
    const key = `${v.file}:${v.line}:${v.rule}:${v.detail}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(v);
  }
  return deduped;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const violations = checkTokens();
  const byRule = new Map();
  for (const v of violations) byRule.set(v.rule, (byRule.get(v.rule) ?? 0) + 1);
  const filter = process.argv[2];
  for (const v of violations) {
    if (filter && !v.file.includes(filter)) continue;
    console.log(`${v.file}:${v.line}  ${v.rule}  ${v.detail}`);
  }
  console.log(`\n${violations.length} violations`, Object.fromEntries(byRule));
  process.exit(violations.length ? 1 : 0);
}
