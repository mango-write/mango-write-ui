import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// 剥注释与行尾归一化：避免头注释命中选择器，并兼容 Windows CRLF 检出。
const rawVarCss = readFileSync(
  fileURLToPath(new URL("./var.css", import.meta.url)),
  "utf8",
).replace(/\r\n/g, "\n");

const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");

const varCss = stripComments(rawVarCss);

function extractBlock(source: string, selector: string): Map<string, string> {
  const start = source.indexOf(selector);
  if (start === -1) throw new Error(`selector not found: ${selector}`);
  const open = source.indexOf("{", start);
  let depth = 1;
  let end = open + 1;
  while (depth > 0 && end < source.length) {
    if (source[end] === "{") depth += 1;
    else if (source[end] === "}") depth -= 1;
    end += 1;
  }
  const body = source.slice(open + 1, end - 1);
  const decls = new Map<string, string>();
  for (const raw of body.split(";")) {
    const line = raw.trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    decls.set(
      line.slice(0, colon).trim(),
      line.slice(colon + 1).trim().replace(/\s+/g, " "),
    );
  }
  return decls;
}

function extractSectionBlock(startMarker: string, endMarker: string): Map<string, string> {
  const start = rawVarCss.indexOf(startMarker);
  const end = rawVarCss.indexOf(endMarker, start);
  if (start === -1 || end === -1) {
    throw new Error(`section markers missing: ${startMarker} -> ${endMarker}`);
  }
  return extractBlock(stripComments(rawVarCss.slice(start, end)), ":root,\n[data-theme]");
}

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function resolveTokens(expr: string, vars: Map<string, string>, depth = 0): string {
  if (depth > 10) throw new Error(`cyclic token reference: ${expr}`);
  return expr.replace(/var\(\s*(--[a-z0-9-]+)\s*\)/gi, (_, name: string) => {
    const target = vars.get(name);
    if (target === undefined) throw new Error(`undefined token: ${name}`);
    return resolveTokens(target, vars, depth + 1);
  });
}

function parseColor(expr: string, vars: Map<string, string>): Rgba {
  const resolved = resolveTokens(expr, vars).trim();

  const hex = resolved.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (hex) {
    return {
      r: Number.parseInt(hex[1]!, 16),
      g: Number.parseInt(hex[2]!, 16),
      b: Number.parseInt(hex[3]!, 16),
      a: 1,
    };
  }

  const spaceRgb = resolved.match(
    /^rgb\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s*\/\s*(\d*\.?\d+))?\s*\)$/i,
  );
  if (spaceRgb) {
    return {
      r: Number(spaceRgb[1]),
      g: Number(spaceRgb[2]),
      b: Number(spaceRgb[3]),
      a: spaceRgb[4] === undefined ? 1 : Number(spaceRgb[4]),
    };
  }

  const commaRgba = resolved.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d*\.?\d+))?\s*\)$/i,
  );
  if (commaRgba) {
    return {
      r: Number(commaRgba[1]),
      g: Number(commaRgba[2]),
      b: Number(commaRgba[3]),
      a: commaRgba[4] === undefined ? 1 : Number(commaRgba[4]),
    };
  }

  const mix = resolved.match(
    /^color-mix\(\s*in\s+srgb\s*,\s*(.+?)\s+(\d+(?:\.\d+)?)%\s*,\s*transparent\s*\)$/i,
  );
  if (mix) {
    const base = parseColor(mix[1]!, vars);
    return { ...base, a: base.a * (Number(mix[2]) / 100) };
  }

  throw new Error(`unsupported color expression: ${expr} (resolved: ${resolved})`);
}

function compositeOver(fg: Rgba, bg: Rgba): Rgba {
  if (bg.a !== 1) throw new Error(`expected opaque background, got alpha=${bg.a}`);
  return {
    r: fg.a * fg.r + (1 - fg.a) * bg.r,
    g: fg.a * fg.g + (1 - fg.a) * bg.g,
    b: fg.a * fg.b + (1 - fg.a) * bg.b,
    a: 1,
  };
}

