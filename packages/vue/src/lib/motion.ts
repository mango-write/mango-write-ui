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

export interface RailIndicatorDirectiveValue {
  mode: "pill" | "underline";
  activeSelector: string;
  disabled?: boolean;
}

const railHandles = new WeakMap<
  HTMLElement,
  { handle: RailIndicatorHandle; lens: RailLensHandle | null; disabled: boolean }
>();

export const vRailIndicator: Directive<HTMLElement, RailIndicatorDirectiveValue> = {
  mounted(el, binding) {
    const opts = binding.value;
    const state = {
      disabled: Boolean(opts.disabled),
      handle: null as unknown as RailIndicatorHandle,
      lens: null as RailLensHandle | null,
    };
    state.handle = attachRailIndicator(el, {
      mode: opts.mode,
      activeSelector: opts.activeSelector,
      isDisabled: () => state.disabled,
    });
    if (opts.mode === "pill") {
      state.lens = attachRailLens(el, {
        activeSelector: opts.activeSelector,
        disabled: state.disabled,
      });
    }
    railHandles.set(el, state);
  },
  updated(el, binding) {
    const state = railHandles.get(el);
    if (!state) return;
    state.disabled = Boolean(binding.value.disabled);
    state.handle.sync(false);
    state.lens?.setDisabled(state.disabled);
    state.lens?.sync(false);
  },
  beforeUnmount(el) {
    const state = railHandles.get(el);
    state?.handle.destroy();
    state?.lens?.destroy();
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

const switchHandles = new WeakMap<
  HTMLElement,
  { motion: SwitchMotionHandle; lens: SwitchLensHandle; onToggle?: (next: boolean) => void }
>();

export const vSwitchMotion: Directive<HTMLElement, SwitchMotionDirectiveValue> = {
  mounted(el, binding) {
    const isThumb = el.classList.contains("mw-toggle-switch__thumb");
    const thumb = isThumb ? el : el.querySelector<HTMLElement>(".mw-toggle-switch__thumb");
    const root = isThumb ? (el.closest<HTMLElement>(".mw-toggle-switch") ?? el.parentElement) : el;
    if (!root || !thumb) return;
    const raw = binding.value;
    const checked = typeof raw === "boolean" ? raw : Boolean(raw?.checked);
    const disabled = typeof raw === "boolean" ? false : Boolean(raw?.disabled);
    const state = {
      motion: attachSwitchMotion(root, thumb),
      lens: null as unknown as SwitchLensHandle,
      onToggle: typeof raw === "boolean" ? undefined : raw?.onToggle,
    };
    state.motion.setChecked(checked, true);
    state.lens = attachSwitchLens(root, {
      initialChecked: checked,
      disabled,
      onToggle: (next) => state.onToggle?.(next),
    });
    switchHandles.set(el, state);
  },
  updated(el, binding) {
    const state = switchHandles.get(el);
    if (!state) return;
    const raw = binding.value;
    const checked = typeof raw === "boolean" ? raw : Boolean(raw?.checked);
    const disabled = typeof raw === "boolean" ? false : Boolean(raw?.disabled);
    state.onToggle = typeof raw === "boolean" ? undefined : raw?.onToggle;
    state.motion.setChecked(checked, false);
    state.lens.setChecked(checked);
    state.lens.setDisabled(disabled);
  },
  beforeUnmount(el) {
    const state = switchHandles.get(el);
    state?.motion.destroy();
    state?.lens.destroy();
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

const sliderHandles = new WeakMap<
  HTMLElement,
  { stopMotion: () => void; lens: SliderLensHandle }
>();

export const vSliderMotion: Directive<HTMLElement, SliderMotionDirectiveValue | undefined> = {
  mounted(el, binding) {
    const opts = binding.value;
    const stopMotion = attachSliderMotion(el);
    const lens = attachSliderLens(el, {
      initialFraction: opts?.fraction ?? 0,
      initialStartFraction: opts?.startFraction ?? 0,
      range: opts?.range,
      orientation: opts?.orientation,
      enabled: Boolean(opts?.enabled),
      ticks: opts?.ticks,
    });
    sliderHandles.set(el, { stopMotion, lens });
  },
  updated(el, binding) {
    const state = sliderHandles.get(el);
    const opts = binding.value;
    if (!state || !opts) return;
    state.lens.setMode({ range: opts.range, orientation: opts.orientation });
    state.lens.setEnabled(Boolean(opts.enabled));
    state.lens.setFraction(opts.fraction, opts.startFraction);
    state.lens.setTicks(opts.ticks ?? []);
  },
  beforeUnmount(el) {
    const state = sliderHandles.get(el);
    state?.stopMotion();
    state?.lens.destroy();
    sliderHandles.delete(el);
  },
};

export interface CapLensDirectiveValue {
  kind: CapLensKind;
  state: CapCheckState;
  disabled?: boolean;
}

const capHandles = new WeakMap<HTMLElement, CapLensHandle>();

export const vCapLens: Directive<HTMLElement, CapLensDirectiveValue> = {
  mounted(el, binding) {
    const opts = binding.value;
    capHandles.set(
      el,
      attachCapLens(el, {
        kind: opts.kind,
        initialState: opts.state,
        disabled: opts.disabled,
      }),
    );
  },
  updated(el, binding) {
    const handle = capHandles.get(el);
    if (!handle) return;
    handle.setState(binding.value.state);
    handle.setDisabled(Boolean(binding.value.disabled));
  },
  beforeUnmount(el) {
    capHandles.get(el)?.destroy();
    capHandles.delete(el);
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
