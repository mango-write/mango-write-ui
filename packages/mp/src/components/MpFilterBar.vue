<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { useMpMessages } from "../lib/mp-locale.js";
import MpFilterChip from "./MpFilterChip.vue";

defineOptions({
  name: "MwMpFilterBar",
  inheritAttrs: true,
  options: { styleIsolation: "shared", virtualHost: false },
} as any);
const attrs = useAttrs();
const messages = useMpMessages();

export interface MpFilterBarItem {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface MpFilterBarProps {
  modelValue: string;
  items: readonly MpFilterBarItem[];
  ariaLabel?: string;
}

const props = withDefaults(defineProps<MpFilterBarProps>(), { ariaLabel: undefined });
const emit = defineEmits<{ "update:modelValue": [id: string] }>();
const resolvedAriaLabel = computed(() => props.ariaLabel ?? messages.value.mp.filterAriaLabel);
</script>

<template>
  <div :data-testid="attrs['data-testid']" class="mw-mp-filter-bar" role="group" :aria-label="resolvedAriaLabel">
    <MpFilterChip
      v-for="item in items"
      :key="item.id"
      :label="item.label"
      :selected="modelValue === item.id"
      :disabled="item.disabled"
      :data-testid="`mp-filter-${item.id}`"
      @click="emit('update:modelValue', item.id)"
    />
  </div>
</template>
