<script lang="ts">
export type { SiteFaqItem, SiteFaqProps } from "./site-defs";
</script>

<script setup lang="ts">
import type { SiteFaqProps } from "./site-defs";

defineOptions({ name: "MwSiteFaq" });

withDefaults(defineProps<SiteFaqProps>(), {
  title: undefined,
  subtitle: undefined,
  defaultOpenIndex: null,
  sectionId: "faq",
});
</script>

<template>
  <section :id="sectionId" class="mw-site-faq">
    <header v-if="$slots.header || title || subtitle" class="mw-site-faq__head">
      <slot name="header">
        <h2 v-if="title" class="mw-site-faq__title">{{ title }}</h2>
        <p v-if="subtitle" class="mw-site-faq__sub">{{ subtitle }}</p>
      </slot>
    </header>
    <div class="mw-site-faq__list">
      <details
        v-for="(item, idx) in items"
        :key="item.id ?? item.q"
        class="mw-site-faq__item"
        :open="defaultOpenIndex === idx ? true : undefined"
      >
        <summary class="mw-site-faq__summary">
          <span>{{ item.q }}</span>
          <span class="mw-site-faq__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
        </summary>
        <p class="mw-site-faq__answer">{{ item.a }}</p>
      </details>
    </div>
    <div v-if="$slots.footer" class="mw-site-faq__footer">
      <slot name="footer" />
    </div>
  </section>
</template>
