import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "mobile-tokens.css"), "utf8").replace(/\r\n/g, "\n");
const varCss = readFileSync(join(__dirname, "var.css"), "utf8").replace(/\r\n/g, "\n");

function extractBlock(source: string, selector: string): string {
  const start = source.indexOf(selector);
  if (start === -1) throw new Error(`Missing selector ${selector}`);
  const open = source.indexOf("{", start);
  const close = source.indexOf("}", open);
  return source.slice(open + 1, close);
}

function token(source: string, name: string): string {
  const match = source.match(new RegExp(`${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`Missing token ${name}`);
  return match[1]!.trim();
}

function resolveVar(source: string, expr: string, depth = 0): string {
  if (depth > 8) throw new Error(`Cyclic var reference: ${expr}`);
  const m = expr.trim().match(/^var\(\s*(--[a-z0-9-]+)\s*\)$/i);
  if (!m) return expr.trim();
  return resolveVar(source, token(source, m[1]!), depth + 1);
}

function parseRgbOrHex(expr: string): { r: number; g: number; b: number; a: number } {
  const hex = expr.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (hex) {
    return {
      r: parseInt(hex[1]!, 16),
      g: parseInt(hex[2]!, 16),
      b: parseInt(hex[3]!, 16),
      a: 1,
    };
  }
  const rgb = expr.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([0-9.]+)\s*\)$/);
  if (rgb) {
    return {
      r: Number(rgb[1]),
      g: Number(rgb[2]),
      b: Number(rgb[3]),
      a: Number(rgb[4]),
    };
  }
  throw new Error(`Unsupported color: ${expr}`);
}

function luminance(hex: string): number {
  const channels = [1, 3, 5]
    .map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(foreground: string, background: string): number {
  const light = Math.max(luminance(foreground), luminance(background));
  const dark = Math.min(luminance(foreground), luminance(background));
  return (light + 0.05) / (dark + 0.05);
}

describe("mobile semantic tokens & contrast", () => {
  it("scopes mobile tokens to page / .mw-mp-root with forced light/dark scopes and concentric capsule geometry", () => {
    expect(css).not.toMatch(/:root\b/);
    expect(css).not.toContain("--mp-navbar-h");
    expect(css).toContain("page,\n.mw-mp-root");

    // 包内强制浅色与深色作用域均须完整存在
    for (const scope of [
      'page[data-theme="light"]',
      "page.mw-theme-light",
      '.mw-mp-root[data-theme="light"]',
      ".mw-mp-root.mw-theme-light",
      'page[data-theme="dark"]',
      "page.mw-theme-dark",
      '.mw-mp-root[data-theme="dark"]',
      ".mw-mp-root.mw-theme-dark",
    ]) {
      expect(css).toContain(scope);
    }

    expect(token(css, "--mp-size-xs-h")).toBe("28px");
    expect(token(css, "--mp-size-sm-h")).toBe("36px");
    expect(token(css, "--mp-size-md-h")).toBe("44px");
    expect(token(css, "--mp-size-lg-h")).toBe("48px");
    expect(token(css, "--mp-size-md-radius")).toBe("var(--radius-full)");
    expect(token(css, "--mp-chip-h")).toBe("32px");
    expect(token(css, "--mp-back-btn-size")).toBe("44px");
    expect(token(css, "--mp-tabbar-h")).toBe("56px");
    expect(token(css, "--mp-float-inset")).toBe("var(--space-3)");
    expect(token(css, "--mp-card-radius")).toBe("20px");
    expect(token(css, "--mp-cell-px")).toBe("var(--space-4)");
    expect(token(css, "--mp-sheet-inset")).toBe("var(--space-3)");
    expect(token(css, "--mp-sheet-radius")).toBe("28px");
    expect(token(css, "--mp-dialog-radius")).toBe("28px");
  });

  it("syncs solid accent scale, danger, semantic text tokens, and MP frost alphas", () => {
    expect(token(css, "--mp-accent-ink")).toBe("var(--text-on-accent)");
    expect(token(css, "--mp-accent-solid")).toBe("var(--accent-solid)");
    expect(token(css, "--mp-accent-solid-hover")).toBe("var(--accent-solid-hover)");
    expect(token(css, "--mp-accent-solid-pressed")).toBe("var(--accent-solid-pressed)");
    expect(token(css, "--mp-text-on-accent")).toBe("var(--text-on-accent)");
    expect(token(css, "--mp-danger")).toBe("var(--danger)");
    expect(token(css, "--mp-danger-hover")).toBe("var(--danger-hover)");
    expect(token(css, "--mp-danger-text")).toBe("var(--danger-text)");
    expect(token(css, "--mp-text-on-danger")).toBe("var(--text-on-danger)");
    expect(token(css, "--mp-text-tertiary")).toBe("var(--text-tertiary)");
    expect(token(css, "--mp-text-accent")).toBe("var(--text-accent)");
    expect(token(css, "--mp-success-text")).toBe("var(--success-text)");
    expect(token(css, "--mp-warning-text")).toBe("var(--warning-text)");
    expect(token(css, "--mp-text-meta")).toBe("var(--text-secondary)");

    const lightBlock = extractBlock(css, 'page[data-theme="light"]');
    const darkBlock = extractBlock(css, 'page[data-theme="dark"]');

    const frostAlphas: Record<string, number> = {
      "--mp-frost-bg-clear": 0.895,
      "--mp-frost-bg": 0.922,
      "--mp-frost-bg-tinted": 0.945,
      "--mp-frost-bg-thick-clear": 0.928,
      "--mp-frost-bg-thick": 0.9496,
      "--mp-frost-bg-thick-tinted": 0.968,
    };
    for (const [key, alpha] of Object.entries(frostAlphas)) {
      const l = parseRgbOrHex(token(lightBlock, key));
      const d = parseRgbOrHex(token(darkBlock, key));
      expect([l.r, l.g, l.b]).toEqual([252, 250, 247]);
      expect(l.a).toBeCloseTo(alpha, 4);
      expect([d.r, d.g, d.b]).toEqual([34, 32, 30]);
      expect(d.a).toBeCloseTo(alpha, 4);
    }

    expect(token(lightBlock, "--mp-frost-specular")).toBe("var(--frost-specular)");
    expect(token(darkBlock, "--mp-frost-specular")).toBe("none");

    // 结合 var.css 浅色与深色基值验证品牌亮橙白字豁免、危险按钮及语义文本对比度 ≥ AA
    const varLight = extractBlock(varCss, ':root,\n[data-theme="light"]');
    const varDark = extractBlock(varCss, '[data-theme="dark"] {');
    for (const themeBlock of [varLight, varDark]) {
      const onAccent = resolveVar(themeBlock, token(css, "--mp-text-on-accent"));
      const accentInk = resolveVar(themeBlock, token(css, "--mp-accent-ink"));
      expect(onAccent).toBe("#ffffff");
      expect(accentInk).toBe("#ffffff");
      expect(resolveVar(themeBlock, token(css, "--mp-accent-solid"))).toBe("#f97316");
      expect(resolveVar(themeBlock, token(css, "--mp-accent-solid-hover"))).toBe("#fb8a3d");
      expect(resolveVar(themeBlock, token(css, "--mp-accent-solid-pressed"))).toBe("#ea580c");
      const onDanger = resolveVar(themeBlock, token(css, "--mp-text-on-danger"));
      expect(contrast(onDanger, resolveVar(themeBlock, token(css, "--mp-danger")))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(onDanger, resolveVar(themeBlock, token(css, "--mp-danger-hover")))).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(resolveVar(themeBlock, token(css, "--mp-text-tertiary")), token(themeBlock, "--bg-canvas")),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(resolveVar(themeBlock, token(css, "--mp-text-tertiary")), token(themeBlock, "--bg-raised")),
      ).toBeGreaterThanOrEqual(4.5);
      for (const fgKey of ["--mp-text-accent", "--mp-success-text", "--mp-warning-text"]) {
        expect(
          contrast(resolveVar(themeBlock, token(css, fgKey)), token(themeBlock, "--bg-canvas")),
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(resolveVar(themeBlock, token(css, fgKey)), token(themeBlock, "--bg-raised")),
        ).toBeGreaterThanOrEqual(4.5);
      }
    }

    expect(contrast(token(varLight, "--text-secondary"), token(varLight, "--bg-canvas"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(varDark, "--text-secondary"), token(varDark, "--bg-canvas"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(varLight, "--text-primary"), token(varLight, "--bg-sunken"))).toBeGreaterThanOrEqual(7);
  });
});
