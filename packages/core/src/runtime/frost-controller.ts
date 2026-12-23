/**
 * MangoWrite UI · 全组件库霜材质与动效节拍浏览器控制器（仅桌面浏览器运行时子路径）
 *
 * 统一维护 <html data-frost-tier data-frost-preset data-motion-tempo style="--frost-opacity: ...">，
 * 探测 backdrop-filter、prefers-reduced-transparency、forced-colors 与 html.mw-lowfx，
 * 供 @mango-write/ui-vue 与 @mango-write/ui-react 共享同一份全局材质状态。
 */
import {
  clampFrostOpacity,
  DEFAULT_FROST_OPACITY,
  DEFAULT_FROST_STORAGE_KEY,
  DEFAULT_FROST_TIER,
  FROST_PRESET_OPACITY,
  matchFrostPreset,
  parseFrostTier,
  parsePersistedFrostState,
  resolveFrostTier,
  serializeFrostState,
  type FrostCapabilities,
  type FrostConfigSnapshot,
  type FrostExperimentalFlags,
  type FrostPreset,
  type FrostSurfaceOptions,
  type FrostTierPreference,
  type ResolvedFrostTier,
} from "../headless/frost-core.js";
import { type MotionTempo, parseMotionTempo } from "../headless/motion-core.js";

export type {
  FrostCapabilities,
  FrostConfigSnapshot,
  FrostExperimentalFlags,
  FrostPreset,
  FrostSurfaceOptions,
  FrostTierPreference,
  MotionTempo,
  ResolvedFrostTier,
};

export interface FrostInitOptions {
  storageKey?: string;
  defaultOpacity?: number;
  defaultTier?: FrostTierPreference;
  defaultTempo?: MotionTempo;
  /** 返回属性落点元素；缺省为 document.documentElement。 */
  rootEl?: () => HTMLElement | null;
}

type Listener = (snapshot: FrostConfigSnapshot) => void;

let storageKey = DEFAULT_FROST_STORAGE_KEY;
let pickRoot: () => HTMLElement | null = () =>
  typeof document === "undefined" ? null : document.documentElement;

let opacity = DEFAULT_FROST_OPACITY;
let tierPreference: FrostTierPreference = DEFAULT_FROST_TIER;
let tempo: MotionTempo = "default";
let experimental: FrostExperimentalFlags = { pull: false, cohesion: false };
let initialized = false;
let teardownWatchers: (() => void) | null = null;

const listeners = new Set<Listener>();

function readCapabilities(): FrostCapabilities {
  const root = pickRoot();
  const supportsBackdropFilter =
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    (CSS.supports("backdrop-filter", "blur(1px)") ||
      CSS.supports("-webkit-backdrop-filter", "blur(1px)"));
  const prefersReducedTransparency =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-transparency: reduce)").matches;
  const forcedColors =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(forced-colors: active)").matches;
  const lowFxClass =
    !!root?.classList.contains("mw-lowfx") || root?.dataset.fx === "low";

  return {
    supportsBackdropFilter,
    prefersReducedTransparency,
    lowFxClass,
    forcedColors,
  };
}

function buildSnapshot(): FrostConfigSnapshot {
  const caps = readCapabilities();
  const resolvedTier = resolveFrostTier(tierPreference, caps);
  return {
    opacity,
    preset: matchFrostPreset(opacity),
    tierPreference,
    resolvedTier,
    tempo,
    experimental: { ...experimental },
  };
}

function persistState() {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(
      storageKey,
      serializeFrostState({
        opacity,
        tier: tierPreference,
        tempo,
        pull: experimental.pull,
        cohesion: experimental.cohesion,
      }),
    );
  } catch {
    // 隐私模式 / 受限存储忽略
  }
}

function applyToDom(snapshot: FrostConfigSnapshot) {
  const root = pickRoot();
  if (!root) return;
  if (root.dataset.frostTier !== snapshot.resolvedTier) {
    root.dataset.frostTier = snapshot.resolvedTier;
  }
  if (snapshot.preset) {
    if (root.dataset.frostPreset !== snapshot.preset) {
      root.dataset.frostPreset = snapshot.preset;
    }
  } else if ("frostPreset" in root.dataset) {
    delete root.dataset.frostPreset;
  }
  if (snapshot.tempo === "quick") {
    if (root.dataset.motionTempo !== "quick") {
      root.dataset.motionTempo = "quick";
    }
  } else if ("motionTempo" in root.dataset) {
    delete root.dataset.motionTempo;
  }
  const nextOpacity = String(snapshot.opacity);
  if (root.style.getPropertyValue("--frost-opacity") !== nextOpacity) {
    root.style.setProperty("--frost-opacity", nextOpacity);
  }
}

