import {
  onBeforeUnmount,
  shallowRef,
  watch,
  type Directive,
  type MaybeRefOrGetter,
  type ShallowRef,
  toValue,
} from "vue";
import {
  FROST_PRESET_OPACITY,
  type FrostConfigSnapshot,
  type FrostExperimentalFlags,
  type FrostPreset,
  type FrostTierPreference,
  type FrostVariant,
  type ResolvedFrostTier,
} from "@mango-write/ui-core/headless/frost-core";
import type { MotionTempo, PopupMotionKind } from "@mango-write/ui-core/headless/motion-core";
import {
  getFrostConfig,
  initFrost as initFrostCore,
  resetFrostController,
  setFrostExperimental,
  setFrostOpacity,
  setFrostPreset,
  setFrostTier,
  setMotionTempo,
  subscribeFrostConfig,
  type FrostInitOptions,
  type FrostSurfaceHandle,
  type FrostSurfaceOptions,
  type PopupMotionHandle,
} from "@mango-write/ui-core/runtime/frost";
import {
  attachPopupMotion,
  ensureMotionInputTracking,
} from "@mango-write/ui-core/runtime/motion";

export function initFrost(options?: FrostInitOptions): FrostConfigSnapshot {
  ensureMotionInputTracking();
  return initFrostCore(options);
}

export {
  FROST_PRESET_OPACITY,
  getFrostConfig,
  resetFrostController,
  setFrostExperimental,
  setFrostOpacity,
  setFrostPreset,
  setFrostTier,
  setMotionTempo,
  subscribeFrostConfig,
  type FrostConfigSnapshot,
  type FrostExperimentalFlags,
  type FrostInitOptions,
  type FrostPreset,
  type FrostSurfaceOptions,
  type FrostTierPreference,
  type FrostVariant,
  type MotionTempo,
  type PopupMotionKind,
  type ResolvedFrostTier,
};

const sharedConfig = shallowRef<FrostConfigSnapshot>(getFrostConfig());
let subscriberCount = 0;
let unsubShared: (() => void) | null = null;

function retainSharedConfig() {
  subscriberCount += 1;
  if (!unsubShared) {
    sharedConfig.value = getFrostConfig();
    unsubShared = subscribeFrostConfig((snap) => {
      sharedConfig.value = snap;
    });
  }
}

function releaseSharedConfig() {
  subscriberCount = Math.max(0, subscriberCount - 1);
  if (subscriberCount === 0 && unsubShared) {
    unsubShared();
    unsubShared = null;
  }
}

/** 订阅全组件库霜材质与动效节拍状态（Vue 响应式视图）。 */
export function useFrostConfig(): ShallowRef<FrostConfigSnapshot> {
  retainSharedConfig();
  onBeforeUnmount(releaseSharedConfig);
  return sharedConfig;
}

export type FrostTargetLike = HTMLElement | { $el?: unknown } | null | undefined;

export interface UseFrostSurfaceOptions {
  variant?: MaybeRefOrGetter<FrostVariant>;
  disabled?: MaybeRefOrGetter<boolean>;
  live?: MaybeRefOrGetter<boolean>;
  choices?: MaybeRefOrGetter<boolean>;
  /** 附加液态弹簧浮层入场动效（grow / morph / rise） */
  motion?: PopupMotionKind;
  /** 搭配 motion 使用的受控开关状态 */
  open?: MaybeRefOrGetter<boolean>;
  /** 搭配 motion 使用的弹出方向 */
  side?: MaybeRefOrGetter<"top" | "bottom" | "left" | "right">;
}

function unwrapPopperHost(el: HTMLElement): HTMLElement {
  // Reka / Radix 的 *Content 根节点是 Floating UI 定位包裹层，必须下钻到内层 .mw-frost 面板
  if (
    el.hasAttribute("data-reka-popper-content-wrapper") ||
    el.hasAttribute("data-radix-popper-content-wrapper")
  ) {
    const inner =
      el.querySelector<HTMLElement>(".mw-frost, .mw-frost--thick") ?? el.firstElementChild;
    if (inner instanceof HTMLElement) return inner;
  }
  return el;
}

