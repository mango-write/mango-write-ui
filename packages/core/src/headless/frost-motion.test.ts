import { describe, expect, it } from "vitest";
import {
  computeGrowAxes,
  fitRectInRoundedBox,
  formatSafeBlur,
  MOTION_SPRINGS,
  rubberBand,
  stepSpring,
} from "./motion-core.js";
import {
  clampFrostOpacity,
  DEFAULT_FROST_OPACITY,
  FROST_PRESET_OPACITY,
  matchFrostPreset,
  parseFrostTier,
  resolveFrostCssAlpha,
  resolveFrostTier,
} from "./frost-core.js";

describe("motion-core", () => {
  it("settles analytical spring smoothly to target without instability", () => {
    const s = { x: 0, v: 0 };
    let moving = true;
    let steps = 0;
    while (moving && steps < 300) {
      moving = stepSpring(s, 1, MOTION_SPRINGS.press, 1 / 60);
      steps += 1;
    }
    expect(moving).toBe(false);
    expect(s.x).toBe(1);
    expect(s.v).toBe(0);
  });

  it("applies asymmetric pouring axes in grow mode", () => {
    const midY = computeGrowAxes(0.5, true);
    expect(midY.py).toBeGreaterThan(midY.px);
    const midX = computeGrowAxes(0.5, false);
    expect(midX.px).toBeGreaterThan(midX.py);
  });

  it("drops micro-blur below 2 device px to avoid Safari clipping artifacts", () => {
    expect(formatSafeBlur(0.8, 2)).toBe("");
    expect(formatSafeBlur(1.5, 2)).toBe("blur(1.5px)");
  });

  it("fits inner rectangle inside pill corners cleanly", () => {
    const k = fitRectInRoundedBox({ hx: 40, hy: 20, r: 20 }, 0, 0, 40, 20);
    expect(k).toBeGreaterThan(0.5);
    expect(k).toBeLessThan(1);
    expect(rubberBand(200, 10)).toBeLessThan(10);
  });
});

describe("frost-core", () => {
  it("maps global presets and continuous opacity monotonically while protecting contrast", () => {
    expect(FROST_PRESET_OPACITY).toEqual({ clear: 0.35, balanced: 0.62, tinted: 0.85 });
    expect(DEFAULT_FROST_OPACITY).toBe(0.62);
    expect(matchFrostPreset(FROST_PRESET_OPACITY.clear)).toBe("clear");
    expect(matchFrostPreset(FROST_PRESET_OPACITY.balanced)).toBe("balanced");
    expect(matchFrostPreset(FROST_PRESET_OPACITY.tinted)).toBe("tinted");
    expect(matchFrostPreset(0.5)).toBeNull();
    expect(clampFrostOpacity(1.5)).toBe(1);
    expect(clampFrostOpacity(-0.2)).toBe(0);

    // CSS alpha formulas: regular = 0.86 + 0.10*t, thick = 0.90 + 0.08*t
    expect(resolveFrostCssAlpha(FROST_PRESET_OPACITY.clear, "regular")).toBeCloseTo(0.895, 4);
    expect(resolveFrostCssAlpha(FROST_PRESET_OPACITY.balanced, "regular")).toBeCloseTo(0.922, 4);
    expect(resolveFrostCssAlpha(FROST_PRESET_OPACITY.tinted, "regular")).toBeCloseTo(0.945, 4);
    expect(resolveFrostCssAlpha(FROST_PRESET_OPACITY.balanced, "thick")).toBeCloseTo(0.9496, 4);
    expect(resolveFrostCssAlpha(-1, "regular")).toBeCloseTo(0.86, 4);
    expect(resolveFrostCssAlpha(2, "thick")).toBeCloseTo(0.98, 4);

    // Legacy persisted "liquid" degrades cleanly to "auto"
    expect(parseFrostTier("liquid")).toBe("auto");
    expect(parseFrostTier("lightweight")).toBe("lightweight");
    expect(parseFrostTier("solid")).toBe("solid");
  });

  it("enforces 2-tier automatic degradation and accessibility precedence", () => {
    const capable = {
      supportsBackdropFilter: true,
      prefersReducedTransparency: false,
      lowFxClass: false,
      forcedColors: false,
    };
    expect(resolveFrostTier("auto", capable)).toBe("lightweight");
    expect(resolveFrostTier("lightweight", capable)).toBe("lightweight");
    expect(resolveFrostTier("solid", capable)).toBe("solid");
    // Reduced transparency, forced-colors, mw-lowfx, and missing backdrop-filter ALWAYS force solid
    expect(resolveFrostTier("auto", { ...capable, prefersReducedTransparency: true })).toBe("solid");
    expect(resolveFrostTier("lightweight", { ...capable, lowFxClass: true })).toBe("solid");
    expect(resolveFrostTier("lightweight", { ...capable, forcedColors: true })).toBe("solid");
    expect(resolveFrostTier("lightweight", { ...capable, supportsBackdropFilter: false })).toBe("solid");
    expect(resolveFrostTier("auto", { ...capable, supportsBackdropFilter: false })).toBe("solid");
  });
});
