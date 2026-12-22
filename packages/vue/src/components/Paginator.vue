<script setup lang="ts">
import { computed, ref, useAttrs, watch, type StyleValue } from "vue";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-vue-next";
import Select from "./Select.vue";
import { useUiI18n } from "../lib/i18n.js";
import type {
  PaginatorEmits,
  PaginatorPageEvent,
  PaginatorProps,
} from "./data-table.js";

defineOptions({
  name: "MwPaginator",
  inheritAttrs: false,
});

export type {
  PaginatorEmits,
  PaginatorPageEvent,
  PaginatorProps,
} from "./data-table.js";

const props = withDefaults(defineProps<PaginatorProps>(), {
  first: 0,
  rows: 10,
  totalRecords: 0,
  rowsPerPageOptions: undefined,
  template: undefined,
  currentPageReportTemplate: undefined,
  alwaysShow: true,
  pageLinkSize: 5,
  disabled: false,
  ariaLabel: undefined,
});

const emit = defineEmits<PaginatorEmits>();
const attrs = useAttrs();
const { t } = useUiI18n();

const resolvedAriaLabel = computed(
  () => props.ariaLabel ?? t("common.paginator.pagination"),
);

const internalFirst = ref<number>(Math.max(0, props.first ?? 0));
const internalRows = ref<number>(
  props.rows && props.rows > 0 ? props.rows : 10,
);

watch(
  () => props.first,
  (val) => {
    if (val !== undefined && Number.isFinite(val)) {
      internalFirst.value = Math.max(0, val);
    }
  },
  { flush: "sync" },
);

watch(
  () => props.rows,
  (val) => {
    if (val !== undefined && Number.isFinite(val) && val > 0) {
      internalRows.value = val;
    }
  },
  { flush: "sync" },
);

const effectiveRows = computed(() => Math.max(1, internalRows.value || 10));
const effectiveTotal = computed(() => Math.max(0, props.totalRecords ?? 0));
const pageCount = computed(() =>
  Math.max(1, Math.ceil(effectiveTotal.value / effectiveRows.value)),
);
const effectiveFirst = computed(() => {
  if (effectiveTotal.value === 0) return 0;
  const maxFirst = (pageCount.value - 1) * effectiveRows.value;
  return Math.min(Math.max(0, internalFirst.value), maxFirst);
});
const currentPage = computed(() =>
  effectiveTotal.value === 0
    ? 0
    : Math.min(
        pageCount.value - 1,
        Math.max(0, Math.floor(effectiveFirst.value / effectiveRows.value)),
      ),
);

const shouldRender = computed(() => {
  if (props.alwaysShow) return true;
  return effectiveTotal.value > effectiveRows.value && pageCount.value > 1;
});

const templateTokens = computed<Set<string> | null>(() => {
  if (!props.template || !props.template.trim()) return null;
  return new Set(props.template.trim().split(/\s+/));
});

function hasToken(token: string, defaultVisible = true): boolean {
  if (!templateTokens.value) return defaultVisible;
  return templateTokens.value.has(token);
}

const showFirstBtn = computed(() => hasToken("FirstPageLink", true));
const showPrevBtn = computed(() => hasToken("PrevPageLink", true));
const showPageLinks = computed(() => hasToken("PageLinks", true));
const showNextBtn = computed(() => hasToken("NextPageLink", true));
const showLastBtn = computed(() => hasToken("LastPageLink", true));
const showRowsPerPage = computed(
  () =>
    Boolean(props.rowsPerPageOptions && props.rowsPerPageOptions.length > 0) &&
    hasToken("RowsPerPageDropdown", true),
);
const showCurrentPageReport = computed(
  () =>
    Boolean(props.currentPageReportTemplate) ||
    hasToken("CurrentPageReport", false),
);

const pageLinks = computed<number[]>(() => {
  const totalPages = pageCount.value;
  const linkSize = Math.max(1, props.pageLinkSize ?? 5);
  const visibleCount = Math.min(linkSize, totalPages);
  const half = Math.floor(visibleCount / 2);
  const start = Math.max(
    0,
    Math.min(currentPage.value - half, totalPages - visibleCount),
  );
  const links: number[] = [];
  for (let i = 0; i < visibleCount; i++) {
    links.push(start + i);
  }
  return links;
});

const isFirstDisabled = computed(
  () => Boolean(props.disabled) || currentPage.value <= 0,
);
const isLastDisabled = computed(
  () => Boolean(props.disabled) || currentPage.value >= pageCount.value - 1,
);

const currentPageReportText = computed(() => {
  const tpl =
    props.currentPageReportTemplate ?? "({currentPage} of {totalPages})";
  const firstOneBased =
    effectiveTotal.value > 0 ? effectiveFirst.value + 1 : 0;
  const lastOneBased =
    effectiveTotal.value > 0
      ? Math.min(
          effectiveFirst.value + effectiveRows.value,
          effectiveTotal.value,
        )
      : 0;
  return tpl
    .replace(/\{first\}/g, String(firstOneBased))
    .replace(/\{last\}/g, String(lastOneBased))
    .replace(/\{rows\}/g, String(effectiveRows.value))
    .replace(/\{totalRecords\}/g, String(effectiveTotal.value))
    .replace(/\{currentPage\}/g, String(currentPage.value + 1))
    .replace(/\{totalPages\}/g, String(pageCount.value));
});