function resolveElement(target: FrostTargetLike): HTMLElement | null {
  if (!target) return null;
  if (typeof HTMLElement !== "undefined" && target instanceof HTMLElement) {
    return unwrapPopperHost(target);
  }
  const el = (target as { $el?: unknown }).$el;
  if (typeof HTMLElement !== "undefined" && el instanceof HTMLElement) {
    return unwrapPopperHost(el);
  }
  return null;
}

/**
 * 显式注册单个浮层/面板的液态玻璃霜表面与物理动效：
 * - 仅在 resolvedTier === "liquid" 且 !disabled 时懒加载并挂接 WebGL2 渲染器；
 * - 降级到 lightweight / solid 或最大化实底（disabled=true）时即时清理画布，零残留；
 * - 物理弹簧动效（motion）独立于 WebGL，全性能档位均保持丝滑手感。
 */
export function useFrostSurface(
  target: MaybeRefOrGetter<FrostTargetLike>,
  options: UseFrostSurfaceOptions = {},
) {
  let surfaceHandle: FrostSurfaceHandle | null = null;
  let motionHandle: PopupMotionHandle | null = null;
  let boundEl: HTMLElement | null = null;
  let bindSeq = 0;

  const cleanupSurface = () => {
    bindSeq += 1;
    surfaceHandle?.destroy();
    surfaceHandle = null;
  };

  const cleanupMotion = () => {
    motionHandle?.destroy();
    motionHandle = null;
  };

  const syncSurface = (el: HTMLElement | null, cfg: FrostConfigSnapshot) => {
    const disabled = Boolean(toValue(options.disabled));
    const variant = toValue(options.variant) ?? "regular";
    const live = Boolean(toValue(options.live));
    const choices = options.choices === undefined ? true : Boolean(toValue(options.choices));

    if (!el || disabled || cfg.resolvedTier !== "liquid") {
      cleanupSurface();
      return;
    }

    if (surfaceHandle && boundEl === el) {
      surfaceHandle.update({ variant, disabled, live, choices });
      return;
    }

    cleanupSurface();
    const seq = ++bindSeq;
    void import("@mango-write/ui-core/runtime/frost").then(({ bindFrostSurface }) => {
      if (seq !== bindSeq || !el.isConnected) return;
      if (getFrostConfig().resolvedTier !== "liquid" || Boolean(toValue(options.disabled))) return;
      surfaceHandle = bindFrostSurface(el, { variant, disabled, live, choices });
    });
  };

  const cfgRef = useFrostConfig();

  watch(
    [
      () => resolveElement(toValue(target)),
      () => cfgRef.value,
      () => Boolean(toValue(options.disabled)),
      () => toValue(options.variant),
      () => Boolean(toValue(options.live)),
      () => options.choices === undefined ? true : Boolean(toValue(options.choices)),
    ],
    ([el, cfg]) => {
      if (el !== boundEl) {
        cleanupMotion();
        cleanupSurface();
        boundEl = el;
        if (el && options.motion) {
          motionHandle = attachPopupMotion(el, options.motion, {
            getTempo: () => cfgRef.value.tempo,
            getSide: () => toValue(options.side) ?? "bottom",
            onFrame: () => surfaceHandle?.refresh(),
          });
          if (Boolean(toValue(options.open))) {
            motionHandle.setOpen(true);
          }
        }
      }
      syncSurface(el, cfg);
    },
    { immediate: true, flush: "post" },
  );

  if (options.motion && options.open !== undefined) {
    watch(
      () => Boolean(toValue(options.open)),
      (open, prev) => {
        if (open === prev) return;
        motionHandle?.setOpen(open);
      },
      { flush: "post" },
    );
  }

  onBeforeUnmount(() => {
    cleanupMotion();
    cleanupSurface();
    boundEl = null;
  });

  return {
    refresh: () => surfaceHandle?.refresh(),
  };
}

