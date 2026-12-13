import { describe, expect, it } from "vitest";
import {
  SLIDER_LENS_OPTICS,
  computePressedLens,
  resolveSwitchRelease,
  scaleLensOptics,
  stepSliderStretch,
} from "./lens-core.js";

describe("headless/lens-core", () => {
  it("melts resting frosted pill into clear refracting lens on press", () => {
    const rest = { w: 81, h: 51 };
    const held = { w: 81 * 1.55, h: 51 * 1.55 };

    const atRest = computePressedLens(0, rest, held, 1, SLIDER_LENS_OPTICS);
    expect(atRest.frost).toBe(1);
    expect(atRest.shadowOpacity).toBe(0);
    expect(atRest.inner).toBe(0);
    expect(atRest.hx).toBeCloseTo(rest.w / 2);

    const pressed = computePressedLens(1, rest, held, 1, SLIDER_LENS_OPTICS);
    expect(pressed.frost).toBe(0);
    expect(pressed.refract).toBeGreaterThan(atRest.refract * 10);
    expect(pressed.hx).toBeCloseTo(held.w / 2);
    expect(pressed.shadowOpacity).toBeGreaterThan(0);

    // 松手弹簧负过冲不应让胶囊缩得比静止尺寸更小
    const undershoot = computePressedLens(-0.1, rest, held, 1, SLIDER_LENS_OPTICS);
    expect(undershoot.hx).toBeCloseTo(rest.w / 2);
    expect(undershoot.hy).toBeCloseTo(rest.h / 2);
  });

  it("scales spatial optics proportionally to lens height", () => {
    const scaled = scaleLensOptics(SLIDER_LENS_OPTICS, 0.5);
    expect(scaled.refraction).toBeCloseTo(SLIDER_LENS_OPTICS.refraction * 0.5);
    expect(scaled.bevelWidth).toBeCloseTo(SLIDER_LENS_OPTICS.bevelWidth * 0.5);
    expect(scaled.shadowSoftness).toBeCloseTo(SLIDER_LENS_OPTICS.shadowSoftness * 0.5);
  });

  it("resolves switch release for tap, halfway drag, and flick velocity", () => {
    expect(
      resolveSwitchRelease({
        currentOn: false,
        moved: false,
        dragPos: null,
        endX: 10,
        endTime: 100,
        trail: [{ x: 10, t: 90 }],
      }),
    ).toBe(true);

    // 未拖过半程（dragPos=0.25）但右甩速度够快 → 切到 true
    expect(
      resolveSwitchRelease({
        currentOn: false,
        moved: true,
        dragPos: 0.25,
        endX: 24,
        endTime: 140,
        trail: [{ x: 10, t: 100 }],
      }),
    ).toBe(true);

    // 慢拖未过半程 → 保持 false
    expect(
      resolveSwitchRelease({
        currentOn: false,
        moved: true,
        dragPos: 0.35,
        endX: 14,
        endTime: 220,
        trail: [{ x: 10, t: 100 }],
      }),
    ).toBe(false);
  });

  it("clamps velocity-driven slider stretch within ±4%", () => {
    const pos = stepSliderStretch(0, 50000, 1 / 60);
    expect(pos).toBeGreaterThan(0);
    expect(pos).toBeLessThanOrEqual(0.04);
    const neg = stepSliderStretch(0, -50000, 1 / 60);
    expect(neg).toBeLessThan(0);
    expect(neg).toBeGreaterThanOrEqual(-0.04);
  });
});
