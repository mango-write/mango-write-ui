<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import { playSwapMotion } from "@mango-write/ui-core/runtime/motion";

defineOptions({
  name: "MwSwap",
});

export type SwapMode = "blur" | "fade" | "slide";

export interface SwapProps {
  /** 驱动内容切换显影的键值，变化时触发柔焦/滑入显影 */
  activeKey: string | number;
  /** 转场模式：blur（柔焦显影，默认）/ slide / fade */
  mode?: SwapMode;
  /** 外层标签（默认 span） */
  as?: string;
}

const props = withDefaults(defineProps<SwapProps>(), {
  mode: "blur",
  as: "span",
});

const hostRef = ref<HTMLElement | null>(null);
let cancelSwap: (() => void) | null = null;

watch(
  () => props.activeKey,
  async () => {
    cancelSwap?.();
    cancelSwap = null;
    await nextTick();
    if (hostRef.value) {
      cancelSwap = playSwapMotion(hostRef.value, props.mode);
    }
  },
);

onBeforeUnmount(() => {
  cancelSwap?.();
  cancelSwap = null;
});
</script>

<template>
  <component :is="as" ref="hostRef" class="mw-swap" :data-swap-key="String(activeKey)">
    <slot />
  </component>
</template>
