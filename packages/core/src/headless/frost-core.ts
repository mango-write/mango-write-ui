/**
 * MangoWrite UI · 全组件库霜材质层（Frost Material）无头核心（零 DOM / 框架依赖）
 *
 * 职责：
 * 1. 定义类 iOS 26 的全局不透明度连续输入（0..1）与三档语义预设（clear / balanced / tinted）；
 * 2. 定义三级自动降级决策（liquid WebGL2 → lightweight CSS 霜 → solid 不透明兜底）；
 * 3. 将单一全局不透明度映射为安全、高对比度的 WebGL2 光学参数与轻量 CSS alpha。
 */
import { clamp, lerp, type MotionTempo, parseMotionTempo } from "./motion-core.js";

export type FrostPreset = "clear" | "balanced" | "tinted";
export type FrostTierPreference = "auto" | "liquid" | "lightweight" | "solid";
export type ResolvedFrostTier = "liquid" | "lightweight" | "solid";
export type FrostVariant = "regular" | "thick";

export const DEFAULT_FROST_STORAGE_KEY = "mango-write:frost";
export const VALID_FROST_PRESETS: readonly FrostPreset[] = ["clear", "balanced", "tinted"];
export const VALID_FROST_TIERS: readonly FrostTierPreference[] = [
  "auto",
  "liquid",
  "lightweight",
  "solid",
];

export const FROST_PRESET_OPACITY: Record<FrostPreset, number> = {
  clear: 0.35,
  balanced: 0.62,
  tinted: 0.85,
};

export const DEFAULT_FROST_PRESET: FrostPreset = "balanced";
export const DEFAULT_FROST_OPACITY = FROST_PRESET_OPACITY.balanced;
export const DEFAULT_FROST_TIER: FrostTierPreference = "auto";

export interface FrostExperimentalFlags {
  /** 按钮按住拖拽橡皮筋拉伸（默认关闭，保持高密度工作台克制） */
  pull: boolean;
  /** 相邻按钮靠近液滴融合（默认关闭，按需开启） */
  cohesion: boolean;
}

export interface FrostConfigSnapshot {
  /** 全局霜不透明度连续控制输入（0 ~ 1，非裸 alpha） */
  opacity: number;
  /** 若当前 opacity 贴合三档预设之一则返回预设名，否则 null */
  preset: FrostPreset | null;
  /** 用户/宿主设定的性能档偏好 */
  tierPreference: FrostTierPreference;
  /** 结合设备与无障碍信号解析后的实际渲染档 */
  resolvedTier: ResolvedFrostTier;
  /** 全局动效节拍 */
  tempo: MotionTempo;
  /** 实验室物理交互开关（默认全关） */
  experimental: FrostExperimentalFlags;
}

export interface FrostCapabilities {
  hasWebGL2: boolean;
  isLowEndDevice: boolean;
  supportsBackdropFilter: boolean;
  prefersReducedTransparency: boolean;
  lowFxClass: boolean;
  forcedColors?: boolean;
}

export interface DeviceSignals {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  rendererString?: string;
  coarsePointer?: boolean;
}

export interface ResolvedFrostOptics {
  /** 液态玻璃底色覆盖率（0 ~ 1，确保文字高对比度） */
  tintCover: number;
  /** 轻量 CSS 霜底色 alpha（与 base.css 公式严格一致） */
  cssAlpha: number;
  /** 磨砂高斯模糊半径（CSS px） */
  blurPx: number;
  /** 磨砂覆盖锐利折射的比例（0 ~ 1） */
  frostMix: number;
  /** 边缘磨砂相对中心的倍率 */
  frostEdge: number;
  /** 折射强度倍率 */
  refraction: number;
  /** 边缘折射衰减指数（越小折光越向内延伸） */
  bendCurve: number;
  /** 边缘折射深度倍率 */
  bendDepth: number;
  /** 色散强度（克制，避免阅读正文发花） */
  dispersion: number;
  /** 透出背景饱和度倍率 */
  saturation: number;
  /** 边缘环境倒影权重（0 ~ 1） */
  mirror: number;
  /** 边缘高光强度 */
  rimLight: number;
  /** 极细内描边透明度与宽度 */
  borderAlpha: number;
  borderWidth: number;
  /** 霜底色 RGB（0 ~ 1） */
  tintRgb: [number, number, number];
  /** 内描边 RGB（0 ~ 1） */
  borderRgb: [number, number, number];
  /** 表面明暗语义（驱动 data-mw-frost-tone） */
  tone: "light" | "dark";
  /** 着色器背景调制参数：(brightness, contrast, darkFlag) */
  uTone: [number, number, number];
}

