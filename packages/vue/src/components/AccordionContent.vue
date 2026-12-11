<script setup lang="ts">
import { computed, inject, useAttrs, type StyleValue } from "vue";
import {
  ACCORDION_PANEL_INJECTION_KEY,
  type AccordionContentProps,
} from "./accordion-defs.js";
import { vAccordionMotion } from "../lib/motion.js";

defineOptions({
  name: "MwAccordionContent",
  inheritAttrs: false,
});

defineProps<AccordionContentProps>();

const attrs = useAttrs();
const panel = inject(ACCORDION_PANEL_INJECTION_KEY, null);

const isOpen = computed<boolean>(() => panel?.isOpen.value ?? false);

const rootClass = computed(() => [
  "mw-accordion__content",
  attrs.class,
]);
const rootStyle = computed<StyleValue>(() => attrs.style as StyleValue);
const rootAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});
</script>

<template>
  <div
    v-accordion-motion="isOpen"
    v-bind="rootAttrs"
    :id="panel?.contentId"
    :class="rootClass"
    :style="rootStyle"
    role="region"
    :aria-labelledby="panel?.headerId"
    :data-state="isOpen ? 'open' : 'closed'"
  >
    <div class="mw-accordion__content-inner">
      <slot />
    </div>
  </div>
</template>
