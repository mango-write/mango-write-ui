import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Ref,
} from "vue";
import {
  acquireOverlaySlot,
  formatOverlayLayerZ,
  releaseOverlaySlot,
} from "@mango-write/ui-core/headless/overlay-slot";

const overlayStack: symbol[] = [];
const scrollLockStack: symbol[] = [];
let savedOverflow: string | undefined;

function focusableElements(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => element.getAttribute("aria-hidden") !== "true");
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
}

export function useMpOverlay(options: {
  open: () => boolean;
  close: () => void;
  panel: Ref<HTMLElement | null>;
  lockScroll?: () => boolean;
  closeOnEscape?: () => boolean;
  initialFocus?: (panel: HTMLElement) => HTMLElement | null | undefined;
  exitDurationMs?: number;
}) {
  const id = Symbol("mp-overlay");
  const slot = ref(0);
  const rendered = ref(options.open());
  const closing = ref(false);
  const returnFocus = ref<HTMLElement | null>(null);
  let exitTimer: ReturnType<typeof setTimeout> | undefined;
  let isActive = false;
  const layerZ = computed(() => formatOverlayLayerZ(slot.value));

  function clearExitTimer(): void {
    if (exitTimer !== undefined) {
      clearTimeout(exitTimer);
      exitTimer = undefined;
    }
  }

  function releaseSlot(): void {
    if (slot.value) {
      releaseOverlaySlot(slot.value);
      slot.value = 0;
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    if (overlayStack.at(-1) !== id) return;
    if (event.key === "Escape") {
      if (!(options.closeOnEscape?.() ?? true)) return;
      event.preventDefault();
      options.close();
      return;
    }
    if (event.key !== "Tab" || !options.panel.value) return;
    const focusable = focusableElements(options.panel.value);
    if (!focusable.length) {
      event.preventDefault();
      options.panel.value.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function cleanupInteraction(): void {
    isActive = false;
    const index = overlayStack.indexOf(id);
    if (index >= 0) overlayStack.splice(index, 1);
    const lockIndex = scrollLockStack.indexOf(id);
    if (lockIndex >= 0) scrollLockStack.splice(lockIndex, 1);
    if (typeof document !== "undefined") {
      document.removeEventListener("keydown", onKeydown, true);
      if (!scrollLockStack.length && savedOverflow !== undefined) {
        document.body.style.overflow = savedOverflow;
        savedOverflow = undefined;
      }
    }
    if (returnFocus.value?.isConnected) returnFocus.value.focus();
    returnFocus.value = null;
  }

  async function activate(): Promise<void> {
    if (isActive) return;
    isActive = true;
    clearExitTimer();
    closing.value = false;
    rendered.value = true;
    releaseSlot();
    slot.value = acquireOverlaySlot();
    if (!overlayStack.includes(id)) overlayStack.push(id);
    if (typeof document === "undefined") return;
    returnFocus.value = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if ((options.lockScroll?.() ?? true) && !scrollLockStack.includes(id)) {
      if (!scrollLockStack.length) {
        savedOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
      }
      scrollLockStack.push(id);
    }
    document.addEventListener("keydown", onKeydown, true);
    await nextTick();
    if (!options.open() || !isActive) return;
    const panel = options.panel.value;
    if (!panel) return;
    const customTarget = options.initialFocus?.(panel);
    const target = customTarget === undefined ? (focusableElements(panel)[0] ?? panel) : (customTarget ?? panel);
    target.focus();
  }

  function deactivate(): void {
    cleanupInteraction();
    const duration = prefersReducedMotion() ? 0 : (options.exitDurationMs ?? 180);
    if (duration <= 0) {
      clearExitTimer();
      closing.value = false;
      rendered.value = false;
      releaseSlot();
      return;
    }
    clearExitTimer();
    closing.value = true;
    exitTimer = setTimeout(() => {
      exitTimer = undefined;
      closing.value = false;
      rendered.value = false;
      releaseSlot();
    }, duration);
  }

  onMounted(() => {
    if (options.open()) {
      void activate();
    }
  });

  watch(options.open, (open) => {
    if (open) {
      void activate();
    } else {
      deactivate();
    }
  });

  onBeforeUnmount(() => {
    clearExitTimer();
    cleanupInteraction();
    releaseSlot();
  });
  return { layerZ, rendered, closing };
}
