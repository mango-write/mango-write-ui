/**
 * MangoWrite UI · 微透镜控件物理与光学纯内核（零 DOM / 框架依赖）
 *
 * 吸收自 bilalgursen/liquid-glass (MIT) 的微透镜按压融合模型：
 * 静止时为克制平静的实心胶囊/顶盖，按压或滑动跨越时融化为清澈折光透镜，落位后平滑收束。
 */
import { clamp, lerp } from "./motion-core.js";

export interface LensOptics {
  refraction: number;
  restRefraction: number;
  bevelWidth: number;
  cornerRadius: number;
  magnification: number;
  dispersion: number;
  blurCenter: number;
  blurEdge: number;
  frostBlur: number;
  rimIntensity: number;
  topReflection: number;
  innerShading: number;
  causticStrength: number;
  shadowOpacity: number;
  shadowSoftness: number;
  shadowOffset: number;
}

export interface LensState {
  x: number;
  y: number;
  hx: number;
  hy: number;
  radius: number;
  bevel: number;
  refract: number;
  mag: number;
  disp: number;
  blurCenter: number;
  blurEdge: number;
  frost: number;
  rim: number;
  caustic: number;
  inner: number;
  topRefl: number;
  shadowOpacity: number;
  shadowSoftness: number;
  shadowOffset: number;
  stretchX: number;
  stretchY: number;
  shiftX: number;
  /** 可选纵向速度偏移（供纵向 Slider 透镜使用） */
  shiftY?: number;
  /** 可选覆盖静止霜色（CSS 颜色或解析后的 RGB） */
  frostCenter?: [number, number, number];
  frostEdge?: [number, number, number];
  /** iOS 26 对角弧面贴边高光强度（0~1，默认 0） */
  bezelShine?: number;
  /** 极细内描边透明度（0~1，默认 0） */
  rimBorderAlpha?: number;
  /** 极细内描边颜色（RGB 0~1，默认纯白） */
  rimBorderRgb?: [number, number, number];
  /** 极细内描边宽度（CSS px，默认 0.75） */
  rimBorderWidth?: number;
  /** 顶面基础微压暗（默认 0.02，分段静止胶囊可设 0 避免顶部发灰） */
  topBase?: number;
  /** 仅透镜模式下前景文字层不透明度（0~1；未设置时按 uFrost 平滑显露） */
  fgAlpha?: number;
  visible?: boolean;
}

/** 微透镜光学基准（120 设计单位高度，源自 liquid-glass hero slider） */
export const SLIDER_LENS_OPTICS: LensOptics = {
  refraction: 37,
  restRefraction: 6,
  bevelWidth: 62,
  cornerRadius: 126,
  magnification: 0,
  dispersion: 0.12,
  blurCenter: 0.35,
  blurEdge: 2.2,
  frostBlur: 4,
  rimIntensity: 0.55,
  topReflection: 0.3,
  innerShading: 0.1,
  causticStrength: 0.08,
  shadowOpacity: 0.12,
  shadowSoftness: 34,
  shadowOffset: 22,
};

/** 开关甩动惯性阈值：80ms 滑动窗口内速度 >= 0.11 px/ms 即按甩动方向切换。 */
export const SWITCH_FLICK = {
  speedPxPerMs: 0.11,
  windowMs: 80,
  dragThresholdPx: 3,
} as const;

/** 按透镜高度比例等比缩放空间光学量。 */
export function scaleLensOptics(o: LensOptics, k: number): LensOptics {
  return {
    ...o,
    refraction: o.refraction * k,
    restRefraction: o.restRefraction * k,
    bevelWidth: o.bevelWidth * k,
    shadowSoftness: o.shadowSoftness * k,
    shadowOffset: o.shadowOffset * k,
  };
}

/**
 * 在静止胶囊与按压清澈透镜之间插值；限制 press >= 0 防止松手回弹缩得比静止尺寸更小。
 */
export function computePressedLens(
  press: number,
  rest: { w: number; h: number },
  held: { w: number; h: number },
  frostAtRest: number,
  o: LensOptics = SLIDER_LENS_OPTICS,
): Omit<LensState, "x" | "y" | "stretchX" | "stretchY" | "shiftX"> {
  const p = clamp(press, 0, 1.12);
  const pc = clamp(press, 0, 1);
  const hx = lerp(rest.w / 2, held.w / 2, p);
  const hy = lerp(rest.h / 2, held.h / 2, p);
  const frost = frostAtRest * (1 - pc);
  const clear = 1 - frost;
  return {
    hx,
    hy,
    radius: Math.min(lerp(rest.h / 2, o.cornerRadius, pc), Math.min(hx, hy) - 1),
    bevel: Math.max(lerp(rest.h * 0.42, o.bevelWidth, pc), 2),
    refract: lerp(o.restRefraction, o.refraction, pc) * lerp(0.06, 1, clear),
    mag: o.magnification * pc,
    disp: o.dispersion * clear,
    blurCenter: lerp(o.blurCenter, o.frostBlur, frost),
    blurEdge: lerp(o.blurEdge, o.frostBlur, frost),
    frost,
    rim: o.rimIntensity * lerp(0.04, 1, clear),
    caustic: o.causticStrength * clear,
    inner: o.innerShading * clear,
    topRefl: o.topReflection * clear,
    shadowOpacity: o.shadowOpacity * lerp(0.55, 1, pc) * clear,
    shadowSoftness: o.shadowSoftness * lerp(0.6, 1, pc),
    shadowOffset: o.shadowOffset * lerp(0.5, 1, pc),
  };
}

export interface SwitchTrailSample {
  x: number;
  t: number;
}

/** 裁决开关指针抬起后的终态：轻点直接翻转；拖拽优先按甩动速度，否则按 0.5 过半判定。 */
export function resolveSwitchRelease(params: {
  currentOn: boolean;
  moved: boolean;
  dragPos: number | null;
  endX: number;
  endTime: number;
  trail: readonly SwitchTrailSample[];
}): boolean {
  if (!params.moved) return !params.currentOn;
  const first = params.trail[0];
  if (first) {
    const span = params.endTime - first.t;
    if (span > 0 && span <= SWITCH_FLICK.windowMs * 2) {
      const speed = (params.endX - first.x) / span;
      if (Math.abs(speed) >= SWITCH_FLICK.speedPxPerMs) {
        return speed > 0;
      }
    }
  }
  return (params.dragPos ?? (params.currentOn ? 1 : 0)) > 0.5;
}

/** 滑块拖动速度到挤压拉伸系数（±4% 限幅），平滑防抖。 */
export function stepSliderStretch(
  currentStretch: number,
  velocityUnitsPerSec: number,
  dt: number,
  motionStretch = 3,
): number {
  const target = clamp(velocityUnitsPerSec * 3e-5 * motionStretch, -0.04, 0.04);
  return currentStretch + (target - currentStretch) * Math.min(1, dt * 18);
}
