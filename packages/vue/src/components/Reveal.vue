<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  attachRevealMotion,
  type RevealMotionHandle,
} from "@mango-write/ui-core/runtime/motion";

defineOptions({
  name: "MwReveal",
});

export type RevealAxis = "width" | "height";

export interface RevealProps {
  /** 是否展开显示内容 */
  open: boolean;
  /** 展开推开轴向：width（图标↔文案，默认）/ height */
  axis?: RevealAxis;
  /** 外层标签（默认 span） */
  as?: string;
}

const props = withDefaults(defineProps<RevealProps>(), {
  axis: "width",
  as: "span",
});

const wrapRef = ref<HTMLElement | null>(null);
const innerRef = ref<HTMLElement | null>(null);
let handle: RevealMotionHandle | null = null;

function mountHandle() {
  handle?.destroy();
  handle = null;
  if (!wrapRef.value || !innerRef.value) return;
  handle = attachRevealMotion(wrapRef.value, innerRef.value, props.axis);
  handle.setOpen(props.open, true);
}

onMounted(mountHandle);

watch([wrapRef, () => props.axis], mountHandle, { flush: "post" });

watch(
  () => props.open,
  (next) => {
    handle?.setOpen(next, false);
  },
);

onBeforeUnmount(() => {
  handle?.destroy();
  handle = null;
});
</script>

<template>
  <component
    :is="as"
    ref="wrapRef"
    :class="['mw-reveal-box', axis === 'height' && 'mw-reveal-box--height']"
    :data-state="open ? 'open' : 'closed'"
    :aria-hidden="!open || undefined"
    :inert="!open || undefined"
  >
    <span ref="innerRef" class="mw-reveal-box__inner">
      <slot />
    </span>
  </component>
</template>
