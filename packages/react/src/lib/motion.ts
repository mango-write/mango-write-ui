import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import {
  attachAccordionMotion,
  attachButtonMotion,
  attachRailIndicator,
  attachSliderMotion,
  attachSwitchMotion,
  attachToastSwipe,
  type AccordionMotionHandle,
  type RailIndicatorHandle,
  type SwitchMotionHandle,
} from "@mango-write/ui-core/runtime/motion";

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === "function") ref(value);
  else (ref as { current: T | null }).current = value;
}

export function useMergedElementRef<T extends HTMLElement>(
  ...refs: Array<Ref<T> | undefined>
): { node: T | null; setRef: (el: T | null) => void } {
  const [node, setNode] = useState<T | null>(null);
  const currentElRef = useRef<T | null>(null);
  const prevRefsRef = useRef<Array<Ref<T> | undefined>>(refs);

  useEffect(() => {
    const prev = prevRefsRef.current;
    const el = currentElRef.current;
    prevRefsRef.current = refs;
    if (!el) return;
    for (const r of prev) {
      if (r && !refs.includes(r)) assignRef(r, null);
    }
    for (const r of refs) {
      if (r && !prev.includes(r)) assignRef(r, el);
    }
  });

  const setRef = useCallback((el: T | null) => {
    currentElRef.current = el;
    setNode(el);
    for (const r of prevRefsRef.current) assignRef(r, el);
  }, []);

  return { node, setRef };
}

export function useRailIndicator(
  node: HTMLElement | null,
  options: { mode: "pill" | "underline"; activeSelector: string; disabled?: boolean; activeKey?: unknown },
): void {
  const disabledRef = useRef(Boolean(options.disabled));
  disabledRef.current = Boolean(options.disabled);
  const handleRef = useRef<RailIndicatorHandle | null>(null);

  useEffect(() => {
    if (!node) return;
    const handle = attachRailIndicator(node, {
      mode: options.mode,
      activeSelector: options.activeSelector,
      isDisabled: () => disabledRef.current,
    });
    handleRef.current = handle;
    return () => {
      handle.destroy();
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [node, options.mode, options.activeSelector]);

  useEffect(() => {
    handleRef.current?.sync(false);
  }, [options.disabled, options.activeKey]);
}

export function useAccordionMotion(node: HTMLElement | null, open: boolean): void {
  const handleRef = useRef<AccordionMotionHandle | null>(null);
  const initialOpenRef = useRef(open);
  const prevOpenRef = useRef(open);

  useEffect(() => {
    if (!node) return;
    const handle = attachAccordionMotion(node);
    handle.setOpen(initialOpenRef.current, true);
    prevOpenRef.current = initialOpenRef.current;
    handleRef.current = handle;
    return () => {
      handle.destroy();
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [node]);

  useEffect(() => {
    initialOpenRef.current = open;
    if (!handleRef.current || prevOpenRef.current === open) return;
    prevOpenRef.current = open;
    handleRef.current.setOpen(open, false);
  }, [open]);
}

export function useSwitchMotion(
  node: HTMLElement | null,
  checked: boolean,
  _options?: { disabled?: boolean; onToggle?: (next: boolean) => void },
): void {
  const handleRef = useRef<SwitchMotionHandle | null>(null);
  const initialCheckedRef = useRef(checked);
  const prevCheckedRef = useRef(checked);

  useEffect(() => {
    if (!node) return;
    const thumb = node.querySelector<HTMLElement>(".mw-toggle-switch__thumb");
    if (!thumb) return;
    const handle = attachSwitchMotion(node, thumb);
    handle.setChecked(initialCheckedRef.current, true);
    prevCheckedRef.current = initialCheckedRef.current;
    handleRef.current = handle;

    return () => {
      handle.destroy();
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [node]);

  useEffect(() => {
    initialCheckedRef.current = checked;
    if (prevCheckedRef.current !== checked) {
      prevCheckedRef.current = checked;
      handleRef.current?.setChecked(checked, false);
    }
  }, [checked]);
}

export function useSliderMotion(
  node: HTMLElement | null,
  _options?: {
    fraction: number;
    startFraction?: number;
    range?: boolean;
    orientation?: "horizontal" | "vertical";
    enabled: boolean;
    ticks?: readonly number[];
  },
): void {
  useEffect(() => {
    if (!node) return;
    return attachSliderMotion(node);
  }, [node]);
}

export function useToastSwipe(
  node: HTMLElement | null,
  onDismiss: () => void,
  enabled = true,
): void {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!node) return;
    return attachToastSwipe(node, {
      onDismiss: () => onDismissRef.current(),
      isEnabled: () => enabledRef.current,
    });
  }, [node]);
}

export function useButtonMotion(node: HTMLElement | null): void {
  useEffect(() => {
    if (!node) return;
    return attachButtonMotion(node);
  }, [node]);
}
