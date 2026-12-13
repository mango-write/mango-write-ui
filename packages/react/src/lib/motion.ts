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
import {
  attachCapLens,
  attachRailLens,
  attachSliderLens,
  attachSwitchLens,
  type CapCheckState,
  type CapLensHandle,
  type CapLensKind,
  type RailLensHandle,
  type SliderLensHandle,
  type SwitchLensHandle,
} from "@mango-write/ui-core/runtime/lens";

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
  const lensRef = useRef<RailLensHandle | null>(null);

  useEffect(() => {
    if (!node) return;
    const handle = attachRailIndicator(node, {
      mode: options.mode,
      activeSelector: options.activeSelector,
      isDisabled: () => disabledRef.current,
    });
    handleRef.current = handle;
    const lens =
      options.mode === "pill"
        ? attachRailLens(node, {
            activeSelector: options.activeSelector,
            disabled: disabledRef.current,
          })
        : null;
    lensRef.current = lens;
    return () => {
      handle.destroy();
      lens?.destroy();
      if (handleRef.current === handle) handleRef.current = null;
      if (lensRef.current === lens) lensRef.current = null;
    };
  }, [node, options.mode, options.activeSelector]);

  useEffect(() => {
    handleRef.current?.sync(false);
    lensRef.current?.setDisabled(Boolean(options.disabled));
    lensRef.current?.sync(false);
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
  options?: { disabled?: boolean; onToggle?: (next: boolean) => void },
): void {
  const handleRef = useRef<SwitchMotionHandle | null>(null);
  const lensRef = useRef<SwitchLensHandle | null>(null);
  const onToggleRef = useRef(options?.onToggle);
  onToggleRef.current = options?.onToggle;
  const initialCheckedRef = useRef(checked);
  const prevCheckedRef = useRef(checked);
  const disabled = Boolean(options?.disabled);

  useEffect(() => {
    if (!node) return;
    const thumb = node.querySelector<HTMLElement>(".mw-toggle-switch__thumb");
    if (!thumb) return;
    const handle = attachSwitchMotion(node, thumb);
    handle.setChecked(initialCheckedRef.current, true);
    prevCheckedRef.current = initialCheckedRef.current;
    handleRef.current = handle;

    const lens = attachSwitchLens(node, {
      initialChecked: initialCheckedRef.current,
      disabled,
      onToggle: (next) => onToggleRef.current?.(next),
    });
    lensRef.current = lens;

    return () => {
      handle.destroy();
      lens.destroy();
      if (handleRef.current === handle) handleRef.current = null;
      if (lensRef.current === lens) lensRef.current = null;
    };
  }, [node]);

  useEffect(() => {
    initialCheckedRef.current = checked;
    if (prevCheckedRef.current !== checked) {
      prevCheckedRef.current = checked;
      handleRef.current?.setChecked(checked, false);
    }
    lensRef.current?.setChecked(checked);
  }, [checked]);

  useEffect(() => {
    lensRef.current?.setDisabled(disabled);
  }, [disabled]);
}

export function useSliderMotion(
  node: HTMLElement | null,
  options?: {
    fraction: number;
    startFraction?: number;
    range?: boolean;
    orientation?: "horizontal" | "vertical";
    enabled: boolean;
    ticks?: readonly number[];
  },
): void {
  const lensRef = useRef<SliderLensHandle | null>(null);
  const initialFractionRef = useRef(options?.fraction ?? 0);
  const initialStartFractionRef = useRef(options?.startFraction ?? 0);
  const initialRangeRef = useRef(Boolean(options?.range));
  const initialOrientationRef = useRef<"horizontal" | "vertical">(options?.orientation ?? "horizontal");
  const initialEnabledRef = useRef(Boolean(options?.enabled));
  const initialTicksRef = useRef(options?.ticks ?? []);

  useEffect(() => {
    if (!node) return;
    const stopMotion = attachSliderMotion(node);
    const lens = attachSliderLens(node, {
      initialFraction: initialFractionRef.current,
      initialStartFraction: initialStartFractionRef.current,
      range: initialRangeRef.current,
      orientation: initialOrientationRef.current,
      enabled: initialEnabledRef.current,
      ticks: initialTicksRef.current,
    });
    lensRef.current = lens;
    return () => {
      stopMotion();
      lens.destroy();
      if (lensRef.current === lens) lensRef.current = null;
    };
  }, [node]);

  useEffect(() => {
    if (!options) return;
    initialFractionRef.current = options.fraction;
    initialStartFractionRef.current = options.startFraction ?? 0;
    initialRangeRef.current = Boolean(options.range);
    initialOrientationRef.current = options.orientation ?? "horizontal";
    initialEnabledRef.current = options.enabled;
    initialTicksRef.current = options.ticks ?? [];
    lensRef.current?.setMode({ range: options.range, orientation: options.orientation });
    lensRef.current?.setEnabled(options.enabled);
    lensRef.current?.setFraction(options.fraction, options.startFraction);
    lensRef.current?.setTicks(options.ticks ?? []);
  }, [
    options?.fraction,
    options?.startFraction,
    options?.range,
    options?.orientation,
    options?.enabled,
    options?.ticks,
  ]);
}

export function useCapLens(
  node: HTMLElement | null,
  kind: CapLensKind,
  state: CapCheckState,
  disabled = false,
): void {
  const handleRef = useRef<CapLensHandle | null>(null);
  const initialStateRef = useRef(state);
  const initialDisabledRef = useRef(disabled);

  useEffect(() => {
    if (!node) return;
    const handle = attachCapLens(node, {
      kind,
      initialState: initialStateRef.current,
      disabled: initialDisabledRef.current,
    });
    handleRef.current = handle;
    return () => {
      handle.destroy();
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [node, kind]);

  useEffect(() => {
    initialStateRef.current = state;
    handleRef.current?.setState(state);
  }, [state]);

  useEffect(() => {
    initialDisabledRef.current = disabled;
    handleRef.current?.setDisabled(disabled);
  }, [disabled]);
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