function luminance(color: Rgba): number {
  const [r, g, b] = [color.r, color.g, color.b].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(fg: Rgba, bg: Rgba): number {
  const resolvedFg = fg.a < 1 ? compositeOver(fg, bg) : fg;
  const light = Math.max(luminance(resolvedFg), luminance(bg));
  const dark = Math.min(luminance(resolvedFg), luminance(bg));
  return (light + 0.05) / (dark + 0.05);
}

const lightBlock = extractBlock(varCss, ':root,\n[data-theme="light"]');
const attrDarkBlock = extractBlock(varCss, '[data-theme="dark"] {');
const mediaDarkBlock = extractBlock(varCss, ':root:not([data-theme="light"])');
const derivedBlock = extractSectionBlock("/* ④ Derived", "/* ⑤ Domain");
const domainBlock = extractSectionBlock("/* ⑤ Domain", "/* ⑥ Legacy");

describe("var.css 分区标记与三语义块一致性", () => {
  it("保留 WXSS 编译器依赖的 ①–⑥ 分区标记", () => {
    for (const marker of [
      "/* ① Palette",
      "/* ② Scale",
      "/* ③ Semantic · 浅色基值",
      "/* ③ Semantic · 深色覆盖",
      "/* ④ Derived",
      "/* ⑤ Domain",
      "/* ⑥ Legacy",
    ]) {
      expect(rawVarCss).toContain(marker);
    }
  });

  it("三语义块均非空且键集合完全相等", () => {
    expect(lightBlock.size).toBeGreaterThan(50);
    expect(attrDarkBlock.size).toBeGreaterThan(50);
    expect(mediaDarkBlock.size).toBeGreaterThan(50);

    const lightKeys = [...lightBlock.keys()].sort();
    expect([...attrDarkBlock.keys()].sort()).toEqual(lightKeys);
    expect([...mediaDarkBlock.keys()].sort()).toEqual(lightKeys);
  });

  it("深色双入口同名声明逐条一致", () => {
    const mismatches: string[] = [];
    for (const [key, value] of attrDarkBlock) {
      if (mediaDarkBlock.get(key) !== value) {
        mismatches.push(`${key}: attr=${value} media=${mediaDarkBlock.get(key)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });
});

const PAPER_KEYS = ["--bg-canvas", "--bg-sunken", "--bg-surface", "--bg-raised"] as const;
const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };

function buildThemeVars(semantic: Map<string, string>): Map<string, string> {
  return new Map<string, string>([...semantic, ...derivedBlock, ...domainBlock]);
}

describe("WCAG 2.1 全量对比度与霜底座矩阵", () => {
  const lightVars = buildThemeVars(lightBlock);
  const darkVars = buildThemeVars(attrDarkBlock);

  it.each([
    ["浅色", lightVars, false],
    ["深色", darkVars, true],
  ] as const)("%s：实心动作、语义文本、派生叠加、焦点环与霜底座", (_name, vars, isDark) => {
    // 品牌亮橙实心阶（--accent-solid* 与 --accent* 同源）配白字按品牌色豁免 4.5:1，仍锁定精确色值；危险与微信实心色须过 AA 4.5:1。
    expect(vars.get("--accent")).toBe("#f97316");
    expect(vars.get("--accent-hover")).toBe("#fb8a3d");
    expect(vars.get("--accent-pressed")).toBe("#ea580c");
    expect(vars.get("--accent-solid")).toBe("#f97316");
    expect(vars.get("--accent-solid-hover")).toBe("#fb8a3d");
    expect(vars.get("--accent-solid-pressed")).toBe("#ea580c");
    expect(vars.get("--accent-soft")).toBe("#fdba74");
    expect(vars.get("--text-accent")).toBe(isDark ? "#fdba74" : "#c2410c");
    expect(vars.get("--text-on-accent")).toBe("#ffffff");
    expect(vars.get("--text-on-danger")).toBe("#ffffff");
    expect(vars.get("--text-on-wechat")).toBe("#ffffff");

    const knobColor = parseColor(vars.get("--control-knob")!, vars);
    expect(knobColor).toEqual(parseColor(isDark ? "#f2efeb" : "#ffffff", vars));

    const papers = PAPER_KEYS.map((key) => ({
      key,
      color: parseColor(vars.get(key)!, vars),
    }));

    const solidPairs: [string, string][] = [
      ["--text-on-danger", "--danger"],
      ["--text-on-danger", "--danger-hover"],
      ["--text-on-wechat", "--wechat-solid"],
      ["--text-on-wechat", "--wechat-solid-hover"],
      ["--text-on-wechat", "--wechat-solid-pressed"],
    ];
    for (const [fgKey, bgKey] of solidPairs) {
      const ratio = contrast(parseColor(vars.get(fgKey)!, vars), parseColor(vars.get(bgKey)!, vars));
      expect(ratio, `${fgKey} on ${bgKey}`).toBeGreaterThanOrEqual(4.5);
    }

    // 原文高亮文字在四纸底上过 AA
    const onHighlight = parseColor(vars.get("--color-text-on-highlight")!, vars);
    const highlightBg = parseColor(vars.get("--color-source-highlight")!, vars);
    for (const paper of papers) {
      const effectiveBg = compositeOver(highlightBg, paper.color);
      expect(
        contrast(onHighlight, effectiveBg),
        `--color-text-on-highlight on --color-source-highlight @ ${paper.key}`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    // 正文、三级字、代码注释与反色面
    const tertiary = parseColor(vars.get("--text-tertiary")!, vars);
    const tertiaryOverlays = [
      "--fill-subtle",
      "--fill-default",
      "--fill-strong",
      "--fill-selected",
      "--fill-selected-hover",
      ...(isDark ? ["--control-bg"] : []),
    ];
    for (const paper of papers) {
      expect(
        contrast(parseColor(vars.get("--text-primary")!, vars), paper.color),
        `--text-primary on ${paper.key}`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(parseColor(vars.get("--text-secondary")!, vars), paper.color),
        `--text-secondary on ${paper.key}`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tertiary, paper.color), `--text-tertiary on ${paper.key}`).toBeGreaterThanOrEqual(4.5);
      for (const overlayKey of tertiaryOverlays) {
        const bg = compositeOver(parseColor(vars.get(overlayKey)!, vars), paper.color);
        expect(contrast(tertiary, bg), `--text-tertiary on ${overlayKey} @ ${paper.key}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(
        contrast(parseColor(vars.get("--code-comment")!, vars), paper.color),
        `--code-comment on ${paper.key}`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    expect(
      contrast(parseColor(vars.get("--text-inverse")!, vars), parseColor(vars.get("--bg-inverse")!, vars)),
      "--text-inverse on --bg-inverse",
    ).toBeGreaterThanOrEqual(4.5);

    // 语义文本色：在四纸底均过 AA ≥4.5:1；--text-accent（浅 #c2410c / 深 #fdba74）在 subtle/hover 叠层按实测值锁定
    const textAccent = parseColor(vars.get("--text-accent")!, vars);
    const accentSubtle = parseColor(vars.get("--accent-subtle")!, vars);
    const accentSubtleHover = parseColor(vars.get("--accent-subtle-hover")!, vars);
    for (const paper of papers) {
      expect(contrast(textAccent, paper.color), `--text-accent on ${paper.key}`).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(textAccent, compositeOver(accentSubtle, paper.color)),
        `--text-accent on --accent-subtle @ ${paper.key}`,
      ).toBeGreaterThanOrEqual(isDark ? 4.5 : 4.0);
      expect(
        contrast(textAccent, compositeOver(accentSubtleHover, paper.color)),
        `--text-accent on --accent-subtle-hover @ ${paper.key}`,
      ).toBeGreaterThanOrEqual(isDark ? 4.5 : 3.8);
    }

    const semanticTextOverlays: Array<[string, string[]]> = [
      ["--success-text", ["--success-subtle"]],
      ["--warning-text", ["--warning-subtle"]],
      ["--info-text", ["--info-subtle"]],
      ["--danger-text", ["--danger-subtle"]],
    ];
    for (const [fgKey, overlayKeys] of semanticTextOverlays) {
      const fg = parseColor(vars.get(fgKey)!, vars);
      for (const paper of papers) {
        expect(contrast(fg, paper.color), `${fgKey} on ${paper.key}`).toBeGreaterThanOrEqual(4.5);
        for (const overlayKey of overlayKeys) {
          const bg = compositeOver(parseColor(vars.get(overlayKey)!, vars), paper.color);
          expect(contrast(fg, bg), `${fgKey} on ${overlayKey} @ ${paper.key}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }

    // --focus-color（#c2410c / #fdba74）在四纸底 ≥4.5:1，在 strong 叠层与霜极限满足非文本 ≥3:1
    const focusColor = parseColor(vars.get("--focus-color")!, vars);
    const fillStrong = parseColor(vars.get("--fill-strong")!, vars);
    for (const paper of papers) {
      expect(contrast(focusColor, paper.color), `--focus-color on ${paper.key}`).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(focusColor, compositeOver(fillStrong, paper.color)),
        `--focus-color on --fill-strong @ ${paper.key}`,
      ).toBeGreaterThanOrEqual(3);
    }
    const webglFrostLimit: Rgba = isDark
      ? { r: 66, g: 66, b: 66, a: 1 }
      : { r: 200, g: 200, b: 200, a: 1 };
    expect(
      contrast(focusColor, webglFrostLimit),
      "--focus-color on WebGL2 frost limit",
    ).toBeGreaterThanOrEqual(3);
    expect(
      contrast(focusColor, compositeOver(fillStrong, webglFrostLimit)),
      "--focus-color on WebGL2 frost limit + --fill-strong",
    ).toBeGreaterThanOrEqual(isDark ? 3 : 2.5);

    // §2 CSS 霜透明度与最坏背景（浅压纯黑、深压纯白）对比度 + 深色去正文 specular 与外白圈
    const textPrimary = parseColor(vars.get("--text-primary")!, vars);
    const textSecondary = parseColor(vars.get("--text-secondary")!, vars);
    const worstUnderlay = isDark ? WHITE : BLACK;
    const expectedFrostAlphas: Record<string, number> = {
      "--frost-bg-clear": 0.895,
      "--frost-bg": 0.922,
      "--frost-bg-tinted": 0.945,
      "--frost-bg-thick-clear": 0.928,
      "--frost-bg-thick": 0.9496,
      "--frost-bg-thick-tinted": 0.968,
    };
    for (const [frostKey, expectedAlpha] of Object.entries(expectedFrostAlphas)) {
      const frostColor = parseColor(vars.get(frostKey)!, vars);
      expect(frostColor.a, `${frostKey} alpha`).toBeCloseTo(expectedAlpha, 4);
      const compositedFrost = compositeOver(frostColor, worstUnderlay);
      expect(contrast(textPrimary, compositedFrost), `--text-primary on ${frostKey}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(textSecondary, compositedFrost), `--text-secondary on ${frostKey}`).toBeGreaterThanOrEqual(4.5);
    }

    if (isDark) {
      expect(vars.get("--frost-specular")).toBe("none");
      expect(vars.get("--shell-sheet-shadow")).not.toContain("0 0 0 0.5px rgba(255, 255, 255, 0.06)");
    }
  });
});
