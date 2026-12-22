<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { useMpMessages } from "../lib/mp-locale.js";
import MpIcon, { type MpIconName } from "./MpIcon.vue";

defineOptions({
  name: "MwMpBackButton",
  inheritAttrs: true,
  options: { styleIsolation: "shared", virtualHost: true },
} as any);
const attrs = useAttrs();
const messages = useMpMessages();

export interface MpBackButtonProps {
  contained?: boolean;
  ariaLabel?: string;
  icon?: MpIconName;
}

const props = withDefaults(defineProps<MpBackButtonProps>(), {
  contained: false,
  ariaLabel: undefined,
  icon: "chevron-left",
});
const emit = defineEmits<{ click: [event: MouseEvent] }>();
const resolvedAriaLabel = computed(() => props.ariaLabel ?? messages.value.mp.back);
</script>

<template>
  <button
    type="button"
    :id="(attrs.id as string | undefined)"
    :data-testid="(attrs['data-testid'] as string | undefined) || 'mp-nav-back'"
    class="mw-mp-back-btn mw-frost"
    :class="{ 'mw-mp-back-btn--contained': contained }"
    hover-class="is-pressed"
    :aria-label="resolvedAriaLabel"
    @click="emit('click', $event)"
  >
    <MpIcon :name="icon" :size="22" />
  </button>
</template>
