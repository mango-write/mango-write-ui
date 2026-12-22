<script setup lang="ts">
/** @deprecated 请直接使用 `<Select filter filter-mode="inline" remote :loading @search ...>`；本组件保留为向后兼容薄壳。 */
import { computed, onBeforeUnmount, onDeactivated, ref, useAttrs, watch } from "vue";
import { useUiI18n } from "../lib/i18n.js";
import Select from "./Select.vue";
import type { AsyncSearchOption } from "./async-search-select";

defineOptions({
  name: "MwAsyncSearchSelect",
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<{
    modelValue: string | null;
    search: (query: string) => Promise<AsyncSearchOption[]>;
    inputId?: string;
    ariaLabel?: string;
    placeholder?: string;
    emptyMessage?: string;
    loadingMessage?: string;
    showClear?: boolean;
    disabled?: boolean;
    fluid?: boolean;
    debounceMs?: number;
    excludeValues?: string[];
    initialOption?: AsyncSearchOption | null;
  }>(),
  {
    inputId: undefined,
    ariaLabel: undefined,
    placeholder: undefined,
    emptyMessage: undefined,
    loadingMessage: undefined,
    showClear: true,
    disabled: false,
    fluid: false,
    debounceMs: 250,
    excludeValues: () => [],
    initialOption: undefined,
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: string | null): void;
  (e: "select", option: AsyncSearchOption | null): void;
}>();

const attrs = useAttrs();
const { t } = useUiI18n();
const emptyText = computed(() => props.emptyMessage ?? t("common.select.noMatch"));
const rawResults = ref<AsyncSearchOption[]>([]);
const MAX_SEEN_CACHE = 200;
const seen = ref(new Map<string, AsyncSearchOption>());
function rememberOption(opt: AsyncSearchOption) {
  const map = seen.value;
  map.delete(opt.value);
  map.set(opt.value, opt);
  if (map.size > MAX_SEEN_CACHE) {
    for (const key of map.keys()) {
      if (key !== props.modelValue && key !== props.initialOption?.value) {
        map.delete(key);
        if (map.size <= MAX_SEEN_CACHE) break;
      }
    }
  }
}
const loading = ref(false);
const panelOpen = ref(false);

const suggestions = computed(() =>
  rawResults.value.filter((o) => !props.excludeValues.includes(o.value)),
);

const fallbackOpt = computed<AsyncSearchOption | undefined>(() => {
  if (!props.modelValue) return undefined;
  if (props.initialOption?.value === props.modelValue) return props.initialOption;
  return seen.value.get(props.modelValue);
});

watch(
  () => props.initialOption,
  (opt) => {
    if (opt) rememberOption(opt);
  },
  { immediate: true },
);

let seq = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

function clearDebounce() {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

function cancelPendingSearch() {
  clearDebounce();
  seq++;
  loading.value = false;
}

onDeactivated(() => {
  cancelPendingSearch();
  panelOpen.value = false;
});

onBeforeUnmount(() => {
  cancelPendingSearch();
});

async function runSearch(query: string) {
  const current = ++seq;
  loading.value = true;
  try {
    const items = await props.search(query);
    if (current !== seq) return;
    for (const opt of items) rememberOption(opt);
    rawResults.value = [...items];
    panelOpen.value = true;
  } catch {
    if (current !== seq) return;
    rawResults.value = [];
    panelOpen.value = true;
  } finally {
    if (current === seq) loading.value = false;
  }
}

function onSearch(query: string) {
  cancelPendingSearch();
  if (query === "") {
    panelOpen.value = false;
    return;
  }
  if (props.debounceMs <= 0) {
    void runSearch(query);
  } else {
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void runSearch(query);
    }, props.debounceMs);
  }
}

function onOpenChange(next: boolean) {
  if (next) {
    if (!panelOpen.value && !loading.value) {
      void runSearch("");
    }
  } else {
    cancelPendingSearch();
    panelOpen.value = false;
  }
}

function onUpdate(val: unknown) {
  const next = val === null || val === undefined ? null : String(val);
  cancelPendingSearch();
  if (next === null) {
    rawResults.value = [];
    panelOpen.value = false;
    emit("update:modelValue", null);
    emit("select", null);
    void runSearch("");
    return;
  }
  panelOpen.value = false;
  emit("update:modelValue", next);
  emit("select", seen.value.get(next) ?? null);
}
</script>

<template>
  <Select
    v-bind="attrs"
    :open="panelOpen"
    :model-value="props.modelValue"
    :options="suggestions"
    option-label="label"
    option-value="value"
    :fallback-option="fallbackOpt"
    :input-id="props.inputId"
    :aria-label="props.ariaLabel"
    :placeholder="props.placeholder"
    :empty-message="emptyText"
    :empty-filter-message="emptyText"
    :loading-message="props.loadingMessage"
    :show-clear="props.showClear"
    :disabled="props.disabled"
    :fluid="props.fluid"
    :loading="loading"
    filter
    filter-mode="inline"
    remote
    :show-check="false"
    @update:open="onOpenChange"
    @search="onSearch"
    @update:model-value="onUpdate"
  >
    <template #option="{ option, selected }">
      <slot name="option" :option="option" :selected="selected">
        <span class="mw-ass-option-body">
          <img v-if="option.avatar" class="mw-ass-avatar" :src="option.avatar" alt="" />
          <span class="mw-ass-option-text">
            <span class="mw-ass-option-label">{{ option.label }}</span>
            <span v-if="option.description" class="mw-ass-option-desc">{{ option.description }}</span>
          </span>
        </span>
      </slot>
    </template>
  </Select>
</template>
