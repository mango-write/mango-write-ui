import { describe, expect, it } from "vitest";
import {
  checkTokens,
  parseCssDeclarations,
  scanCssText,
  scanInlineStyleText,
  scanPiIcons,
  // @ts-expect-error -- 纯 JS 门禁脚本，无类型声明
} from "./check-tokens.mjs";

const LEGACY = new Set(["--color-primary-500", "--color-surface-0"]);

const SHARED = new Set([
  "--accent",
  "--accent-soft",
  "--bg-surface",
  "--bg-raised",
  "--fill-subtle",
  "--space-2",
  "--space-4",
  "--duration-fast",
  "--ease-standard",
  "--weight-medium",
  "--z-tooltip",
  "--palette-mango-300",
  ...LEGACY,
]);

describe("设计 token 门禁", () => {
  it("组件样式零违规（未定义 / 旧名 / 色板 / 裸值 / 霜面实色 / 遗留图标）", () => {
    const violations = checkTokens() as { file: string; line: number; rule: string; detail: string }[];
    expect(violations.map((v) => `${v.file}:${v.line} ${v.rule} ${v.detail}`)).toEqual([]);
  });

  it("no-pi-icon 拦截 pi-* 类名与 primeicons 引用", () => {
    const sample = [
      "<template>",
      '  <span class="mw-icon pi pi-check" />',
      "</template>",
      "<style>",
      '@import "primeicons/primeicons.css";',
      "</style>",
    ].join("\n");
    expect(scanPiIcons("src/components/Sample.vue", sample)).toEqual([
      { file: "src/components/Sample.vue", line: 2, rule: "no-pi-icon", detail: "pi-check" },
      { file: "src/components/Sample.vue", line: 5, rule: "no-pi-icon", detail: "primeicons" },
    ]);
  });

  it("完整解析多行 CSS 声明与 data URI 中的分号", () => {
    const css = [
      ".mw-demo {",
      '  mask-image: url("data:image/svg+xml;utf8,<svg/>");',
      "  padding:",
      "    var(--space-2)",
      "    var(--space-4);",
      "}",
    ].join("\n");
    const decls = parseCssDeclarations(css);
    expect(decls).toHaveLength(2);
    expect(decls[0].prop).toBe("mask-image");
    expect(decls[1].prop).toBe("padding");
    expect(decls[1].value).toContain("var(--space-4)");

    expect(
      scanCssText("packages/core/src/styles/components/demo.css", css, {
        definedTokens: SHARED,
        legacy: LEGACY,
      }),
    ).toEqual([]);
  });

  it("嵌套 var(--a, var(--b, ...)) fallback 正反例", () => {
    const valid = [
      ".mw-demo {",
      "  padding: var(--mw-pad, var(--mw-pad-inner, var(--space-2)));",
      "  margin: var(--mw-margin, 0px);",
      "  transform-origin: var(--reka-popover-origin, var(--radix-popover-origin, center));",
      "}",
    ].join("\n");
    expect(
      scanCssText("packages/core/src/styles/components/demo.css", valid, {
        definedTokens: SHARED,
        legacy: LEGACY,
      }),
    ).toEqual([]);

    const bad = [
      ".mw-demo {",
      "  padding:",
      "    var(--mw-pad, var(--mw-pad-inner, 14px));",
      "  color: var(--mw-c, var(--mw-d, #ff0000));",
      "  gap: var(--mw-gap, var(--missing-token));",
      "  border-color: var(--mw-b, var(--color-primary-500));",
      "}",
    ].join("\n");
    const hits = scanCssText("packages/core/src/styles/components/demo.css", bad, {
      definedTokens: SHARED,
      legacy: LEGACY,
    }) as { rule: string }[];
    expect(hits.map((h) => h.rule)).toEqual([
      "raw-length",
      "color-literal",
      "undefined-token",
      "legacy-token",
    ]);
  });

  it("局部 --mw-* 别名链展开、组件作用域隔离与别名环防死循环", () => {
    const valid = [
      ".mw-demo {",
      "  --mw-pad-a: var(--space-2);",
      "  --mw-pad-b: var(--mw-pad-a);",
      "  padding: var(--mw-pad-b);",
      "}",
    ].join("\n");
    expect(
      scanCssText("packages/core/src/styles/components/demo.css", valid, {
        definedTokens: SHARED,
        legacy: LEGACY,
      }),
    ).toEqual([]);

    const aliasEscape = [
      ".mw-demo {",
      "  --mw-raw-len: 14px;",
      "  --mw-raw-len-2: var(--mw-raw-len);",
      "  --mw-raw-color: #123456;",
      "  padding: var(--mw-raw-len-2);",
      "  color: var(--mw-raw-color);",
      "}",
    ].join("\n");
    const escapeHits = scanCssText("packages/core/src/styles/components/demo.css", aliasEscape, {
      definedTokens: SHARED,
      legacy: LEGACY,
    }) as { rule: string }[];
    expect(escapeHits.map((h) => h.rule)).toEqual(["raw-length", "color-literal"]);

    // 循环别名不得死循环，并报 cyclic-token
    const cyclic = [
      ".mw-demo {",
      "  --mw-a: var(--mw-b);",
      "  --mw-b: var(--mw-a);",
      "  padding: var(--mw-a);",
      "}",
    ].join("\n");
    const cyclicHits = scanCssText("packages/core/src/styles/components/demo.css", cyclic, {
      definedTokens: SHARED,
      legacy: LEGACY,
    }) as { rule: string }[];
    expect(cyclicHits.some((h) => h.rule === "cyclic-token")).toBe(true);

    // 跨组件未带 fallback 的 --mw-* 引用不得靠全局扁平集合放行
    const crossComp = ".mw-select { transform: translateY(var(--mw-popover-enter-y)); }";
    const crossHits = scanCssText("packages/core/src/styles/components/select.css", crossComp, {
      definedTokens: SHARED,
      legacy: LEGACY,
    }) as { rule: string; detail: string }[];
    expect(crossHits).toEqual([
      {
        file: "packages/core/src/styles/components/select.css",
        line: 1,
        rule: "undefined-token",
        detail: "--mw-popover-enter-y",
      },
    ]);
  });

  it("禁止 base.css 直接引用 --palette-*（--accent-soft 等语义别名合法）", () => {
    const validBase = "@theme { --color-primary-300: var(--accent-soft); }";
    expect(
      scanCssText("packages/core/src/base.css", validBase, {
        definedTokens: SHARED,
        legacy: LEGACY,
        isComponent: false,
        isBase: true,
      }),
    ).toEqual([]);

    const badBase = "@theme { --color-primary-300: var(--palette-mango-300); }";
    expect(
      scanCssText("packages/core/src/base.css", badBase, {
        definedTokens: SHARED,
        legacy: LEGACY,
        isComponent: false,
        isBase: true,
      }),
    ).toEqual([
      {
        file: "packages/core/src/base.css",
        line: 1,
        rule: "palette-in-base",
        detail: "--palette-mango-300",
      },
    ]);
  });

  it("Vue admin/site/lib 与 React TS/TSX 内联 style={{ ... }} 校验正反例", () => {
    const validReact = [
      "export function Demo() {",
      '  return <div style={{ "--mw-toast-depth": 1, padding: "var(--space-2)", zIndex: 5 }} />;',
      "}",
    ].join("\n");
    expect(
      scanInlineStyleText("packages/react/src/components/site/Demo.tsx", validReact, {
        definedTokens: SHARED,
        legacy: LEGACY,
      }),
    ).toEqual([]);

    const badReact = [
      "export function BadDemo() {",
      "  return (",
      "    <div",
      "      style={{",
      '        padding: "12px",',
      "        marginTop: 16,",
      '        color: "#ff0000",',
      "        fontWeight: 600,",
      "        zIndex: 999,",
      '        gap: "var(--missing-gap)",',
      "      }}",
      "    />",
      "  );",
      "}",
    ].join("\n");
    const reactHits = scanInlineStyleText(
      "packages/react/src/components/admin/BadDemo.tsx",
      badReact,
      { definedTokens: SHARED, legacy: LEGACY },
    ) as { rule: string }[];
    expect(reactHits.map((h) => h.rule)).toEqual([
      "raw-length",
      "raw-length",
      "color-literal",
      "raw-font-weight",
      "raw-z-index",
      "undefined-token",
    ]);

    const badVueLib = 'export function mount(el: HTMLElement) { el.style.zIndex = "var(--bad-z)"; }';
    expect(
      scanInlineStyleText("packages/vue/src/lib/demo.ts", badVueLib, {
        definedTokens: SHARED,
        legacy: LEGACY,
      }),
    ).toEqual([
      {
        file: "packages/vue/src/lib/demo.ts",
        line: 1,
        rule: "undefined-token",
        detail: "--bad-z",
      },
    ]);

    const badVueAdmin = '<template><div style="padding: 14px; color: var(--color-primary-500)" /></template>';
    const vueHits = scanInlineStyleText("packages/vue/src/components/admin/BadAdmin.vue", badVueAdmin, {
      definedTokens: SHARED,
      legacy: LEGACY,
    }) as { rule: string }[];
    expect(vueHits.map((h) => h.rule)).toEqual(["legacy-token", "raw-length"]);
  });

  it("opaque-in-frost 拦截 .mw-frost / 浮层实底并放行 .mw-dialog--maximized 等合法特例", () => {
    const valid = [
      ".mw-frost { background: var(--fill-subtle); }",
      ".mw-dialog--maximized { background-color: var(--bg-surface); }",
      ".mw-site-header__dropdown:not(.mw-frost) { background: var(--bg-raised); }",
      ".mw-frost .mw-head { background: var(--bg-raised); /* opaque-ok */ }",
    ].join("\n");
    expect(
      scanCssText("packages/core/src/styles/components/dialog.css", valid, {
        definedTokens: SHARED,
        legacy: LEGACY,
      }),
    ).toEqual([]);

    const badCss = [
      ".mw-frost .mw-card {",
      "  --mw-card-bg: var(--bg-raised);",
      "  background: var(--mw-card-bg);",
      "}",
      ".mw-frost--thick { background-color: var(--bg-surface); }",
    ].join("\n");
    const cssHits = scanCssText("packages/core/src/styles/components/custom.css", badCss, {
      definedTokens: SHARED,
      legacy: LEGACY,
      isFloating: false,
    }) as { rule: string }[];
    expect(cssHits.map((h) => h.rule)).toEqual(["opaque-in-frost", "opaque-in-frost"]);

    const badReactFrost = [
      "export function FrostCard() {",
      '  return <div className="mw-frost" style={{ backgroundColor: "var(--bg-raised)" }} />;',
      "}",
    ].join("\n");
    const reactFrostHits = scanInlineStyleText(
      "packages/react/src/components/Card.tsx",
      badReactFrost,
      { definedTokens: SHARED, legacy: LEGACY, isFloating: false },
    ) as { rule: string }[];
    expect(reactFrostHits.map((h) => h.rule)).toEqual(["opaque-in-frost"]);
  });
});
