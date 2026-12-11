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
  detectLowEndDevice,
  FROST_PRESET_OPACITY,
  matchFrostPreset,
  resolveFrostOptics,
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
    expect(matchFrostPreset(FROST_PRESET_OPACITY.clear)).toBe("clear");
    expect(matchFrostPreset(FROST_PRESET_OPACITY.balanced)).toBe("balanced");
    expect(matchFrostPreset(FROST_PRESET_OPACITY.tinted)).toBe("tinted");
    expect(matchFrostPreset(0.5)).toBeNull();
    expect(clampFrostOpacity(1.5)).toBe(1);
    expect(clampFrostOpacity(-0.2)).toBe(0);

    const clearLight = resolveFrostOptics(FROST_PRESET_OPACITY.clear, false, "regular");
    const balLight = resolveFrostOptics(FROST_PRESET_OPACITY.balanced, false, "regular");
    const tintLight = resolveFrostOptics(FROST_PRESET_OPACITY.tinted, false, "regular");
    const balThick = resolveFrostOptics(FROST_PRESET_OPACITY.balanced, false, "thick");

    // Bottom readability floors: clear stays safe, balanced matches Mango baseline (~0.79 / ~0.87)
    expect(clearLight.cssAlpha).toBeGreaterThanOrEqual(0.65);
    expect(balLight.cssAlpha).toBeCloseTo(0.788, 2);
    expect(balThick.cssAlpha).toBeCloseTo(0.866, 2);
    expect(tintLight.cssAlpha).toBeGreaterThan(balLight.cssAlpha);
    // Clearer frost has stronger refraction & mirror reflection
    expect(clearLight.refraction).toBeGreaterThan(balLight.refraction);
    expect(clearLight.mirror).toBeGreaterThan(tintLight.mirror);
  });

  it("enforces 3-tier automatic degradation and accessibility precedence", () => {
    const capable = {
      hasWebGL2: true,
      isLowEndDevice: false,
      supportsBackdropFilter: true,
      prefersReducedTransparency: false,
      lowFxClass: false,
    };
    expect(resolveFrostTier("auto", capable)).toBe("liquid");
    expect(resolveFrostTier("lightweight", capable)).toBe("lightweight");
    expect(resolveFrostTier("solid", capable)).toBe("solid");
    // Low-end device falls back to lightweight CSS frost
    expect(resolveFrostTier("auto", { ...capable, isLowEndDevice: true })).toBe("lightweight");
    // Missing WebGL2 falls back to lightweight CSS frost
    expect(resolveFrostTier("auto", { ...capable, hasWebGL2: false })).toBe("lightweight");
    // Reduced transparency & mw-lowfx ALWAYS force solid
    expect(resolveFrostTier("liquid", { ...capable, prefersReducedTransparency: true })).toBe("solid");
    expect(resolveFrostTier("liquid", { ...capable, lowFxClass: true })).toBe("solid");

    expect(detectLowEndDevice({ rendererString: "Google SwiftShader" })).toBe(true);
    expect(detectLowEndDevice({ hardwareConcurrency: 2 })).toBe(true);
    expect(detectLowEndDevice({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(false);
  });
});
