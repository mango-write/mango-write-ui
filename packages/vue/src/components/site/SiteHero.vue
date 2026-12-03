<script lang="ts">
export type { SiteHeroProps } from "./site-defs";
</script>

<script setup lang="ts">
import type { SiteHeroProps } from "./site-defs";

defineOptions({ name: "MwSiteHero" });

withDefaults(defineProps<SiteHeroProps>(), {
  title: undefined,
  accent: undefined,
  accentBreak: true,
  subtitle: undefined,
  eyebrow: undefined,
  glow: true,
  compact: false,
  headingId: undefined,
});
</script>

<template>
  <section class="mw-site-hero" :class="{ 'mw-site-hero--compact': compact }">
    <div v-if="glow" class="mw-site-hero__glow" aria-hidden="true" />
    <div class="mw-site-hero__copy">
      <div v-if="$slots.eyebrow || eyebrow" class="mw-site-hero__eyebrow">
        <slot name="eyebrow">{{ eyebrow }}</slot>
      </div>
      <h1 v-if="$slots.title || title || accent" :id="headingId" class="mw-site-hero__title">
        <slot name="title">
          <template v-if="title">{{ title }}</template>
          <br v-if="title && accent && accentBreak" />
          <span v-if="accent" class="mw-site-hero__accent">{{ accent }}</span>
        </slot>
      </h1>
      <p v-if="$slots.subtitle || subtitle" class="mw-site-hero__sub">
        <slot name="subtitle">{{ subtitle }}</slot>
      </p>
      <div v-if="$slots.actions" class="mw-site-hero__actions">
        <slot name="actions" />
      </div>
    </div>
    <div v-if="$slots.stage || $slots.default" class="mw-site-hero__stage">
      <slot name="stage"><slot /></slot>
    </div>
  </section>
</template>
