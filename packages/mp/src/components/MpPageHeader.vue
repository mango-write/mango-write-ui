<script setup lang="ts">
import { computed, useAttrs, useSlots } from "vue";

defineOptions({
  name: "MwMpPageHeader",
  inheritAttrs: true,
  options: { styleIsolation: "shared", virtualHost: false },
} as any);
const attrs = useAttrs();
const slots = useSlots();

export interface MpPageHeaderProps {
  title: string;
  description?: string;
  capsuleSafe?: boolean;
  hasEyebrow?: boolean;
  hasTrailing?: boolean;
}

const props = withDefaults(defineProps<MpPageHeaderProps>(), {
  description: undefined,
  capsuleSafe: false,
  hasEyebrow: undefined,
  hasTrailing: undefined,
});

const eyebrowPresent = computed(() => props.hasEyebrow ?? Boolean(slots.eyebrow));
const trailingPresent = computed(() => props.hasTrailing ?? Boolean(slots.trailing));
</script>

<template>
  <header
    :data-testid="attrs['data-testid']"
    class="mw-mp-page-header"
    :class="{ 'mw-mp-page-header--capsule-safe': capsuleSafe }"
  >
    <div v-if="eyebrowPresent" class="mw-mp-page-header__eyebrow">
      <slot name="eyebrow" />
    </div>
    <div class="mw-mp-page-header__top">
      <h1 class="mw-mp-page-header__title">{{ title }}</h1>
      <div v-if="trailingPresent" class="mw-mp-page-header__trailing">
        <slot name="trailing" />
      </div>
    </div>
    <p v-if="description" class="mw-mp-page-header__description">{{ description }}</p>
    <slot />
  </header>
</template>
