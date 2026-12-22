#!/usr/bin/env node
// 展示站裸中文棘轮 + 组件无障碍标签硬编码门禁：
// 1. playground/dev 下剥离注释后，出现 CJK 且该行不是 Bi 字面量(zh:/en:)即违规（raw-cjk）。
// 2. packages/{vue,react,mp}/src 组件源码中 aria-label / title / alt 及其默认标签写死中英文
//    而未走 useUiI18n() / uiMessages 词典即违规（hardcoded-a11y-label），排除纯符号/图标/测试与 Bi 对象。
// CLI：node scripts/check-dev-locale.mjs；vitest 经 check-dev-locale.test.ts 调用。
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEV = join(root, "playground", "dev");
const COMPONENT_ROOTS = [
  join(root, "packages", "vue", "src"),
  join(root, "packages", "react", "src"),
  join(root, "packages", "mp", "src"),
];

// usage 系统与 UsagePlayground 的控件标签双语化尚在并行开发,落地后收进扫描。
const EXCLUDED = [join(DEV, "usage"), join(DEV, "kit", "UsagePlayground.vue")];

const CJK = /[\u3400-\u9fff]/;
// Bi 字面量所在行:zh: / en: 键（含 "zh-CN": / "en-US":）。
const BI_LITERAL = /(?:["']?(?:zh|en|zh-CN|en-US)["']?\s*:)/;
const TRANSLATABLE_TEXT = /[\u3400-\u9fff]|[A-Za-z]{2,}/;
const TEST_OR_LOCALE_RE = /\.(test|dom\.test)\.(ts|tsx|js|jsx|mjs)$|[\\/](?:test-utils|locale)[\\/]/;
const A11Y_PROP_DEFAULT_NAMES =
  "ariaLabel|closeLabel|clearLabel|backLabel|maximizeLabel|restoreLabel|themeLabel|langTitle|navigationLabel|menuLabel|imageAlt";

function walk(dir, out = [], excludeDev = false) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "dist" || name === "node_modules" || name === "dist-playground") continue;
    const full = join(dir, name);
    if (excludeDev && EXCLUDED.includes(full)) continue;
    if (statSync(full).isDirectory()) walk(full, out, excludeDev);
    else if (/\.(ts|tsx|vue)$/.test(full) && !TEST_OR_LOCALE_RE.test(full)) out.push(full);
  }
  return out;
}

const blank = (m) => m.replace(/[^\n]/g, " ");

function stripMarkupAndBlockComments(text) {
  let text2 = text.replace(
    /<!--\s*i18n-allow:start\b[^>]*-->[\s\S]*?<!--\s*i18n-allow:end\b[^>]*-->/g,
    blank,
  );
  text2 = text2
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/<!--[\s\S]*?-->/g, blank);
  return text2;
}

function isMeaningfulA11yLiteral(value) {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return false;
  return TRANSLATABLE_TEXT.test(trimmed);
}

