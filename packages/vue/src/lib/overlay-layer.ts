import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch, type ComputedRef } from "vue";
import {
  acquireOverlaySlot,
  formatOverlayLayerZ,
  formatOverlayScrimZ,
  releaseOverlaySlot,
  resolveOverlayPanelZ,
} from "@mango-write/ui-core/headless/overlay-slot";

export { acquireOverlaySlot, releaseOverlaySlot };

const activeSlots: number[] = [];

function pushActiveSlot(slot: number): void {
  if (slot > 0 && !activeSlots.includes(slot)) {
    activeSlots.push(slot);
  }
}

function removeActiveSlot(slot: number): void {
  const idx = activeSlots.indexOf(slot);
  if (idx !== -1) activeSlots.splice(idx, 1);
}

export function isTopOverlaySlot(slot: number): boolean {
  return slot > 0 && activeSlots.length > 0 && activeSlots[activeSlots.length - 1] === slot;
}

export function resolveAnchorOverlayZ(
  anchorEl: HTMLElement | null | undefined,
  slot: number,
  fallbackZ?: string,
): string | undefined {
  if (!anchorEl || typeof window === "undefined") {
    return resolveOverlayPanelZ(0, 1100, slot, fallbackZ);
  }
  let maxAnchorZ = 0;
  for (let el: HTMLElement | null = anchorEl; el && el !== document.body; el = el.parentElement) {
    const z = Number.parseInt(getComputedStyle(el).zIndex, 10);
    if (Number.isFinite(z) && z > maxAnchorZ) maxAnchorZ = z;
  }
  const cssBase = Number.parseInt(
    getComputedStyle(document.documentElement).getPropertyValue("--z-overlay").trim(),
    10,
  );
  return resolveOverlayPanelZ(maxAnchorZ, Number.isFinite(cssBase) ? cssBase : 1100, slot, fallbackZ);
}

interface OverlayLayer {
  /** 动态分配的数字槽位（0 表示关闭），供跨层比较与归属追踪使用。 */
  slot: ComputedRef<number>;
  /** 内容层 z-index；关闭后保留末值供退场动画使用，元素卸载即失效。 */
  layerZ: ComputedRef<string | undefined>;
  /** 遮罩层 z-index（比内容层低一级）；无遮罩的浮层不绑定。 */
  scrimZ: ComputedRef<string | undefined>;
}

export function useOverlayLayer(isOpen: () => boolean): OverlayLayer {
  const slot = ref(0);

  watch(
    isOpen,
    (open) => {
      if (open) {
        if (!slot.value) {
          slot.value = acquireOverlaySlot();
          pushActiveSlot(slot.value);
        }
      } else if (slot.value) {
        removeActiveSlot(slot.value);
        releaseOverlaySlot(slot.value);
        slot.value = 0;
      }
    },
    { immediate: true, flush: "sync" },
  );

  onDeactivated(() => {
    if (slot.value) {
      removeActiveSlot(slot.value);
      releaseOverlaySlot(slot.value);
      slot.value = 0;
    }
  });

  onActivated(() => {
    if (isOpen() && !slot.value) {
      slot.value = acquireOverlaySlot();
      pushActiveSlot(slot.value);
    }
  });

  onBeforeUnmount(() => {
    if (slot.value) {
      removeActiveSlot(slot.value);
      releaseOverlaySlot(slot.value);
    }
  });

  const layerSlot = computed(() => slot.value);
  const layerZ = computed(() => formatOverlayLayerZ(slot.value));
  const scrimZ = computed(() => formatOverlayScrimZ(slot.value));

  return { slot: layerSlot, layerZ, scrimZ };
}