const SOFTWARE_RENDERER_RE =
  /swiftshader|llvmpipe|softpipe|software|microsoft basic render|angle.*warp/i;

export function clampFrostOpacity(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_FROST_OPACITY;
  return Math.round(clamp(raw, 0, 1) * 100) / 100;
}

export function parseFrostPreset(raw: string | null | undefined): FrostPreset | null {
  return VALID_FROST_PRESETS.includes(raw as FrostPreset) ? (raw as FrostPreset) : null;
}

export function parseFrostTier(raw: string | null | undefined): FrostTierPreference {
  return VALID_FROST_TIERS.includes(raw as FrostTierPreference)
    ? (raw as FrostTierPreference)
    : DEFAULT_FROST_TIER;
}

export function matchFrostPreset(opacity: number): FrostPreset | null {
  const v = clampFrostOpacity(opacity);
  for (const preset of VALID_FROST_PRESETS) {
    if (Math.abs(v - FROST_PRESET_OPACITY[preset]) <= 0.015) return preset;
  }
  return null;
}

export function detectLowEndDevice(signals: DeviceSignals): boolean {
  if (signals.rendererString && SOFTWARE_RENDERER_RE.test(signals.rendererString)) return true;
  if (typeof signals.deviceMemory === "number" && signals.deviceMemory > 0 && signals.deviceMemory <= 2) {
    return true;
  }
  if (
    typeof signals.hardwareConcurrency === "number" &&
    signals.hardwareConcurrency > 0 &&
    signals.hardwareConcurrency <= 2
  ) {
    return true;
  }
  return false;
}

/**
 * 三级自动降级解析：
 * - 无障碍 `prefers-reduced-transparency` / `forced-colors: active` / `html.mw-lowfx` / `[data-fx="low"]` / 不支持 `backdrop-filter` 一律落入 `solid`；
 * - 显式 `lightweight` / 低性能设备 / 无 WebGL2 落入轻量级 CSS 霜；
 * - 具备硬件 WebGL2 的高端桌面设备默认启用 `liquid`。
 */
export function resolveFrostTier(
  preference: FrostTierPreference,
  cap: FrostCapabilities,
): ResolvedFrostTier {
  if (cap.prefersReducedTransparency || cap.lowFxClass || cap.forcedColors) return "solid";
  if (preference === "solid") return "solid";
  if (!cap.supportsBackdropFilter) return "solid";
  if (preference === "lightweight") return "lightweight";
  if (preference === "liquid") {
    return cap.hasWebGL2 ? "liquid" : "lightweight";
  }
  // preference === "auto"
  if (cap.hasWebGL2 && !cap.isLowEndDevice) return "liquid";
  return "lightweight";
}

/** 计算最终 pass 背景调制参数 uTone (brightness, contrast, darkFlag)。 */
export function resolveFrostTone(
  isDark: boolean,
  variant: FrostVariant = "regular",
): [number, number, number] {
  if (variant === "thick") {
    return isDark ? [0.62, 1.06, 1] : [1.07, 1, 0];
  }
  return isDark ? [0.68, 1.05, 1] : [1.05, 1, 0];
}

/**
 * 将全局连续不透明度输入（0 ~ 1）映射为完整、可读性受保护的液态玻璃光学与 CSS 参数。
 * - opacity 越低（偏 clear）：底色覆盖温和下探但守住可读下限，边缘折射、高光与环境倒影显著增强；
 * - opacity 适中（balanced = 0.62）：精确贴合 MangoWrite 现有「纸与霜」质感基线；
 * - opacity 越高（偏 tinted）：底色趋近厚霜、磨砂加重、折射收敛，保障密集文字场景零干扰。
 */