export interface FrostSurfaceDirectiveValue {
  variant?: FrostVariant;
  disabled?: boolean;
  live?: boolean;
  choices?: boolean;
  motion?: PopupMotionKind;
  open?: boolean;
  side?: "top" | "bottom" | "left" | "right";
}

interface DirectiveState {
  host: HTMLElement;
  opts: FrostSurfaceDirectiveValue;
  surface: FrostSurfaceHandle | null;
  motion: PopupMotionHandle | null;
  unsub: () => void;
  bindSeq: number;
  lastOpen: boolean;
}

const directiveStates = new WeakMap<HTMLElement, DirectiveState>();

function syncDirectiveSurface(state: DirectiveState, cfg: FrostConfigSnapshot) {
  const host = state.host;
  const { variant = "regular", disabled = false, live = false, choices = true } = state.opts;
  if (disabled || cfg.resolvedTier !== "liquid") {
    state.bindSeq += 1;
    state.surface?.destroy();
    state.surface = null;
    return;
  }
  if (state.surface) {
    state.surface.update({ variant, disabled, live, choices });
    return;
  }
  const seq = ++state.bindSeq;
  void import("@mango-write/ui-core/runtime/frost").then(({ bindFrostSurface }) => {
    if (seq !== state.bindSeq || !host.isConnected) return;
    if (getFrostConfig().resolvedTier !== "liquid" || state.opts.disabled) return;
    state.surface = bindFrostSurface(host, { variant, disabled, live, choices });
  });
}

/**
 * Vue 指令：直接挂在 Reka UI / 原生浮层根元素上（与 v-scroll-fade / v-tooltip 同风格），
 * 规避跨 Portal 的模板 ref 所有权问题，自动管理 WebGL2 液态霜与物理弹簧生命周期。
 */
export const vFrostSurface: Directive<HTMLElement, FrostSurfaceDirectiveValue | undefined> = {
  mounted(el, binding) {
    const host = unwrapPopperHost(el);
    const opts = binding.value ?? {};
    const state: DirectiveState = {
      host,
      opts,
      surface: null,
      motion: null,
      unsub: () => {},
      bindSeq: 0,
      lastOpen: Boolean(opts.open),
    };
    if (opts.motion) {
      state.motion = attachPopupMotion(host, opts.motion, {
        getTempo: () => getFrostConfig().tempo,
        getSide: () => state.opts.side ?? "bottom",
        onFrame: () => state.surface?.refresh(),
      });
      if (opts.open) state.motion.setOpen(true);
    }
    state.unsub = subscribeFrostConfig((cfg) => syncDirectiveSurface(state, cfg));
    directiveStates.set(el, state);
    syncDirectiveSurface(state, getFrostConfig());
  },
  updated(el, binding) {
    const state = directiveStates.get(el);
    if (!state) return;
    const prevMotion = state.opts.motion;
    const next = binding.value ?? {};
    state.opts = next;
    if (next.motion && next.motion !== prevMotion) {
      state.motion?.destroy();
      state.motion = attachPopupMotion(state.host, next.motion, {
        getTempo: () => getFrostConfig().tempo,
        getSide: () => state.opts.side ?? "bottom",
        onFrame: () => state.surface?.refresh(),
      });
    } else if (!next.motion && state.motion) {
      state.motion.destroy();
      state.motion = null;
    }
    const nextOpen = Boolean(next.open);
    if (state.motion && nextOpen !== state.lastOpen) {
      state.lastOpen = nextOpen;
      state.motion.setOpen(nextOpen);
    }
    syncDirectiveSurface(state, getFrostConfig());
  },
  beforeUnmount(el) {
    const state = directiveStates.get(el);
    if (!state) return;
    state.bindSeq += 1;
    state.unsub();
    state.motion?.destroy();
    state.surface?.destroy();
    directiveStates.delete(el);
  },
};
