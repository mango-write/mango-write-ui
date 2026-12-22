<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { useMpMessages } from "../lib/mp-locale.js";
import MpIcon from "./MpIcon.vue";

defineOptions({
  name: "MwMpLoading",
  inheritAttrs: true,
  options: { styleIsolation: "shared", virtualHost: false },
} as any);
const attrs = useAttrs();
const messages = useMpMessages();

export interface MpLoadingProps {
  label?: string;
}

const props = withDefaults(defineProps<MpLoadingProps>(), { label: undefined });
const resolvedLabel = computed(() => props.label ?? messages.value.mp.loading);
</script>

<template>
  <div :data-testid="attrs['data-testid']" class="mw-mp-loading" role="status" aria-live="polite">
    <MpIcon name="loading" :size="24" spin />
    <span>{{ resolvedLabel }}</span>
  </div>
</template>