export function resolveFrostOptics(
  opacityInput: number,
  isDark: boolean,
  variant: FrostVariant = "regular",
): ResolvedFrostOptics {
  const t = clampFrostOpacity(opacityInput);
  const thick = variant === "thick";

  // 与 base.css 公式完全同步：
  // regular: clamp(0.86, 0.86 + t * 0.10, 0.96) -> clear 0.895 / balanced 0.922 / tinted 0.945
  // thick:   clamp(0.90, 0.90 + t * 0.08, 0.98) -> clear 0.928 / balanced 0.9496 / tinted 0.968
  const cssAlpha = thick
    ? clamp(0.9 + t * 0.08, 0.9, 0.98)
    : clamp(0.86 + t * 0.1, 0.86, 0.96);

  // 两主题 WebGL2 底色覆盖率统一锚定：regular 0.80–0.92，thick 0.86–0.98
  const tintCover = thick
    ? clamp(0.86 + t * 0.12, 0.86, 0.98)
    : clamp(0.8 + t * 0.12, 0.8, 0.92);

  // 对齐 liquid-glass 面板级柔焦与弧面折光曲线：
  // clear 档更通透、弧面折射与边缘色散更灵动；tinted 档更凝实、阅读零干扰
  const blurPx = thick ? lerp(8.5, 14.5, t) : lerp(5.5, 12.0, t);
  const frostMix = 1.0;
  const frostEdge = 1.0;
  const clarity = 1 - t;
  const refraction = (thick ? 0.85 : 1.0) * lerp(0.55, 1.35, clarity);
  const bendCurve = lerp(12, 8, clarity);
  const bendDepth = lerp(0.16, thick ? 0.24 : 0.28, clarity);
  const dispersion = thick ? lerp(0.04, 0.14, clarity) : lerp(0.06, 0.22, clarity);
  const saturation = isDark ? lerp(1.25, 1.48, clarity) : lerp(1.28, 1.56, clarity);
  const mirror = (thick ? 0.22 : 0.38) * lerp(0.15, 0.85, clarity);
  // 驱动 iOS 26 / Glisse 贴边弧面高光强度（dist=0..1.22px 无台阶）
  const rimLight = (thick ? 0.52 : 0.68) * lerp(0.55, 1.05, clarity);

  // 浅色暖纸白 rgb(252, 250, 247)，深色暖炭灰 rgb(34, 32, 30) — 与 var.css --frost-rgb 同源
  const tintRgb: [number, number, number] = isDark
    ? [34 / 255, 32 / 255, 30 / 255]
    : [252 / 255, 250 / 255, 247 / 255];
  // 对齐 var.css --frost-border（10% 暖墨线）：浅色近乎隐形发丝线，深色克制柔光细边，避免暗底出现刺眼白框
  const borderRgb: [number, number, number] = isDark
    ? [244 / 255, 240 / 255, 234 / 255]
    : [31 / 255, 27 / 255, 23 / 255];
  const borderAlpha = isDark ? lerp(0.14, 0.09, t) : lerp(0.08, 0.05, t);
  const borderWidth = isDark ? 0.6 : 0.45;

  return {
    tintCover,
    cssAlpha,
    blurPx,
    frostMix,
    frostEdge,
    refraction,
    bendCurve,
    bendDepth,
    dispersion,
    saturation,
    mirror,
    rimLight,
    borderAlpha,
    borderWidth,
    tintRgb,
    borderRgb,
    tone: isDark ? "dark" : "light",
    uTone: resolveFrostTone(isDark, variant),
  };
}

export interface PersistedFrostState {
  opacity?: number;
  tier?: FrostTierPreference;
  tempo?: MotionTempo;
  pull?: boolean;
  cohesion?: boolean;
}

export function serializeFrostState(state: PersistedFrostState): string {
  return JSON.stringify(state);
}

export function parsePersistedFrostState(raw: string | null | undefined): PersistedFrostState {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: PersistedFrostState = {};
    if (typeof parsed.opacity === "number" && Number.isFinite(parsed.opacity)) {
      out.opacity = clampFrostOpacity(parsed.opacity);
    }
    if (typeof parsed.tier === "string") {
      out.tier = parseFrostTier(parsed.tier);
    }
    if (typeof parsed.tempo === "string") {
      out.tempo = parseMotionTempo(parsed.tempo);
    }
    if (typeof parsed.pull === "boolean") out.pull = parsed.pull;
    if (typeof parsed.cohesion === "boolean") out.cohesion = parsed.cohesion;
    return out;
  } catch {
    return {};
  }
}
