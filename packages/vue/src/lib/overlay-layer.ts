import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch, type ComputedRef } from "vue";
import {
  acquireOverlaySlot,
  formatOverlayLayerZ,
  formatOverlayScrimZ,
  releaseOverlaySlot,
  resolveOverlayPanelZ,
} from "@mango-write/ui-core/headless/overlay-slot";

export { acquireOverlaySlot, releaseOverlaySlot };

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
        if (!slot.value) slot.value = acquireOverlaySlot();
      } else if (slot.value) {
        releaseOverlaySlot(slot.value);
        slot.value = 0;
      }
    },
    { immediate: true },
  );

  onDeactivated(() => {
    if (slot.value) {
      releaseOverlaySlot(slot.value);
      slot.value = 0;
    }
  });

  onActivated(() => {
    if (isOpen() && !slot.value) {
      slot.value = acquireOverlaySlot();
    }
  });

  onBeforeUnmount(() => {
    if (slot.value) releaseOverlaySlot(slot.value);
  });

  const layerSlot = computed(() => slot.value);
  const layerZ = computed(() => formatOverlayLayerZ(slot.value));
  const scrimZ = computed(() => formatOverlayScrimZ(slot.value));

  return { slot: layerSlot, layerZ, scrimZ };
}