export function scanText(text) {
  const text2 = stripMarkupAndBlockComments(text);

  const out = [];
  const origLines = text.split("\n");
  const lines = text2.split("\n");
  let inTpl = false;
  let tplAllowed = false;
  for (let i = 0; i < lines.length; i += 1) {
    if (origLines[i].includes("i18n-allow")) continue;
    let line = lines[i];
    const ticks = (line.match(/`/g) || []).length;
    const opensTpl = ticks % 2 === 1;
    let lineAllowed = false;
    if (inTpl) {
      lineAllowed = tplAllowed;
      if (opensTpl) inTpl = false;
    } else if (opensTpl) {
      inTpl = true;
      tplAllowed = BI_LITERAL.test(line);
    }
    if (/^\s*(\/\/|\*)/.test(line)) continue;
    line = line.replace(/(?<![:"])\/\/.*$/, "");
    if (CJK.test(line) && !BI_LITERAL.test(line) && !lineAllowed) out.push(i + 1);
  }
  return out;
}

export function scanA11yLabels(text, file = "") {
  if (file && TEST_OR_LOCALE_RE.test(file)) return [];
  const text2 = stripMarkupAndBlockComments(text);
  const origLines = text.split("\n");
  const lines = text2.split("\n");

  const out = [];
  let inTpl = false;
  let tplAllowed = false;
  // 跟踪 COPY = { "zh-CN": { ... }, en: { ... } } 多行块
  let biBraceDepth = 0;

  for (let i = 0; i < lines.length; i += 1) {
    if (origLines[i].includes("i18n-allow")) continue;
    let line = lines[i];
    const ticks = (line.match(/`/g) || []).length;
    const opensTpl = ticks % 2 === 1;
    let lineAllowed = false;
    if (inTpl) {
      lineAllowed = tplAllowed;
      if (opensTpl) inTpl = false;
    } else if (opensTpl) {
      inTpl = true;
      tplAllowed = BI_LITERAL.test(line);
    }
    if (/^\s*(\/\/|\*)/.test(line)) continue;
    line = line.replace(/(?<![:"])\/\/.*$/, "");

    if (BI_LITERAL.test(line)) {
      lineAllowed = true;
      const opens = (line.match(/\{/g) || []).length;
      const closes = (line.match(/\}/g) || []).length;
      if (opens > closes) biBraceDepth += opens - closes;
    } else if (biBraceDepth > 0) {
      lineAllowed = true;
      const opens = (line.match(/\{/g) || []).length;
      const closes = (line.match(/\}/g) || []).length;
      biBraceDepth = Math.max(0, biBraceDepth + opens - closes);
    }
    if (lineAllowed) continue;

    const lineNum = i + 1;
    const hits = [];

    // 1. 静态属性：aria-label="...", title="...", alt="..." 或 JSX aria-label={"..."}
    for (const m of line.matchAll(/(?<![-:\w])(aria-label|title|alt)\s*=\s*(?:(["'])([^"']*)\2|\{\s*(["'])([^"']*)\4\s*\})/g)) {
      const attr = m[1];
      const val = m[3] ?? m[5] ?? "";
      if (isMeaningfulA11yLiteral(val)) hits.push(`${attr}="${val}"`);
    }

    // 2. Vue 绑定字面量：:aria-label="'...'" / :title="'...'" / :alt="'...'"
    for (const m of line.matchAll(/(?<![-\w]):(aria-label|title|alt)\s*=\s*(?:"\s*'([^']*)'\s*"|'\s*"([^"]*)"\s*')/g)) {
      const attr = m[1];
      const val = m[2] ?? m[3] ?? "";
      if (isMeaningfulA11yLiteral(val)) hits.push(`:${attr}="${val}"`);
    }

    // 3. 动态属性兜底硬编码字面量：:aria-label="x || 'Close'" / aria-label={x ?? "Close"}
    if (/(?<![-\w])(?::|)(aria-label|title|alt)\s*=/.test(line)) {
      for (const m of line.matchAll(/(\?\?|\|\|)\s*(["'`])([^"'`]+)\2/g)) {
        const val = m[3];
        if (isMeaningfulA11yLiteral(val)) hits.push(`fallback "${val}"`);
      }
    }

    // 4. 原生 DOM API 硬编码：setAttribute("aria-label", "...") / el.ariaLabel = "..."
    for (const m of line.matchAll(/setAttribute\(\s*(["'])(aria-label|title|alt)\1\s*,\s*(["'])([^"']*)\3/g)) {
      const val = m[4];
      if (isMeaningfulA11yLiteral(val)) hits.push(`setAttribute(${m[2]}, "${val}")`);
    }
    for (const m of line.matchAll(/\.(ariaLabel|title|alt)\s*=\s*(["'])([^"']*)\2/g)) {
      const val = m[3];
      if (isMeaningfulA11yLiteral(val)) hits.push(`.${m[1]} = "${val}"`);
    }

    // 5. 组件无障碍标签 prop 默认值硬编码（未走 useUiI18n / uiMessages）
    const propRe = new RegExp(`\\b(${A11Y_PROP_DEFAULT_NAMES})\\s*[:=]\\s*(["'])([^"']*)\\2`, "g");
    for (const m of line.matchAll(propRe)) {
      const val = m[3];
      if (isMeaningfulA11yLiteral(val)) hits.push(`${m[1]}="${val}"`);
    }

    for (const detail of [...new Set(hits)]) {
      out.push({ line: lineNum, rule: "hardcoded-a11y-label", detail });
    }
  }
  return out;
}

export function checkDevLocale() {
  const violations = [];
  for (const file of walk(DEV, [], true)) {
    for (const line of scanText(readFileSync(file, "utf8"))) {
      violations.push({ file: relative(root, file), line, rule: "raw-cjk", detail: "raw CJK outside Bi" });
    }
  }
  for (const compRoot of COMPONENT_ROOTS) {
    for (const file of walk(compRoot, [], false)) {
      const text = readFileSync(file, "utf8");
      for (const hit of scanA11yLabels(text, file)) {
        violations.push({ file: relative(root, file), line: hit.line, rule: hit.rule, detail: hit.detail });
      }
    }
  }
  return violations;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const violations = checkDevLocale();
  for (const v of violations) console.log(`${v.file}:${v.line}  ${v.rule}  ${v.detail}`);
  console.log(`\n${violations.length} violations`);
  process.exit(violations.length ? 1 : 0);
}