function emitChange() {
  const snap = buildSnapshot();
  applyToDom(snap);
  listeners.forEach((fn) => fn(snap));
  return snap;
}

let observedRoot: HTMLElement | null = null;

function ensureWatchers() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const root = pickRoot();
  if (teardownWatchers && observedRoot === root) return;
  teardownWatchers?.();
  const ac = new AbortController();
  const onEnvChange = () => {
    emitChange();
  };
  if (typeof window.matchMedia === "function") {
    const queries = [
      "(prefers-reduced-transparency: reduce)",
      "(forced-colors: active)",
      "(prefers-reduced-motion: reduce)",
    ];
    for (const q of queries) {
      window.matchMedia(q).addEventListener?.("change", onEnvChange, { signal: ac.signal });
    }
  }
  let mo: MutationObserver | null = null;
  if (root && typeof MutationObserver !== "undefined") {
    mo = new MutationObserver(() => {
      emitChange();
    });
    mo.observe(root, { attributes: true, attributeFilter: ["class", "data-fx"] });
  }
  observedRoot = root;
  teardownWatchers = () => {
    ac.abort();
    mo?.disconnect();
    observedRoot = null;
    teardownWatchers = null;
  };
}

/** 初始化全组件库霜材质与动效节拍控制器（幂等，SSR 安全）。 */
export function initFrost(options: FrostInitOptions = {}): FrostConfigSnapshot {
  if (options.storageKey) storageKey = options.storageKey;
  if (options.rootEl) pickRoot = options.rootEl;

  let persisted: ReturnType<typeof parsePersistedFrostState> = {};
  try {
    if (typeof localStorage !== "undefined") {
      persisted = parsePersistedFrostState(localStorage.getItem(storageKey));
    }
  } catch {
    // 忽略存储读取异常
  }

  opacity = clampFrostOpacity(
    persisted.opacity ?? options.defaultOpacity ?? DEFAULT_FROST_OPACITY,
  );
  tierPreference = parseFrostTier(persisted.tier ?? options.defaultTier ?? DEFAULT_FROST_TIER);
  tempo = parseMotionTempo(persisted.tempo ?? options.defaultTempo ?? "default");
  experimental = {
    pull: persisted.pull ?? false,
    cohesion: persisted.cohesion ?? false,
  };
  initialized = true;
  ensureWatchers();
  return emitChange();
}

export function getFrostConfig(): FrostConfigSnapshot {
  const snap = buildSnapshot();
  if (!initialized && typeof document !== "undefined") {
    ensureWatchers();
    applyToDom(snap);
  }
  return snap;
}

/** 全组件库连续调节霜不透明度（0 ~ 1）。 */
export function setFrostOpacity(nextOpacity: number): FrostConfigSnapshot {
  opacity = clampFrostOpacity(nextOpacity);
  initialized = true;
  ensureWatchers();
  persistState();
  return emitChange();
}

/** 切换三档语义预设：clear / balanced / tinted。 */
export function setFrostPreset(preset: FrostPreset): FrostConfigSnapshot {
  return setFrostOpacity(FROST_PRESET_OPACITY[preset]);
}

/** 切换全局性能/降级档位：auto / lightweight / solid。 */
export function setFrostTier(nextTier: FrostTierPreference): FrostConfigSnapshot {
  tierPreference = parseFrostTier(nextTier);
  initialized = true;
  ensureWatchers();
  persistState();
  return emitChange();
}

/** 切换全组件库动效节拍：default / quick。 */
export function setMotionTempo(nextTempo: MotionTempo): FrostConfigSnapshot {
  tempo = parseMotionTempo(nextTempo);
  initialized = true;
  ensureWatchers();
  persistState();
  return emitChange();
}

/** 按需开关实验室级物理交互（PULL 凝胶拖拽 / COHESION 跨按钮粘连，默认关闭）。 */
export function setFrostExperimental(
  patch: Partial<FrostExperimentalFlags>,
): FrostConfigSnapshot {
  experimental = { ...experimental, ...patch };
  initialized = true;
  ensureWatchers();
  persistState();
  return emitChange();
}

export function subscribeFrostConfig(listener: Listener): () => void {
  ensureWatchers();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 测试或销毁时重置控制器状态。 */
export function resetFrostController() {
  teardownWatchers?.();
  listeners.clear();
  initialized = false;
  opacity = DEFAULT_FROST_OPACITY;
  tierPreference = DEFAULT_FROST_TIER;
  tempo = "default";
  experimental = { pull: false, cohesion: false };
  storageKey = DEFAULT_FROST_STORAGE_KEY;
  pickRoot = () => (typeof document === "undefined" ? null : document.documentElement);
}
