/**
 * MangoWrite UI · 全组件库霜材质层（Frost Material）无头核心（零 DOM / 框架依赖）
 *
 * 职责：
 * 1. 定义全局不透明度连续输入（0..1）与三档语义预设（clear / balanced / tinted）；
 * 2. 定义两级自动降级决策（lightweight GPU 合成 CSS 霜 → solid 不透明兜底）；
 * 3. 提供与 base.css 严格一致的 CSS alpha 映射与状态持久化解析。
 */
import { clamp, type MotionTempo, parseMotionTempo } from "./motion-core.js";

export type FrostPreset = "clear" | "balanced" | "tinted";
export type FrostTierPreference = "auto" | "lightweight" | "solid";
export type ResolvedFrostTier = "lightweight" | "solid";
export type FrostVariant = "regular" | "thick";

export const DEFAULT_FROST_STORAGE_KEY = "mango-write:frost";
export const VALID_FROST_PRESETS: readonly FrostPreset[] = ["clear", "balanced", "tinted"];
export const VALID_FROST_TIERS: readonly FrostTierPreference[] = [
  "auto",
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
  supportsBackdropFilter: boolean;
  prefersReducedTransparency: boolean;
  lowFxClass: boolean;
  forcedColors?: boolean;
}

export interface FrostSurfaceOptions {
  variant?: FrostVariant;
  disabled?: boolean;
  live?: boolean;
  choices?: boolean;
}

export function clampFrostOpacity(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_FROST_OPACITY;
  return Math.round(clamp(raw, 0, 1) * 100) / 100;
}

export function parseFrostPreset(raw: string | null | undefined): FrostPreset | null {
  return VALID_FROST_PRESETS.includes(raw as FrostPreset) ? (raw as FrostPreset) : null;
}

export function parseFrostTier(raw: string | null | undefined): FrostTierPreference {
  // 历史 localStorage 中若残留 "liquid"，平滑归一化为默认 "auto"
  if (raw === "liquid") return DEFAULT_FROST_TIER;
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

/**
 * 与 base.css 公式同步的 CSS 霜底色 alpha：
 * regular: clamp(0.86, 0.86 + t * 0.10, 0.96)
 * thick:   clamp(0.90, 0.90 + t * 0.08, 0.98)
 */
export function resolveFrostCssAlpha(
  opacityInput: number,
  variant: FrostVariant = "regular",
): number {
  const t = clampFrostOpacity(opacityInput);
  return variant === "thick"
    ? clamp(0.9 + t * 0.08, 0.9, 0.98)
    : clamp(0.86 + t * 0.1, 0.86, 0.96);
}

/**
 * 两级自动降级解析：
 * - 无障碍 `prefers-reduced-transparency` / `forced-colors: active` / `html.mw-lowfx` / `[data-fx="low"]` / 不支持 `backdrop-filter` 一律落入 `solid`；
 * - 其余走原生 GPU 合成的轻量级 CSS 霜（`lightweight`）。
 */
export function resolveFrostTier(
  preference: FrostTierPreference,
  cap: FrostCapabilities,
): ResolvedFrostTier {
  if (cap.prefersReducedTransparency || cap.lowFxClass || cap.forcedColors) return "solid";
  if (preference === "solid") return "solid";
  if (!cap.supportsBackdropFilter) return "solid";
  return "lightweight";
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
