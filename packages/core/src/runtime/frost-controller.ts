/**
 * MangoWrite UI · 全组件库霜材质与动效节拍浏览器控制器（仅桌面浏览器运行时子路径）
 *
 * 统一维护 <html data-frost-tier data-frost-preset data-motion-tempo style="--frost-opacity: ...">，
 * 自动探测 WebGL2 / GPU 硬件能力、prefers-reduced-transparency 与 html.mw-lowfx，
 * 供 @mango-write/ui-vue 与 @mango-write/ui-react 共享同一份全局材质状态。
 */
import {
  clampFrostOpacity,
  DEFAULT_FROST_OPACITY,
  DEFAULT_FROST_STORAGE_KEY,
  DEFAULT_FROST_TIER,
  detectLowEndDevice,
  FROST_PRESET_OPACITY,
  matchFrostPreset,
  parsePersistedFrostState,
  resolveFrostTier,
  serializeFrostState,
  type FrostCapabilities,
  type FrostConfigSnapshot,
  type FrostExperimentalFlags,
  type FrostPreset,
  type FrostTierPreference,
  type ResolvedFrostTier,
} from "../headless/frost-core.js";
import { type MotionTempo, parseMotionTempo } from "../headless/motion-core.js";

export type {
  FrostCapabilities,
  FrostConfigSnapshot,
  FrostExperimentalFlags,
  FrostPreset,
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
let cachedCaps: FrostCapabilities | null = null;
let webglBroken = false;
let initialized = false;
let teardownWatchers: (() => void) | null = null;

const listeners = new Set<Listener>();

function probeWebGL2AndGpu(): { hasWebGL2: boolean; rendererString?: string } {
  if (webglBroken || typeof document === "undefined") return { hasWebGL2: false };
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      failIfMajorPerformanceCaveat: true,
    });
    if (!gl) return { hasWebGL2: false };
    let rendererString: string | undefined;
    try {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        const raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        if (typeof raw === "string") rendererString = raw;
      }
    } catch {
      // 部分隐私浏览器屏蔽渲染器字符串，按可用处理
    }
    const lose = gl.getExtension("WEBGL_lose_context");
    lose?.loseContext();
    return { hasWebGL2: true, rendererString };
  } catch {
    return { hasWebGL2: false };
  }
}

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

  if (!cachedCaps) {
    const gpu = probeWebGL2AndGpu();
    const nav =
      typeof navigator !== "undefined"
        ? (navigator as Navigator & { deviceMemory?: number })
        : undefined;
    const coarsePointer =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    const isLowEndDevice = detectLowEndDevice({
      hardwareConcurrency: nav?.hardwareConcurrency,
      deviceMemory: nav?.deviceMemory,
      rendererString: gpu.rendererString,
      coarsePointer,
    });
    cachedCaps = {
      hasWebGL2: gpu.hasWebGL2,
      isLowEndDevice,
      supportsBackdropFilter,
      prefersReducedTransparency,
      lowFxClass,
      forcedColors,
    };
  }

  return {
    ...cachedCaps,
    hasWebGL2: cachedCaps.hasWebGL2 && !webglBroken,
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
      "(prefers-color-scheme: dark)",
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
  tierPreference = persisted.tier ?? options.defaultTier ?? DEFAULT_FROST_TIER;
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

/** 全组件库连续调节霜不透明度（0 ~ 1，类 iOS 26 统一调节）。 */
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

/** 切换全局性能/降级档位：auto / liquid / lightweight / solid。 */
export function setFrostTier(nextTier: FrostTierPreference): FrostConfigSnapshot {
  tierPreference = nextTier;
  if (nextTier === "liquid") webglBroken = false;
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

/** 运行时 WebGL2 上下文彻底丢失时调用，将整库无缝回退到轻量级 CSS 霜。 */
export function notifyFrostWebGLLost(): FrostConfigSnapshot {
  webglBroken = true;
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
  cachedCaps = null;
  webglBroken = false;
  initialized = false;
  opacity = DEFAULT_FROST_OPACITY;
  tierPreference = DEFAULT_FROST_TIER;
  tempo = "default";
  experimental = { pull: false, cohesion: false };
  storageKey = DEFAULT_FROST_STORAGE_KEY;
  pickRoot = () => (typeof document === "undefined" ? null : document.documentElement);
}
