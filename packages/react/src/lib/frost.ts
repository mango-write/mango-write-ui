import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type Ref } from "react";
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

let cachedSnapshot = getFrostConfig();
const ssrSnapshot = cachedSnapshot;

function subscribeStore(onStoreChange: () => void): () => void {
  cachedSnapshot = getFrostConfig();
  return subscribeFrostConfig((next) => {
    cachedSnapshot = next;
    onStoreChange();
  });
}

function getClientSnapshot(): FrostConfigSnapshot {
  return cachedSnapshot;
}

function getServerSnapshot(): FrostConfigSnapshot {
  return ssrSnapshot;
}

/** 订阅全组件库霜材质与动效节拍状态（React useSyncExternalStore，SSR 安全）。 */
export function useFrostConfig(): FrostConfigSnapshot {
  return useSyncExternalStore(subscribeStore, getClientSnapshot, getServerSnapshot);
}

export interface UseFrostSurfaceOptions {
  variant?: FrostVariant;
  disabled?: boolean;
  live?: boolean;
  choices?: boolean;
  /** 附加液态弹簧浮层入场动效（grow / morph / rise） */
  motion?: PopupMotionKind;
  /** 搭配 motion 使用的受控开关状态 */
  open?: boolean;
  /** 搭配 motion 使用的弹出方向 */
  side?: "top" | "bottom" | "left" | "right";
}

function unwrapPopperHost(el: HTMLElement | null): HTMLElement | null {
  if (!el) return null;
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

/**
 * 显式注册单个浮层/面板的液态玻璃霜表面与物理动效（与 Vue `useFrostSurface` 1:1 对等）：
 * - 仅在 resolvedTier === "liquid" 且 !disabled 时懒加载并挂接 WebGL2 渲染器；
 * - 降级到 lightweight / solid 或最大化实底（disabled=true）时即时清理画布，零残留；
 * - 物理弹簧动效（motion）独立于 WebGL，全性能档位均保持丝滑手感。
 */
export function useFrostSurface(
  element: HTMLElement | null,
  options: UseFrostSurfaceOptions = {},
): void {
  const host = unwrapPopperHost(element);
  const cfg = useFrostConfig();
  const {
    variant = "regular",
    disabled = false,
    live = false,
    choices = true,
    motion,
    open = false,
    side = "bottom",
  } = options;

  const surfaceRef = useRef<FrostSurfaceHandle | null>(null);
  const motionRef = useRef<PopupMotionHandle | null>(null);
  const lastOpenRef = useRef<boolean>(false);
  const tempoRef = useRef<MotionTempo>(cfg.tempo);
  const sideRef = useRef(side);
  tempoRef.current = cfg.tempo;
  sideRef.current = side;

  useEffect(() => {
    if (!host || disabled || cfg.resolvedTier !== "liquid") {
      surfaceRef.current?.destroy();
      surfaceRef.current = null;
      return;
    }

    let cancelled = false;
    void import("@mango-write/ui-core/runtime/frost").then(({ bindFrostSurface }) => {
      if (cancelled || !host.isConnected) return;
      if (getFrostConfig().resolvedTier !== "liquid") return;
      surfaceRef.current?.destroy();
      surfaceRef.current = bindFrostSurface(host, { variant, disabled, live, choices });
    });

    return () => {
      cancelled = true;
      surfaceRef.current?.destroy();
      surfaceRef.current = null;
    };
  }, [host, disabled, cfg.resolvedTier, variant, live, choices]);

  useEffect(() => {
    if (!host || !motion) return;
    const handle = attachPopupMotion(host, motion, {
      getTempo: () => tempoRef.current,
      getSide: () => sideRef.current,
      onFrame: () => surfaceRef.current?.refresh(),
    });
    motionRef.current = handle;
    lastOpenRef.current = open;
    if (open) {
      handle.setOpen(true);
    }
    return () => {
      handle.destroy();
      if (motionRef.current === handle) motionRef.current = null;
      lastOpenRef.current = false;
    };
  }, [host, motion]);

  useEffect(() => {
    if (!motion || !motionRef.current) return;
    if (open === lastOpenRef.current) return;
    lastOpenRef.current = open;
    motionRef.current.setOpen(open);
  }, [motion, open]);
}

/** 便于 React 组件直接传给 `ref={...}` 并与既有 ref 合并的轻量辅助 Hook。 */
export function useFrostSurfaceRef<T extends HTMLElement = HTMLElement>(
  options: UseFrostSurfaceOptions = {},
  forward?: Ref<T>,
): (node: T | null) => void {
  const [el, setEl] = useState<T | null>(null);
  useFrostSurface(el, options);
  return useCallback(
    (node: T | null) => {
      setEl(node);
      if (typeof forward === "function") forward(node);
      else if (forward && "current" in forward) {
        (forward as { current: T | null }).current = node;
      }
    },
    [forward],
  );
}
