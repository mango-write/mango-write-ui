<script setup lang="ts">
import { computed, useSlots } from "vue";
import { useMpMessages } from "../lib/mp-locale.js";
import MpButton from "./MpButton.vue";
import MpIcon from "./MpIcon.vue";

defineOptions({
  name: "MwMpEmpty",
  inheritAttrs: true,
  options: { styleIsolation: "shared", virtualHost: false },
} as any);
const slots = useSlots();
const messages = useMpMessages();

export type MpEmptyStatus = "empty" | "error";

export interface MpEmptyProps {
  status?: MpEmptyStatus;
  title?: string;
  hint?: string;
  retryLabel?: string;
  hasAction?: boolean;
}

const props = withDefaults(defineProps<MpEmptyProps>(), {
  status: "empty",
  title: undefined,
  hint: undefined,
  retryLabel: undefined,
  hasAction: undefined,
});
const emit = defineEmits<{ retry: [] }>();
const resolvedTitle = computed(() => props.title ?? messages.value.mp.emptyTitle);
const resolvedRetryLabel = computed(() => props.retryLabel ?? messages.value.async.retry);
const actionPresent = computed(() => props.status === "error" || (props.hasAction ?? Boolean(slots.action)));
</script>

<template>
  <div class="mw-mp-empty" :data-status="status" data-testid="mp-empty">
    <span class="mw-mp-empty__icon"><MpIcon :name="status === 'error' ? 'error' : 'journal'" :size="24" /></span>
    <div class="mw-mp-empty__title">{{ resolvedTitle }}</div>
    <div v-if="hint" class="mw-mp-empty__hint">{{ hint }}</div>
    <div v-if="actionPresent" class="mw-mp-empty__action">
      <slot name="action">
        <MpButton
          size="sm"
          variant="outlined"
          severity="secondary"
          :label="resolvedRetryLabel"
          data-testid="mp-empty-retry"
          @click="emit('retry')"
        />
      </slot>
    </div>
  </div>
</template>
