import type { Directive } from "vue";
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

export interface RailIndicatorDirectiveValue {
  mode: "pill" | "underline";
  activeSelector: string;
  disabled?: boolean;
}

const railHandles = new WeakMap<
  HTMLElement,
  { handle: RailIndicatorHandle; disabled: boolean }
>();

export const vRailIndicator: Directive<HTMLElement, RailIndicatorDirectiveValue> = {
  mounted(el, binding) {
    const opts = binding.value;
    const state = {
      disabled: Boolean(opts.disabled),
      handle: null as unknown as RailIndicatorHandle,
    };
    state.handle = attachRailIndicator(el, {
      mode: opts.mode,
      activeSelector: opts.activeSelector,
      isDisabled: () => state.disabled,
    });
    railHandles.set(el, state);
  },
  updated(el, binding) {
    const state = railHandles.get(el);
    if (!state) return;
    state.disabled = Boolean(binding.value.disabled);
    state.handle.sync(false);
  },
  beforeUnmount(el) {
    const state = railHandles.get(el);
    state?.handle.destroy();
    railHandles.delete(el);
  },
};

const accordionHandles = new WeakMap<HTMLElement, AccordionMotionHandle>();

export const vAccordionMotion: Directive<HTMLElement, boolean> = {
  mounted(el, binding) {
    const handle = attachAccordionMotion(el);
    handle.setOpen(Boolean(binding.value), true);
    accordionHandles.set(el, handle);
  },
  updated(el, binding) {
    if (binding.value === binding.oldValue) return;
    accordionHandles.get(el)?.setOpen(Boolean(binding.value), false);
  },
  beforeUnmount(el) {
    accordionHandles.get(el)?.destroy();
    accordionHandles.delete(el);
  },
};

export type SwitchMotionDirectiveValue =
  | boolean
  | {
      checked: boolean;
      disabled?: boolean;
      onToggle?: (next: boolean) => void;
    };

const switchHandles = new WeakMap<HTMLElement, SwitchMotionHandle>();

export const vSwitchMotion: Directive<HTMLElement, SwitchMotionDirectiveValue> = {
  mounted(el, binding) {
    const isThumb = el.classList.contains("mw-toggle-switch__thumb");
    const thumb = isThumb ? el : el.querySelector<HTMLElement>(".mw-toggle-switch__thumb");
    const root = isThumb ? (el.closest<HTMLElement>(".mw-toggle-switch") ?? el.parentElement) : el;
    if (!root || !thumb) return;
    const raw = binding.value;
    const checked = typeof raw === "boolean" ? raw : Boolean(raw?.checked);
    const motion = attachSwitchMotion(root, thumb);
    motion.setChecked(checked, true);
    switchHandles.set(el, motion);
  },
  updated(el, binding) {
    const motion = switchHandles.get(el);
    if (!motion) return;
    const raw = binding.value;
    const checked = typeof raw === "boolean" ? raw : Boolean(raw?.checked);
    motion.setChecked(checked, false);
  },
  beforeUnmount(el) {
    switchHandles.get(el)?.destroy();
    switchHandles.delete(el);
  },
};

export interface SliderMotionDirectiveValue {
  fraction: number;
  startFraction?: number;
  range?: boolean;
  orientation?: "horizontal" | "vertical";
  enabled: boolean;
  ticks?: readonly number[];
}

const sliderHandles = new WeakMap<HTMLElement, () => void>();

export const vSliderMotion: Directive<HTMLElement, SliderMotionDirectiveValue | undefined> = {
  mounted(el) {
    sliderHandles.set(el, attachSliderMotion(el));
  },
  beforeUnmount(el) {
    sliderHandles.get(el)?.();
    sliderHandles.delete(el);
  },
};

const cleanupMap = new WeakMap<HTMLElement, () => void>();

const swipeMap = new WeakMap<
  HTMLElement,
  { stop: () => void; onDismiss: () => void; enabled: boolean }
>();

export const vToastSwipe: Directive<
  HTMLElement,
  { onDismiss: () => void; enabled?: boolean }
> = {
  mounted(el, binding) {
    const state = {
      onDismiss: binding.value.onDismiss,
      enabled: binding.value.enabled !== false,
      stop: () => {},
    };
    state.stop = attachToastSwipe(el, {
      onDismiss: () => state.onDismiss(),
      isEnabled: () => state.enabled,
    });
    swipeMap.set(el, state);
  },
  updated(el, binding) {
    const state = swipeMap.get(el);
    if (!state) return;
    state.onDismiss = binding.value.onDismiss;
    state.enabled = binding.value.enabled !== false;
  },
  beforeUnmount(el) {
    swipeMap.get(el)?.stop();
    swipeMap.delete(el);
  },
};

export const vButtonMotion: Directive<HTMLElement> = {
  mounted(el) {
    cleanupMap.set(el, attachButtonMotion(el));
  },
  beforeUnmount(el) {
    cleanupMap.get(el)?.();
    cleanupMap.delete(el);
  },
};