const rootClass = computed(() => ["mw-paginator", attrs.class]);
const rootStyle = computed<StyleValue>(() => attrs.style as StyleValue);
const rootAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

function emitPageChange(nextPage: number, nextRows: number) {
  const nextPageCount = Math.max(
    1,
    Math.ceil(effectiveTotal.value / nextRows),
  );
  const clampedPage = Math.min(Math.max(0, nextPage), nextPageCount - 1);
  const nextFirst = clampedPage * nextRows;
  internalFirst.value = nextFirst;
  internalRows.value = nextRows;
  const payload: PaginatorPageEvent = {
    page: clampedPage,
    first: nextFirst,
    rows: nextRows,
    pageCount: nextPageCount,
  };
  emit("update:first", nextFirst);
  emit("page", payload);
}

function goToPage(targetPage: number) {
  if (props.disabled) return;
  const clamped = Math.min(Math.max(0, targetPage), pageCount.value - 1);
  if (clamped === currentPage.value) return;
  emitPageChange(clamped, effectiveRows.value);
}

function onRowsValueChange(nextValue: unknown) {
  if (props.disabled) return;
  const raw = Number(nextValue);
  if (!Number.isFinite(raw) || raw <= 0) return;
  if (raw === effectiveRows.value) return;
  internalRows.value = raw;
  internalFirst.value = 0;
  const nextPageCount = Math.max(1, Math.ceil(effectiveTotal.value / raw));
  emit("update:rows", raw);
  emit("update:first", 0);
  emit("page", {
    page: 0,
    first: 0,
    rows: raw,
    pageCount: nextPageCount,
  });
}
</script>

<template>
  <nav
    v-if="shouldRender"
    v-bind="rootAttrs"
    :class="rootClass"
    :style="rootStyle"
    :aria-label="resolvedAriaLabel"
    :data-disabled="disabled ? '' : undefined"
  >
    <div
      v-if="$slots.start"
      class="mw-paginator__start"
    >
      <slot
        name="start"
        :first="effectiveFirst"
        :rows="effectiveRows"
        :page="currentPage"
        :page-count="pageCount"
        :total-records="effectiveTotal"
      />
    </div>

    <div class="mw-paginator__content">
      <button
        v-if="showFirstBtn"
        type="button"
        class="mw-paginator__btn mw-paginator__first"
        :disabled="isFirstDisabled"
        :data-disabled="isFirstDisabled ? '' : undefined"
        :aria-label="t('common.paginator.firstPage')"
        @click="goToPage(0)"
      >
        <ChevronsLeft class="mw-paginator__icon" aria-hidden="true" />
      </button>

      <button
        v-if="showPrevBtn"
        type="button"
        class="mw-paginator__btn mw-paginator__prev"
        :disabled="isFirstDisabled"
        :data-disabled="isFirstDisabled ? '' : undefined"
        :aria-label="t('common.paginator.prevPage')"
        @click="goToPage(currentPage - 1)"
      >
        <ChevronLeft class="mw-paginator__icon" aria-hidden="true" />
      </button>

      <span
        v-if="showPageLinks"
        class="mw-paginator__pages"
      >
        <button
          v-for="pageIdx in pageLinks"
          :key="pageIdx"
          type="button"
          :class="[
            'mw-paginator__btn',
            'mw-paginator__page',
            {
              'mw-paginator__page--active': pageIdx === currentPage,
            },
          ]"
          :disabled="disabled"
          :data-disabled="disabled ? '' : undefined"
          :data-state="pageIdx === currentPage ? 'active' : 'inactive'"
          :aria-current="pageIdx === currentPage ? 'page' : undefined"
          :aria-label="t('common.paginator.page', { page: pageIdx + 1 })"
          @click="goToPage(pageIdx)"
        >
          {{ pageIdx + 1 }}
        </button>
      </span>

      <button
        v-if="showNextBtn"
        type="button"
        class="mw-paginator__btn mw-paginator__next"
        :disabled="isLastDisabled"
        :data-disabled="isLastDisabled ? '' : undefined"
        :aria-label="t('common.paginator.nextPage')"
        @click="goToPage(currentPage + 1)"
      >
        <ChevronRight class="mw-paginator__icon" aria-hidden="true" />
      </button>

      <button
        v-if="showLastBtn"
        type="button"
        class="mw-paginator__btn mw-paginator__last"
        :disabled="isLastDisabled"
        :data-disabled="isLastDisabled ? '' : undefined"
        :aria-label="t('common.paginator.lastPage')"
        @click="goToPage(pageCount - 1)"
      >
        <ChevronsRight class="mw-paginator__icon" aria-hidden="true" />
      </button>

      <Select
        v-if="showRowsPerPage"
        class="mw-paginator__rpp"
        :model-value="effectiveRows"
        :options="rowsPerPageOptions"
        :disabled="disabled"
        :aria-label="t('common.paginator.rowsPerPage')"
        @update:model-value="onRowsValueChange"
      />

      <span
        v-if="showCurrentPageReport"
        class="mw-paginator__current"
        aria-live="polite"
      >
        {{ currentPageReportText }}
      </span>
    </div>

    <div
      v-if="$slots.end"
      class="mw-paginator__end"
    >
      <slot
        name="end"
        :first="effectiveFirst"
        :rows="effectiveRows"
        :page="currentPage"
        :page-count="pageCount"
        :total-records="effectiveTotal"
      />
    </div>
  </nav>
</template>
