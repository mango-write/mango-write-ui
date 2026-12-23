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
  type FrostSurfaceOptions,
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
  /** 附加物理弹簧浮层入场动效（grow / morph / rise / arrive） */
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
 * 为浮层/面板挂接合成层物理弹簧动效（grow / morph / rise / arrive）；
 * 霜材质本身由纯原生 CSS `.mw-frost` / `.mw-frost--thick` 承载，零主线程开销。
 */
export function useFrostSurface(
  target: MaybeRefOrGetter<FrostTargetLike>,
  options: UseFrostSurfaceOptions = {},
) {
  let motionHandle: PopupMotionHandle | null = null;
  let boundEl: HTMLElement | null = null;

  const cleanupMotion = () => {
    motionHandle?.destroy();
    motionHandle = null;
  };

  const cfgRef = useFrostConfig();

  watch(
    () => resolveElement(toValue(target)),
    (el) => {
      if (el === boundEl) return;
      cleanupMotion();
      boundEl = el;
      if (el && options.motion) {
        motionHandle = attachPopupMotion(el, options.motion, {
          getTempo: () => cfgRef.value.tempo,
          getSide: () => toValue(options.side) ?? "bottom",
        });
        if (Boolean(toValue(options.open))) {
          motionHandle.setOpen(true);
        }
      }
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
    boundEl = null;
  });

  return {
    refresh: () => {},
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
  motion: PopupMotionHandle | null;
  lastOpen: boolean;
}

const directiveStates = new WeakMap<HTMLElement, DirectiveState>();

/**
 * Vue 指令：挂在 Reka UI / 原生浮层根元素上，自动下钻 Popper 包裹层并驱动合成层弹簧入场。
 */
export const vFrostSurface: Directive<HTMLElement, FrostSurfaceDirectiveValue | undefined> = {
  mounted(el, binding) {
    const host = unwrapPopperHost(el);
    const opts = binding.value ?? {};
    const state: DirectiveState = {
      host,
      opts,
      motion: null,
      lastOpen: Boolean(opts.open),
    };
    if (opts.motion) {
      state.motion = attachPopupMotion(host, opts.motion, {
        getTempo: () => getFrostConfig().tempo,
        getSide: () => state.opts.side ?? "bottom",
      });
      if (opts.open) state.motion.setOpen(true);
    }
    directiveStates.set(el, state);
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
  },
  beforeUnmount(el) {
    const state = directiveStates.get(el);
    if (!state) return;
    state.motion?.destroy();
    directiveStates.delete(el);
  },
};
