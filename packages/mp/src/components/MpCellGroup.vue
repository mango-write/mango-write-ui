<script setup lang="ts">
import { computed, useAttrs, useSlots } from "vue";

defineOptions({
  name: "MwMpCellGroup",
  inheritAttrs: true,
  options: { styleIsolation: "shared", virtualHost: false },
} as any);
const attrs = useAttrs();
const slots = useSlots();

export interface MpCellGroupProps {
  title?: string;
  extra?: string;
  footer?: string;
  grouped?: boolean;
  flush?: boolean;
  role?: string;
  ariaLabel?: string;
  hasHeader?: boolean;
  hasFooter?: boolean;
}

const props = withDefaults(defineProps<MpCellGroupProps>(), {
  title: undefined,
  extra: undefined,
  footer: undefined,
  grouped: true,
  flush: false,
  role: undefined,
  ariaLabel: undefined,
  hasHeader: undefined,
  hasFooter: undefined,
});

const isGrouped = computed(() => (props.flush ? false : props.grouped));
const headerPresent = computed(
  () => Boolean(props.title || props.extra) || (props.hasHeader ?? Boolean(slots.header)),
);
const footerPresent = computed(() => Boolean(props.footer) || (props.hasFooter ?? Boolean(slots.footer)));
</script>

<template>
  <section
    :data-testid="attrs['data-testid']"
    class="mw-mp-cell-group"
    :class="isGrouped ? 'mw-mp-cell-group--grouped' : 'mw-mp-cell-group--flush'"
  >
    <div v-if="headerPresent" class="mw-mp-cell-group__header">
      <slot name="header">
        <span v-if="title">{{ title }}</span>
        <span v-if="extra" class="mw-tabular">{{ extra }}</span>
      </slot>
    </div>
    <div class="mw-mp-cell-group__content" :role="role" :aria-label="ariaLabel">
      <slot />
    </div>
    <div v-if="footerPresent" class="mw-mp-cell-group__footer">
      <slot name="footer">{{ footer }}</slot>
    </div>
  </section>
</template>
