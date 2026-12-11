<script setup lang="ts">
import { Check, ChevronDown, LoaderCircle, Plus, X } from "lucide-vue-next";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import {
  computed,
  getCurrentInstance,
  inject,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  provide,
  ref,
  shallowRef,
  useAttrs,
  useId,
  useSlots,
  watch,
  type ComputedRef,
  type CSSProperties,
  type InjectionKey,
} from "vue";
import { uiMessages } from "../locale/index.js";
import { resolveAnchorOverlayZ, useOverlayLayer } from "../lib/overlay-layer.js";
import { vFrostSurface } from "../lib/frost.js";
import { vScrollFade } from "../lib/scroll-fade";
import { measureMaxTextWidth } from "../lib/text-fit.js";
import { vTooltip as vMwTooltip } from "../lib/tooltip";
import type {
  SelectChangeEvent,
  SelectDisplay,
  SelectFilterEvent,
  SelectFilterMode,
  SelectOptionAccessor,
  SelectProps,
  SelectSize,
} from "./select-defs";

export type {
  SelectChangeEvent,
  SelectDisplay,
  SelectFilterEvent,
  SelectFilterMode,
  SelectOptionAccessor,
  SelectProps,
  SelectSize,
};

defineOptions({
  name: "MwSelect",
  inheritAttrs: false,
});

const props = withDefaults(defineProps<SelectProps>(), {
  modelValue: null,
  options: () => [],
  optionLabel: undefined,
  optionValue: undefined,
  optionDisabled: undefined,
  optionGroupLabel: undefined,
  optionGroupChildren: undefined,
  multiple: false,
  closeOnSelect: undefined,
  display: "chip",
  maxTagCount: "responsive",
  maxSelectedLabels: 3,
  selectedItemsLabel: "{0} items selected",
  placeholder: undefined,
  filter: false,
  filterMode: "panel",
  filterPlaceholder: undefined,
  optionFilter: undefined,
  remote: false,
  debounceMs: 0,
  allowCreate: false,
  fallbackOption: undefined,
  showClear: false,
  allowEmpty: true,
  showCheck: true,
  showCheckbox: false,
  showSelectAll: false,
  hideList: false,
  editable: false,
  loading: false,
  loadingMessage: undefined,
  disabled: false,
  readonly: false,
  invalid: false,
  required: false,
  fluid: false,
  size: undefined,
  inputId: undefined,
  id: undefined,
  ariaLabel: undefined,
  ariaLabelledby: undefined,
  ariaDescribedby: undefined,
  emptyMessage: undefined,
  emptyFilterMessage: undefined,
  scrollHeight: "16rem",
  popupMatchSelectWidth: true,
  panelClass: undefined,
  overlayStyle: undefined,
  appendTo: "body",
  open: undefined,
});

const emit = defineEmits<{
  "update:modelValue": [value: any];
  change: [event: SelectChangeEvent];
  filter: [event: SelectFilterEvent];
  search: [query: string];
  "update:open": [open: boolean];
  "before-show": [];
  show: [];
  hide: [];
  clear: [];
  "remove-tag": [value: any];
  create: [value: string];
  click: [event: MouseEvent];
}>();

const attrs = useAttrs();
const slots = useSlots();
const instance = getCurrentInstance();
const SELECT_PANEL_ANCESTORS_KEY: InjectionKey<ComputedRef<readonly string[]>> = Symbol.for(
  "mw.select.panelAncestors",
);

function translate(
  key: "noMatch" | "empty" | "clear" | "remove" | "searching",
  params?: Record<string, string>,
): string {
  const globalT = (instance?.appContext.config.globalProperties as Record<string, any> | undefined)?.$t;
  const fullKey = `common.select.${key}`;
  if (typeof globalT === "function") {
    const res = globalT(fullKey, params);
    if (typeof res === "string" && res !== fullKey) {
      return res;
    }
  }
  const tpl = uiMessages["zh-CN"].common.select[key];
  if (!params) return tpl;
  return tpl.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? "");
}

function isEmptyValue(val: unknown): boolean {
  return val === null || val === undefined;
}

function isSameValue(a: any, b: any): boolean {
  if (Object.is(a, b)) return true;
  if (a !== null && b !== null && typeof a === "object" && typeof b === "object") {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
}

function resolveOptionLabel(option: any): string {
  if (option === null || option === undefined) return "";
  if (typeof props.optionLabel === "function") {
    return String(props.optionLabel(option) ?? "");
  }
  if (typeof props.optionLabel === "string" && typeof option === "object") {
    return String((option as Record<string, unknown>)[props.optionLabel] ?? "");
  }
  if (typeof option === "object" && "label" in option) {
    return String((option as Record<string, unknown>).label ?? "");
  }
  return String(option);
}

function resolveOptionValue(option: any): any {
  if (option === null || option === undefined) return option;
  if (typeof props.optionValue === "function") {
    return props.optionValue(option);
  }
  if (typeof props.optionValue === "string" && typeof option === "object") {
    return (option as Record<string, unknown>)[props.optionValue];
  }
  return option;
}

function isOptionDisabled(option: any): boolean {
  if (option === null || option === undefined) return false;
  if (typeof props.optionDisabled === "function") {
    return Boolean(props.optionDisabled(option));
  }
  if (typeof props.optionDisabled === "string" && typeof option === "object") {
    return Boolean((option as Record<string, unknown>)[props.optionDisabled]);
  }
  return false;
}

function resolveGroupChildren(item: any): readonly any[] | null {
  if (!item || typeof item !== "object") return null;
  if (typeof props.optionGroupChildren === "function") {
    const ch = props.optionGroupChildren(item);
    return Array.isArray(ch) ? ch : null;
  }
  if (typeof props.optionGroupChildren === "string") {
    const ch = (item as Record<string, unknown>)[props.optionGroupChildren];
    return Array.isArray(ch) ? ch : null;
  }
  if (
    "options" in item &&
    Array.isArray((item as Record<string, unknown>).options) &&
    typeof (item as Record<string, unknown>).label === "string" &&
    !("value" in item) &&
    !(typeof props.optionValue === "string" && props.optionValue in item)
  ) {
    return (item as Record<string, unknown>).options as readonly any[];
  }
  return null;
}

function resolveGroupLabel(group: any): string {
  if (!group || typeof group !== "object") return "";
  if (typeof props.optionGroupLabel === "function") {
    return String(props.optionGroupLabel(group) ?? "");
  }
  if (typeof props.optionGroupLabel === "string") {
    return String((group as Record<string, unknown>)[props.optionGroupLabel] ?? "");
  }
  return String((group as Record<string, unknown>).label ?? "");
}

const isInlineFilterRequested = computed(() => props.filter && props.filterMode === "inline");
const rendersInlineInput = computed(
  () =>
    (!props.multiple && (props.editable || isInlineFilterRequested.value)) ||
    (props.multiple && isInlineFilterRequested.value && props.display === "chip" && !slots.value),
);
const isInlineFilter = computed(() => isInlineFilterRequested.value && rendersInlineInput.value);
const showPanelFilter = computed(
  () => props.filter && (props.filterMode === "panel" || !rendersInlineInput.value),
);
const shouldCloseOnSelect = computed(() =>
  props.closeOnSelect !== undefined ? props.closeOnSelect : !props.multiple,
);

const generatedId = useId();
const baseId = computed(() => props.inputId ?? props.id ?? `mw-select-${generatedId}`);
const selfPanelId = computed(() => `${baseId.value}-panel`);
const parentPanelIds = inject<ComputedRef<readonly string[]>>(
  SELECT_PANEL_ANCESTORS_KEY,
  computed(() => []),
);
provide(
  SELECT_PANEL_ANCESTORS_KEY,
  computed(() => [...parentPanelIds.value, selfPanelId.value]),
);
const triggerId = computed(() =>
  rendersInlineInput.value ? (props.id ?? `mw-select-${generatedId}`) : baseId.value,
);
const editableInputId = computed(() => props.inputId ?? `${triggerId.value}-input`);
const listboxId = computed(() => `${baseId.value}-listbox`);
const optionId = (index: number) => `${listboxId.value}-option-${index}`;

const internalOpen = ref(false);
const isOpen = computed(() => (props.open !== undefined ? props.open : internalOpen.value));
const layer = useOverlayLayer(() => isOpen.value);

const filterQuery = ref("");
const inlineTyping = ref(false);
const isComposing = ref(false);
const activeIndex = ref(-1);

const triggerRef = ref<HTMLElement | null>(null);
const tagsRef = ref<HTMLElement | null>(null);
const measureRef = ref<HTMLElement | null>(null);
const moreMeasureRef = ref<HTMLElement | null>(null);
const editableInputRef = ref<HTMLInputElement | null>(null);
const filterInputRef = ref<HTMLInputElement | null>(null);
const listboxRef = ref<HTMLElement | null>(null);

const MAX_SEEN_OPTIONS = 250;
const seenOptions = shallowRef<any[]>([]);

const flatOptions = computed<any[]>(() => {
  const out: any[] = [];
  for (const item of props.options ?? []) {
    const children = resolveGroupChildren(item);
    if (children) {
      for (const ch of children) out.push(ch);
    } else {
      out.push(item);
    }
  }
  return out;
});

watch(
  [flatOptions, () => props.fallbackOption],
  ([list, fb]) => {
    const incoming: any[] = [...list];
    if (Array.isArray(fb)) incoming.push(...fb);
    else if (fb !== undefined && fb !== null) incoming.push(fb);
    if (!incoming.length) return;
    const next = [...seenOptions.value];
    const primitiveIndex = new Map<unknown, number>();
    for (let i = 0; i < next.length; i++) {
      const val = resolveOptionValue(next[i]);
      if (val === null || typeof val !== "object") primitiveIndex.set(val, i);
    }
    for (const opt of incoming) {
      const val = resolveOptionValue(opt);
      if (val === null || typeof val !== "object") {
        const idx = primitiveIndex.get(val);
        if (idx !== undefined) next[idx] = opt;
        else {
          primitiveIndex.set(val, next.length);
          next.push(opt);
        }
      } else {
        const idx = next.findIndex((existing) => isSameValue(resolveOptionValue(existing), val));
        if (idx >= 0) next[idx] = opt;
        else next.push(opt);
      }
    }
    if (next.length > MAX_SEEN_OPTIONS) {
      const selected = Array.isArray(props.modelValue)
        ? props.modelValue
        : props.modelValue !== undefined && props.modelValue !== null
          ? [props.modelValue]
          : [];
      const pinned = next.filter((opt) =>
        selected.some((sv) => isSameValue(resolveOptionValue(opt), sv)),
      );
      const tail = next.slice(-MAX_SEEN_OPTIONS);
      const merged = [...tail];
      for (const opt of pinned) {
        const val = resolveOptionValue(opt);
        if (!merged.some((existing) => isSameValue(resolveOptionValue(existing), val))) {
          merged.push(opt);
        }
      }
      seenOptions.value = merged;
    } else {
      seenOptions.value = next;
    }
  },
  { immediate: true },
);

function findKnownOption(val: any): any | undefined {
  const fromCurrent = flatOptions.value.find((opt) => isSameValue(resolveOptionValue(opt), val));
  if (fromCurrent !== undefined) return fromCurrent;
  const fb = props.fallbackOption;
  if (Array.isArray(fb)) {
    const fromFb = fb.find((opt) => isSameValue(resolveOptionValue(opt), val));
    if (fromFb !== undefined) return fromFb;
  } else if (fb !== undefined && fb !== null && isSameValue(resolveOptionValue(fb), val)) {
    return fb;
  }
  return seenOptions.value.find((opt) => isSameValue(resolveOptionValue(opt), val));
}

const currentValues = computed<any[]>(() => {
  if (!props.multiple) return [];
  return Array.isArray(props.modelValue) ? props.modelValue : [];
});

function isValueSelected(val: any): boolean {
  if (props.multiple) {
    return currentValues.value.some((v) => isSameValue(v, val));
  }
  if (isEmptyValue(props.modelValue)) return false;
  return isSameValue(val, props.modelValue);
}

function isOptionSelected(option: any): boolean {
  return isValueSelected(resolveOptionValue(option));
}

const resolvedSize = computed(() => {
  if (props.size === "sm" || props.size === "small") return "sm";
  if (props.size === "lg" || props.size === "large") return "lg";
  if (props.size === "xs" || props.size === "md") return props.size;
  return undefined;
});

const selectedOption = computed(() => {
  if (props.multiple || isEmptyValue(props.modelValue)) return undefined;
  return findKnownOption(props.modelValue);
});

const selectedItems = computed(() =>
  currentValues.value.map((val) => {
    const matched = findKnownOption(val);
    return {
      value: val,
      option: matched ?? val,
      label: matched !== undefined ? resolveOptionLabel(matched) : String(val ?? ""),
    };
  }),
);

const selectedOptions = computed(() =>
  props.multiple
    ? selectedItems.value.map((item) => item.option)
    : selectedOption.value !== undefined
      ? [selectedOption.value]
      : [],
);

const hasValue = computed(() =>
  props.multiple ? currentValues.value.length > 0 : !isEmptyValue(props.modelValue),
);

const hasSelectedDisplay = computed(() => {
  if (!hasValue.value) return false;
  if (props.multiple) return true;
  if (selectedOption.value !== undefined) return true;
  return props.modelValue !== "";
});

const displayLabel = computed(() => {
  if (props.multiple) {
    if (!currentValues.value.length) return "";
    if (
      props.maxSelectedLabels !== undefined &&
      props.maxSelectedLabels >= 0 &&
      currentValues.value.length > props.maxSelectedLabels
    ) {
      const count = String(currentValues.value.length);
      return (props.selectedItemsLabel || "{0} items selected")
        .replace(/\{0\}/g, count)
        .replace(/\{count\}/g, count);
    }
    return selectedItems.value.map((item) => item.label).join(", ");
  }
  if (selectedOption.value !== undefined) {
    return resolveOptionLabel(selectedOption.value);
  }
  if (isEmptyValue(props.modelValue)) {
    return "";
  }
  return String(props.modelValue);
});

const singleInlineInputValue = computed(() =>
  inlineTyping.value ? filterQuery.value : displayLabel.value,
);

const hasClearableQuery = computed(
  () => props.remote && isInlineFilter.value && !hasValue.value && filterQuery.value.length > 0,
);

const showClearButton = computed(
  () =>
    props.showClear &&
    props.allowEmpty !== false &&
    (hasValue.value || hasClearableQuery.value) &&
    !props.disabled &&
    !props.readonly &&
    (!props.loading || props.remote),
);

// 触发器宽度按最宽候选项锁定，切换选择不引起整行 reflow。
const fitTextWidth = ref(0);
const selectFitStyle = computed(() => ({ "--mw-select-fit-text": `${fitTextWidth.value}px` }));

function measureFitTextWidth() {
  const texts = flatOptions.value
    .filter((opt) => !isOptionDisabled(opt))
    .map((opt) => resolveOptionLabel(opt));
  if (props.placeholder) texts.push(props.placeholder);
  fitTextWidth.value = measureMaxTextWidth(triggerRef.value, texts);
}

watch(
  () => [props.options, props.optionLabel, props.placeholder] as const,
  () => nextTick(measureFitTextWidth),
  { immediate: true },
);

// 多选 chip 动态折叠（maxTagCount === "responsive" 时按实际可用宽度折进 +N）
const PLUS_RESERVE = 42;
const INPUT_MIN = 24;
const responsiveVisibleCount = ref(currentValues.value.length);

const visibleChipCount = computed(() => {
  const total = selectedItems.value.length;
  if (typeof props.maxTagCount === "number") {
    return Math.min(total, Math.max(0, props.maxTagCount));
  }
  return Math.min(total, responsiveVisibleCount.value);
});

const visibleSelectedItems = computed(() =>
  selectedItems.value.slice(0, visibleChipCount.value),
);
const omittedSelectedItems = computed(() =>
  selectedItems.value.slice(visibleChipCount.value),
);
const overflowCount = computed(() => omittedSelectedItems.value.length);
const overflowTip = computed(() =>
  omittedSelectedItems.value.map((item) => item.label).join(", "),
);

function recalcChips() {
  const total = selectedItems.value.length;
  if (!props.multiple || props.display !== "chip" || props.maxTagCount !== "responsive" || total === 0) {
    responsiveVisibleCount.value = total;
    return;
  }
  const container = tagsRef.value;
  const measure = measureRef.value;
  if (!container || !measure) {
    responsiveVisibleCount.value = total;
    return;
  }
  const style = getComputedStyle(container);
  const gap = parseFloat(style.columnGap || style.gap || "0") || 0;
  const avail = container.getBoundingClientRect().width;
  if (avail <= 0) {
    responsiveVisibleCount.value = total;
    return;
  }
  const widths = Array.from(measure.children)
    .filter((el) => el !== moreMeasureRef.value)
    .map((el) => (el as HTMLElement).getBoundingClientRect().width);
  const measuredMore = moreMeasureRef.value?.getBoundingClientRect().width ?? 0;
  const plusReserve = measuredMore > 0 ? measuredMore : PLUS_RESERVE;
  const inputReserve = isInlineFilter.value ? gap + INPUT_MIN : 0;
  const totalWidth = widths.reduce((a, w) => a + w, 0) + gap * Math.max(total - 1, 0);
  if (totalWidth + inputReserve <= avail + 1) {
    responsiveVisibleCount.value = total;
    return;
  }
  let used = 0;
  let count = 0;
  for (let i = 0; i < total; i++) {
    const add = (count > 0 ? gap : 0) + (widths[i] ?? 0);
    if (used + add + gap + plusReserve + inputReserve <= avail) {
      used += add;
      count++;
    } else {
      break;
    }
  }
  responsiveVisibleCount.value =
    count === 0 && (total > 1 || isInlineFilter.value) ? 0 : Math.max(count, 1);
}

let chipRo: ResizeObserver | null = null;
let chipRoRaf = 0;
let lastChipAvailWidth = -1;
let unmounted = false;

function scheduleRecalcChips() {
  if (unmounted) return;
  const avail = tagsRef.value ? Math.round(tagsRef.value.getBoundingClientRect().width) : -1;
  if (avail === lastChipAvailWidth) return;
  lastChipAvailWidth = avail;
  if (typeof requestAnimationFrame !== "function") {
    recalcChips();
    return;
  }
  if (chipRoRaf) cancelAnimationFrame(chipRoRaf);
  chipRoRaf = requestAnimationFrame(() => {
    chipRoRaf = 0;
    if (!unmounted) recalcChips();
  });
}

function attachChipObserver() {
  if (!props.multiple || chipRo || typeof ResizeObserver === "undefined") return;
  chipRo = new ResizeObserver(scheduleRecalcChips);
  if (triggerRef.value) chipRo.observe(triggerRef.value);
  if (tagsRef.value) chipRo.observe(tagsRef.value);
}

function detachChipObserver() {
  if (chipRoRaf) cancelAnimationFrame(chipRoRaf);
  chipRoRaf = 0;
  chipRo?.disconnect();
  chipRo = null;
  lastChipAvailWidth = -1;
}

onMounted(() => {
  measureFitTextWidth();
  document.fonts?.ready.then(() => {
    if (unmounted) return;
    measureFitTextWidth();
    recalcChips();
  }).catch(() => {});
  attachChipObserver();
  nextTick(recalcChips);
});

watch(
  () => props.multiple,
  (isMultiple) => {
    if (isMultiple) attachChipObserver();
    else detachChipObserver();
  },
);

watch(tagsRef, (el, prev) => {
  if (!chipRo) return;
  if (prev) chipRo.unobserve(prev);
  if (el) chipRo.observe(el);
});

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
function clearSearchDebounce() {
  if (searchDebounceTimer !== null) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
}

onDeactivated(() => {
  closePanel(false);
  detachChipObserver();
  clearSearchDebounce();
});

onActivated(() => {
  attachChipObserver();
  nextTick(recalcChips);
});

onBeforeUnmount(() => {
  unmounted = true;
  detachChipObserver();
  clearSearchDebounce();
});

watch(selectedItems, () => nextTick(recalcChips), { flush: "post" });
watch(() => [props.display, props.maxTagCount], () => nextTick(recalcChips));

function matchesFilter(option: any, q: string): boolean {
  if (!q) return true;
  if (props.optionFilter) return props.optionFilter(option, q);
  return resolveOptionLabel(option).toLowerCase().includes(q);
}

type RenderEntry =
  | { kind: "group"; key: string; label: string; group: any }
  | { kind: "option"; key: string; option: any; flatIndex: number }
  | { kind: "create"; key: string; text: string; flatIndex: number };

const filteredEntries = computed<{ rows: RenderEntry[]; selectable: any[]; createText: string | null }>(() => {
  const raw = props.options ?? [];
  const q = props.filter && !props.remote ? filterQuery.value.trim().toLowerCase() : "";
  const rows: RenderEntry[] = [];
  const selectable: any[] = [];

  for (let gIdx = 0; gIdx < raw.length; gIdx++) {
    const item = raw[gIdx];
    const children = resolveGroupChildren(item);
    if (children) {
      const matchedChildren = q ? children.filter((ch) => matchesFilter(ch, q)) : children;
      if (!matchedChildren.length) continue;
      rows.push({
        kind: "group",
        key: `group-${gIdx}-${resolveGroupLabel(item)}`,
        label: resolveGroupLabel(item),
        group: item,
      });
      for (const ch of matchedChildren) {
        const flatIndex = selectable.length;
        selectable.push(ch);
        rows.push({ kind: "option", key: optionKey(ch, flatIndex), option: ch, flatIndex });
      }
    } else if (!q || matchesFilter(item, q)) {
      const flatIndex = selectable.length;
      selectable.push(item);
      rows.push({ kind: "option", key: optionKey(item, flatIndex), option: item, flatIndex });
    }
  }

  let createText: string | null = null;
  const trimmed = filterQuery.value.trim();
  if (props.allowCreate && trimmed) {
    const needle = trimmed.toLowerCase();
    const existsInOptions = flatOptions.value.some(
      (opt) =>
        resolveOptionLabel(opt).trim().toLowerCase() === needle ||
        String(resolveOptionValue(opt) ?? "").trim().toLowerCase() === needle,
    );
    const existsInSelected = props.multiple
      ? selectedItems.value.some(
          (item) =>
            item.label.trim().toLowerCase() === needle ||
            String(item.value ?? "").trim().toLowerCase() === needle,
        )
      : !isEmptyValue(props.modelValue) &&
        (displayLabel.value.trim().toLowerCase() === needle ||
          String(props.modelValue ?? "").trim().toLowerCase() === needle);
    if (!existsInOptions && !existsInSelected) {
      createText = trimmed;
      const flatIndex = selectable.length;
      rows.push({ kind: "create", key: `create-${trimmed}`, text: trimmed, flatIndex });
    }
  }

  return { rows, selectable, createText };
});

const filteredOptions = computed(() => filteredEntries.value.selectable);
const totalNavigableCount = computed(
  () => filteredOptions.value.length + (filteredEntries.value.createText ? 1 : 0),
);

const enabledFilteredOptions = computed(() =>
  filteredOptions.value.filter((opt) => !isOptionDisabled(opt)),
);

const allFilteredSelected = computed(() => {
  if (!props.multiple || enabledFilteredOptions.value.length === 0) return false;
  return enabledFilteredOptions.value.every((opt) => isOptionSelected(opt));
});

const emptyText = computed(() => {
  if (props.loading) return props.loadingMessage ?? translate("searching");
  if (filterQuery.value.trim()) {
    return props.emptyFilterMessage ?? props.emptyMessage ?? translate("noMatch");
  }
  return props.emptyMessage ?? translate("empty");
});

const portalTo = computed(() => {
  if (!props.appendTo || props.appendTo === "self") return "body";
  return props.appendTo;
});

const panelWidthStyle = computed<CSSProperties | undefined>(() => {
  if (typeof props.popupMatchSelectWidth === "number") {
    return { minWidth: `min(${props.popupMatchSelectWidth}px, calc(100vw - 16px))` };
  }
  if (props.popupMatchSelectWidth === false) {
    return { minWidth: "0" };
  }
  return undefined;
});

const panelZIndex = computed<string | undefined>(() => {
  if (!isOpen.value) return layer.layerZ.value;
  return resolveAnchorOverlayZ(triggerRef.value, layer.slot.value, layer.layerZ.value);
});

const panelMergedStyle = computed<Array<CSSProperties | string | undefined>>(() => [
  panelWidthStyle.value,
  panelZIndex.value ? { zIndex: panelZIndex.value } : undefined,
  props.overlayStyle as CSSProperties | string | undefined,
]);

const rootClass = computed(() => [
  "mw-select",
  "mw-control",
  resolvedSize.value ? [`mw-select--${resolvedSize.value}`, `mw-size-${resolvedSize.value}`] : undefined,
  {
    "mw-select--fluid": props.fluid,
    "mw-select--multiple": props.multiple,
    "mw-select--inline-filter": isInlineFilter.value,
    "mw-select--disabled": props.disabled,
    "mw-select--readonly": props.readonly,
    "mw-select--invalid": props.invalid,
    "mw-select--loading": props.loading,
    "mw-select--open": isOpen.value,
    "mw-select--editable": props.editable,
    "mw-select--clearable": props.showClear && props.allowEmpty !== false,
  },
  attrs.class,
]);

const triggerAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

function isNavigableIndexDisabled(idx: number): boolean {
  if (idx < 0 || idx >= totalNavigableCount.value) return true;
  if (idx === filteredOptions.value.length && filteredEntries.value.createText) return false;
  return isOptionDisabled(filteredOptions.value[idx]);
}

function findInitialActiveIndex(): number {
  if (props.hideList) return -1;
  const list = filteredOptions.value;
  if (!list.length) return filteredEntries.value.createText ? 0 : -1;
  const selectedIdx = list.findIndex((opt) => isOptionSelected(opt) && !isOptionDisabled(opt));
  if (selectedIdx >= 0) return selectedIdx;
  return list.findIndex((opt) => !isOptionDisabled(opt));
}

function findNextEnabledIndex(current: number, step: 1 | -1): number {
  const len = totalNavigableCount.value;
  if (!len) return -1;
  let idx = current;
  for (let count = 0; count < len; count++) {
    idx += step;
    if (idx < 0 || idx >= len) return current;
    if (!isNavigableIndexDisabled(idx)) return idx;
  }
  return current;
}

function findEdgeEnabledIndex(edge: "first" | "last"): number {
  const len = totalNavigableCount.value;
  if (!len) return -1;
  if (edge === "first") {
    for (let i = 0; i < len; i++) {
      if (!isNavigableIndexDisabled(i)) return i;
    }
    return -1;
  }
  for (let i = len - 1; i >= 0; i--) {
    if (!isNavigableIndexDisabled(i)) return i;
  }
  return -1;
}

function scrollActiveIntoView() {
  nextTick(() => {
    if (activeIndex.value < 0) return;
    const item = listboxRef.value?.querySelectorAll<HTMLElement>('[role="option"]')[activeIndex.value];
    item?.scrollIntoView?.({ block: "nearest" });
  });
}

const activeOptionIdentity = ref<{ kind: "option"; value: any } | { kind: "create" } | null>(null);

watch(activeIndex, (idx) => {
  if (props.hideList || idx < 0) {
    activeOptionIdentity.value = null;
  } else if (idx === filteredOptions.value.length && filteredEntries.value.createText) {
    activeOptionIdentity.value = { kind: "create" };
  } else if (idx < filteredOptions.value.length) {
    activeOptionIdentity.value = {
      kind: "option",
      value: resolveOptionValue(filteredOptions.value[idx]),
    };
  } else {
    activeOptionIdentity.value = null;
  }
  scrollActiveIntoView();
});

const suppressFocusOpen = ref(false);

watch(
  isOpen,
  (next, prev) => {
    if (next && !prev) {
      if (!isInlineFilter.value) {
        filterQuery.value = "";
      }
      activeIndex.value = findInitialActiveIndex();
      emit("show");
      scrollActiveIntoView();
    } else if (!next && prev) {
      filterQuery.value = "";
      inlineTyping.value = false;
      activeIndex.value = -1;
      clearSearchDebounce();
      emit("hide");
    }
  },
  { flush: "sync" },
);

watch(
  [filteredEntries, () => props.hideList],
  () => {
    if (!isOpen.value) return;
    if (props.hideList) {
      activeIndex.value = -1;
      return;
    }
    const id = activeOptionIdentity.value;
    if (id?.kind === "create" && filteredEntries.value.createText) {
      activeIndex.value = filteredOptions.value.length;
      return;
    }
    if (id?.kind === "option") {
      const preserved = filteredOptions.value.findIndex(
        (opt) => !isOptionDisabled(opt) && isSameValue(resolveOptionValue(opt), id.value),
      );
      if (preserved >= 0) {
        activeIndex.value = preserved;
        return;
      }
    }
    if (isNavigableIndexDisabled(activeIndex.value)) {
      activeIndex.value = findInitialActiveIndex();
    }
  },
);

function setOpenState(next: boolean) {
  if (props.open === undefined) {
    internalOpen.value = next;
  }
  emit("update:open", next);
}

function openPanel() {
  if (props.disabled || props.readonly || (props.loading && !props.remote)) return;
  if (isOpen.value) return;
  emit("before-show");
  setOpenState(true);
}

function closePanel(restoreFocus = false) {
  if (!isOpen.value) return;
  setOpenState(false);
  if (restoreFocus) {
    nextTick(() => {
      if (isOpen.value) return;
      if (rendersInlineInput.value) {
        const input = editableInputRef.value;
        if (input && document.activeElement !== input) {
          if (isInlineFilter.value) {
            suppressFocusOpen.value = true;
            input.focus();
            queueMicrotask(() => {
              suppressFocusOpen.value = false;
            });
          } else {
            input.focus();
          }
        }
      } else {
        triggerRef.value?.focus();
      }
    });
  }
}

function handleOpenChange(nextOpen: boolean) {
  if (nextOpen) {
    openPanel();
  } else {
    closePanel(false);
  }
}

function extractOriginalTarget(event: Event): Node | null {
  const custom = event as CustomEvent<{ originalEvent?: Event }>;
  const target = custom.detail?.originalEvent?.target ?? event.target;
  return target instanceof Node ? target : null;
}

function isTargetInOwnedChildSelectPanel(target: Node | null): boolean {
  if (!(target instanceof Element)) return false;
  const panelEl = target.closest<HTMLElement>("[data-mw-select-panel]");
  if (!panelEl) return false;
  const parents = panelEl.dataset.parentSelectPanels?.split(",") ?? [];
  return parents.includes(selfPanelId.value);
}

function onPointerDownOutside(event: Event) {
  const target = extractOriginalTarget(event);
  if (isTargetInOwnedChildSelectPanel(target)) {
    event.preventDefault();
  }
}

function onInteractOutside(event: Event) {
  const target = extractOriginalTarget(event);
  if (isTargetInOwnedChildSelectPanel(target)) {
    event.preventDefault();
  }
}

function onOpenAutoFocus(event: Event) {
  event.preventDefault();
  if (showPanelFilter.value) {
    nextTick(() => {
      filterInputRef.value?.focus();
    });
  }
}

function onCloseAutoFocus(event: Event) {
  event.preventDefault();
}

function onTriggerClick(event: MouseEvent) {
  if (props.disabled) return;
  emit("click", event);
  if (isInlineFilter.value) {
    editableInputRef.value?.focus();
  }
}

function commitValue(nextVal: any, originalEvent?: Event) {
  emit("update:modelValue", nextVal);
  emit("change", { value: nextVal, originalEvent });
}

function selectOption(option: any, originalEvent?: Event) {
  if (props.disabled || props.readonly || isOptionDisabled(option)) return;
  const nextVal = resolveOptionValue(option);
  if (props.multiple) {
    const exists = isValueSelected(nextVal);
    const next = exists
      ? currentValues.value.filter((v) => !isSameValue(v, nextVal))
      : [...currentValues.value, nextVal];
    commitValue(next, originalEvent);
    if (isInlineFilter.value) {
      filterQuery.value = "";
      nextTick(() => editableInputRef.value?.focus());
    }
    if (shouldCloseOnSelect.value) {
      closePanel(true);
    }
    return;
  }
  commitValue(nextVal, originalEvent);
  inlineTyping.value = false;
  filterQuery.value = "";
  if (shouldCloseOnSelect.value) {
    closePanel(true);
  }
}

function selectCreateOption(text: string, originalEvent?: Event) {
  if (props.disabled || props.readonly) return;
  const trimmed = text.trim();
  if (!trimmed) return;
  const needle = trimmed.toLowerCase();
  const alreadySelected = props.multiple
    ? selectedItems.value.some(
        (item) =>
          item.label.trim().toLowerCase() === needle ||
          String(item.value ?? "").trim().toLowerCase() === needle,
      )
    : isValueSelected(trimmed);
  if (!alreadySelected) {
    emit("create", trimmed);
  }
  if (props.multiple) {
    if (!alreadySelected) {
      commitValue([...currentValues.value, trimmed], originalEvent);
    }
    filterQuery.value = "";
    if (isInlineFilter.value) {
      nextTick(() => editableInputRef.value?.focus());
    }
    if (shouldCloseOnSelect.value) closePanel(true);
  } else {
    if (!alreadySelected) {
      commitValue(trimmed, originalEvent);
    }
    filterQuery.value = "";
    inlineTyping.value = false;
    if (shouldCloseOnSelect.value) closePanel(true);
  }
}

function removeValue(val: any, event?: Event) {
  event?.stopPropagation();
  if (props.disabled || props.readonly || !props.multiple) return;
  const next = currentValues.value.filter((v) => !isSameValue(v, val));
  emit("remove-tag", val);
  commitValue(next, event);
}

function toggleSelectAll(event: Event) {
  if (props.disabled || props.readonly || !props.multiple) return;
  const enabledVals = enabledFilteredOptions.value.map((opt) => resolveOptionValue(opt));
  if (allFilteredSelected.value) {
    const next = currentValues.value.filter(
      (v) => !enabledVals.some((ev) => isSameValue(ev, v)),
    );
    commitValue(next, event);
  } else {
    const next = [...currentValues.value];
    for (const ev of enabledVals) {
      if (!next.some((v) => isSameValue(v, ev))) next.push(ev);
    }
    commitValue(next, event);
  }
}

function onOptionClick(option: any, event: MouseEvent) {
  selectOption(option, event);
}

function onOptionMousemove(index: number, option: any) {
  if (!isOptionDisabled(option)) {
    activeIndex.value = index;
  }
}

function clearSelection(event?: Event) {
  event?.stopPropagation();
  if (props.disabled || props.readonly || props.allowEmpty === false) return;
  if (!hasValue.value && hasClearableQuery.value) {
    inlineTyping.value = false;
    emitQueryChange("", event);
    return;
  }
  emit("clear");
  if (props.multiple) {
    commitValue([], event);
  } else {
    commitValue(null, event);
  }
  filterQuery.value = "";
  inlineTyping.value = false;
  if (!props.multiple) {
    closePanel(true);
  }
}

function emitQueryChange(nextQuery: string, originalEvent?: Event) {
  filterQuery.value = nextQuery;
  emit("filter", { value: nextQuery, originalEvent });
  clearSearchDebounce();
  if (props.debounceMs > 0) {
    searchDebounceTimer = setTimeout(() => {
      searchDebounceTimer = null;
      emit("search", nextQuery);
    }, props.debounceMs);
  } else {
    emit("search", nextQuery);
  }
  activeIndex.value = findEdgeEnabledIndex("first");
}

function setQuery(nextQuery: string) {
  emitQueryChange(nextQuery);
}

function isImeEvent(event: Event): boolean {
  return (
    isComposing.value ||
    Boolean((event as InputEvent | KeyboardEvent).isComposing) ||
    (event as KeyboardEvent).keyCode === 229
  );
}

function onCompositionStart() {
  isComposing.value = true;
}

function onCompositionEnd(event: CompositionEvent, source: "editable" | "filter") {
  isComposing.value = false;
  if (source === "editable") {
    onEditableInput(event);
  } else {
    onFilterInput(event);
  }
}

function onEditableInput(event: Event) {
  if (props.disabled || props.readonly) return;
  const inputEl = event.target as HTMLInputElement;
  const nextVal = inputEl.value;
  if (isImeEvent(event)) {
    if (isInlineFilter.value) {
      inlineTyping.value = true;
      filterQuery.value = nextVal;
    }
    return;
  }
  if (isInlineFilter.value) {
    if (props.remote && !props.multiple && nextVal === "") {
      inlineTyping.value = false;
      inputEl.value = displayLabel.value;
      emitQueryChange("", event);
      return;
    }
    inlineTyping.value = true;
    if (!isOpen.value && !props.remote) openPanel();
    emitQueryChange(nextVal, event);
    return;
  }
  commitValue(nextVal, event);
}

function onInlineFocus() {
  if (props.disabled || props.readonly || !isInlineFilter.value) return;
  if (suppressFocusOpen.value) {
    suppressFocusOpen.value = false;
    return;
  }
  if (!isOpen.value) {
    openPanel();
  }
  if (!props.multiple) {
    nextTick(() => editableInputRef.value?.select());
  }
}

function onInlineBlur() {
  if (!isInlineFilter.value) return;
  if (!isOpen.value) {
    filterQuery.value = "";
    inlineTyping.value = false;
  }
}

function onInlineBackspace(event: KeyboardEvent) {
  if (isImeEvent(event)) return;
  if (!props.multiple || !isInlineFilter.value || props.disabled || props.readonly) return;
  if (filterQuery.value.length > 0 || currentValues.value.length === 0) return;
  const removed = currentValues.value[currentValues.value.length - 1];
  emit("remove-tag", removed);
  commitValue(currentValues.value.slice(0, -1));
}

function onFilterInput(event: Event) {
  const nextQuery = (event.target as HTMLInputElement).value;
  if (isImeEvent(event)) {
    filterQuery.value = nextQuery;
    return;
  }
  emitQueryChange(nextQuery, event);
}

function isExternalInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target === triggerRef.value ||
    target === editableInputRef.value ||
    target === filterInputRef.value
  ) {
    return false;
  }
  if (target.closest(".mw-select__header, .mw-select__footer")) return true;
  const interactive = target.closest(
    'button, a[href], input, textarea, select, [contenteditable="true"]',
  );
  return interactive !== null && interactive !== triggerRef.value;
}

function handleNavigationKeydown(event: KeyboardEvent, fromInput = false) {
  if (props.disabled || props.readonly || (props.loading && !props.remote)) return;
  if (isImeEvent(event)) return;

  if (event.key === "Escape") {
    if (isOpen.value) {
      event.preventDefault();
      event.stopPropagation();
      closePanel(true);
    } else if (props.remote && (props.loading || filterQuery.value.length > 0 || inlineTyping.value)) {
      event.preventDefault();
      event.stopPropagation();
      clearSearchDebounce();
      filterQuery.value = "";
      inlineTyping.value = false;
      emit("update:open", false);
    }
    return;
  }

  if (isOpen.value && props.hideList) return;

  if (event.key === "ArrowDown") {
    event.preventDefault();
    if (!isOpen.value) {
      openPanel();
      return;
    }
    if (activeIndex.value < 0) {
      activeIndex.value = findEdgeEnabledIndex("first");
    } else {
      activeIndex.value = findNextEnabledIndex(activeIndex.value, 1);
    }
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    if (!isOpen.value) {
      openPanel();
      return;
    }
    if (activeIndex.value < 0) {
      activeIndex.value = findEdgeEnabledIndex("last");
    } else {
      activeIndex.value = findNextEnabledIndex(activeIndex.value, -1);
    }
  } else if (event.key === "Home") {
    if (isOpen.value) {
      event.preventDefault();
      activeIndex.value = findEdgeEnabledIndex("first");
    }
  } else if (event.key === "End") {
    if (isOpen.value) {
      event.preventDefault();
      activeIndex.value = findEdgeEnabledIndex("last");
    }
  } else if (event.key === "Enter") {
    event.preventDefault();
    if (!isOpen.value) {
      openPanel();
      return;
    }
    if (
      filteredEntries.value.createText &&
      (activeIndex.value === filteredOptions.value.length || filteredOptions.value.length === 0)
    ) {
      selectCreateOption(filteredEntries.value.createText, event);
      return;
    }
    const option = filteredOptions.value[activeIndex.value];
    if (option !== undefined && !isOptionDisabled(option)) {
      selectOption(option, event);
    }
  } else if (event.key === " " && !fromInput) {
    event.preventDefault();
    if (!isOpen.value) {
      openPanel();
      return;
    }
    const option = filteredOptions.value[activeIndex.value];
    if (option !== undefined && !isOptionDisabled(option)) {
      selectOption(option, event);
    }
  }
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented) return;
  if (isExternalInteractiveTarget(event.target)) return;
  const isInputTarget = (event.target as HTMLElement | null)?.tagName === "INPUT";
  handleNavigationKeydown(event, isInputTarget);
}

function onFilterKeydown(event: KeyboardEvent) {
  handleNavigationKeydown(event, true);
}

function onPanelKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented) return;
  if (isExternalInteractiveTarget(event.target)) {
    if (event.key === "Escape" && !isImeEvent(event) && isOpen.value) {
      event.preventDefault();
      event.stopPropagation();
      closePanel(true);
    }
    return;
  }
  const isInputTarget = (event.target as HTMLElement | null)?.tagName === "INPUT";
  handleNavigationKeydown(event, isInputTarget);
}

function onEscapeKeyDown(event: KeyboardEvent) {
  event.stopPropagation();
  closePanel(true);
}

function optionKey(option: any, index: number): string {
  const val = resolveOptionValue(option);
  if (val !== null && typeof val === "object") {
    return `obj-${index}`;
  }
  return `${typeof val}:${String(val)}-${index}`;
}

function focus() {
  if (rendersInlineInput.value) editableInputRef.value?.focus();
  else triggerRef.value?.focus();
}

function blur() {
  if (rendersInlineInput.value) editableInputRef.value?.blur();
  else triggerRef.value?.blur();
}

defineExpose({
  open: openPanel,
  show: openPanel,
  hide: () => closePanel(false),
  close: () => closePanel(false),
  toggle: () => (isOpen.value ? closePanel(false) : openPanel()),
  focus,
  blur,
});
</script>

<template>
  <PopoverRoot :open="isOpen" @update:open="handleOpenChange">
    <PopoverTrigger as-child as="div">
      <div
        ref="triggerRef"
        v-bind="triggerAttrs"
        :id="triggerId"
        :class="rootClass"
        :style="[($attrs.style as any), selectFitStyle]"
        :role="rendersInlineInput ? undefined : 'combobox'"
        :aria-haspopup="rendersInlineInput ? undefined : 'listbox'"
        :aria-expanded="rendersInlineInput ? undefined : isOpen"
        :aria-controls="rendersInlineInput || hideList ? undefined : listboxId"
        :aria-activedescendant="!rendersInlineInput && !hideList && isOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined"
        :aria-label="rendersInlineInput ? undefined : ariaLabel"
        :aria-labelledby="rendersInlineInput ? undefined : ariaLabelledby"
        :aria-describedby="rendersInlineInput ? undefined : ariaDescribedby"
        :aria-invalid="!rendersInlineInput ? (invalid || undefined) : undefined"
        :aria-required="!rendersInlineInput ? (required || undefined) : undefined"
        :aria-disabled="!rendersInlineInput ? (disabled || undefined) : undefined"
        :aria-readonly="!rendersInlineInput ? (readonly || undefined) : undefined"
        :tabindex="rendersInlineInput || disabled ? -1 : 0"
        :data-state="isOpen ? 'open' : 'closed'"
        :data-has-value="hasValue ? '' : undefined"
        :data-disabled="disabled ? 'true' : undefined"
        :data-readonly="readonly ? 'true' : undefined"
        :data-invalid="invalid ? 'true' : undefined"
        :data-loading="loading ? 'true' : undefined"
        :data-placeholder="!hasSelectedDisplay ? '' : undefined"
        :data-size="resolvedSize"
        @click="onTriggerClick"
        @keydown="onTriggerKeydown"
      >
        <span v-if="$slots.prefix" class="mw-select__prefix" aria-hidden="true">
          <slot name="prefix" />
        </span>

        <!-- 模式 1：单选 editable 或单选 inline-filter -->
        <input
          v-if="!multiple && rendersInlineInput"
          :id="editableInputId"
          ref="editableInputRef"
          type="text"
          :class="isInlineFilter ? 'mw-select__inline-input' : 'mw-select__input'"
          :value="isInlineFilter ? singleInlineInputValue : displayLabel"
          :placeholder="placeholder"
          :disabled="disabled"
          :readonly="readonly"
          :required="required"
          role="combobox"
          aria-haspopup="listbox"
          :aria-expanded="isOpen"
          :aria-controls="hideList ? undefined : listboxId"
          :aria-activedescendant="!hideList && isOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined"
          :aria-label="ariaLabel"
          :aria-labelledby="ariaLabelledby"
          :aria-describedby="ariaDescribedby"
          :aria-invalid="invalid || undefined"
          :aria-required="required || undefined"
          autocomplete="off"
          spellcheck="false"
          @click.stop="isInlineFilter && !isOpen && openPanel()"
          @focus="onInlineFocus"
          @blur="onInlineBlur"
          @compositionstart="onCompositionStart"
          @compositionend="onCompositionEnd($event, 'editable')"
          @input="onEditableInput"
          @keydown.stop="onTriggerKeydown"
        />

        <!-- 模式 2：多选 chip（含可选 inline-filter） -->
        <div
          v-else-if="multiple && display === 'chip' && !$slots.value"
          ref="tagsRef"
          class="mw-select__tags"
        >
          <template v-for="(item, idx) in visibleSelectedItems" :key="`chip-${idx}-${String(item.value)}`">
            <slot
              name="chip"
              :option="item.option"
              :label="item.label"
              :index="idx"
              :remove="() => removeValue(item.value)"
            >
              <span class="mw-select__chip">
                <span class="mw-select__chip-label">{{ item.label }}</span>
                <button
                  v-if="!disabled && !readonly"
                  type="button"
                  class="mw-select__chip-remove"
                  :aria-label="translate('remove', { label: item.label })"
                  @mousedown.stop.prevent
                  @click.stop="removeValue(item.value, $event)"
                >
                  <X aria-hidden="true" />
                </button>
              </span>
            </slot>
          </template>

          <slot
            v-if="overflowCount > 0"
            name="max-tag"
            :omitted-options="omittedSelectedItems.map((i) => i.option)"
            :count="overflowCount"
          >
            <span
              class="mw-select__chip mw-select__chip--more"
              v-mw-tooltip="overflowTip"
            >+{{ overflowCount }}</span>
          </slot>

          <input
            v-if="isInlineFilter"
            :id="editableInputId"
            ref="editableInputRef"
            type="text"
            class="mw-select__inline-input"
            :value="filterQuery"
            :placeholder="hasValue ? '' : placeholder"
            :disabled="disabled"
            :readonly="readonly"
            :required="required && !hasValue"
            role="combobox"
            aria-autocomplete="list"
            aria-haspopup="listbox"
            :aria-expanded="isOpen"
            :aria-controls="hideList ? undefined : listboxId"
            :aria-activedescendant="!hideList && isOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined"
            :aria-label="ariaLabel"
            :aria-labelledby="ariaLabelledby"
            :aria-describedby="ariaDescribedby"
            :aria-invalid="invalid || undefined"
            :aria-required="required || undefined"
            autocomplete="off"
            spellcheck="false"
            @click.stop="!isOpen && openPanel()"
            @focus="onInlineFocus"
            @blur="onInlineBlur"
            @compositionstart="onCompositionStart"
            @compositionend="onCompositionEnd($event, 'editable')"
            @input="onEditableInput"
            @keydown.backspace="onInlineBackspace"
            @keydown.stop="onTriggerKeydown"
          />
          <span
            v-else-if="!hasValue"
            class="mw-select__label mw-select__label--placeholder"
          >
            {{ placeholder ?? "" }}
          </span>
        </div>

        <!-- 模式 3：常规单选 / 多选 comma / 自定义 #value -->
        <span
          v-else
          class="mw-select__label"
          :class="{ 'mw-select__label--placeholder': !hasSelectedDisplay }"
        >
          <slot
            name="value"
            :value="modelValue"
            :selected-options="selectedOptions"
            :placeholder="placeholder"
            :clear="clearSelection"
          >
            {{ hasSelectedDisplay ? displayLabel : (placeholder ?? "") }}
          </slot>
        </span>

        <!-- 隐藏量算行：供多选 chip 响应式折叠测宽 -->
        <div
          v-if="multiple && display === 'chip' && maxTagCount === 'responsive' && !$slots.value"
          ref="measureRef"
          class="mw-select__measure"
          aria-hidden="true"
        >
          <template v-for="(item, idx) in selectedItems" :key="`measure-${idx}`">
            <slot
              name="chip"
              :option="item.option"
              :label="item.label"
              :index="idx"
              :remove="() => {}"
            >
              <span class="mw-select__chip">
                <span class="mw-select__chip-label">{{ item.label }}</span>
                <X v-if="!disabled && !readonly" class="mw-select__chip-remove" aria-hidden="true" />
              </span>
            </slot>
          </template>
        </div>
        <span
          v-if="multiple && display === 'chip' && maxTagCount === 'responsive' && !$slots.value"
          ref="moreMeasureRef"
          class="mw-select__measure mw-select__chip mw-select__chip--more"
          aria-hidden="true"
        >+{{ Math.max(selectedItems.length, 1) }}</span>

        <button
          v-if="showClearButton"
          type="button"
          class="mw-select__clear"
          :aria-label="translate('clear')"
          tabindex="-1"
          @mousedown.stop.prevent
          @click.stop="clearSelection"
        >
          <X class="mw-select__clear-icon" aria-hidden="true" />
        </button>

        <span class="mw-select__dropdown" aria-hidden="true">
          <LoaderCircle v-if="loading" class="mw-select__spinner" />
          <ChevronDown v-else class="mw-select__chevron" />
        </span>
      </div>
    </PopoverTrigger>

    <PopoverPortal :to="portalTo" :disabled="appendTo === 'self'">
      <PopoverContent
        data-mw-select-panel
        :data-select-panel-id="selfPanelId"
        :data-parent-select-panels="parentPanelIds.length ? parentPanelIds.join(',') : undefined"
        :data-layer-slot="String(layer.slot.value)"
        :data-layer-z="panelZIndex ?? '1300'"
        v-frost-surface="{ variant: 'regular', motion: 'grow', open: isOpen }"
        :class="['mw-select__panel', 'mw-frost', 'mw-scroll-scope', panelClass]"
        :style="panelMergedStyle"
        :side-offset="4"
        align="start"
        @open-auto-focus="onOpenAutoFocus"
        @close-auto-focus="onCloseAutoFocus"
        @pointer-down-outside="onPointerDownOutside"
        @interact-outside="onInteractOutside"
        @escape-key-down="onEscapeKeyDown"
        @keydown="onPanelKeydown"
      >
        <div v-if="$slots.header" class="mw-select__header">
          <slot
            name="header"
            :query="filterQuery"
            :set-query="setQuery"
            :close="() => closePanel(false)"
            :clear="clearSelection"
          />
        </div>

        <div v-if="showPanelFilter || (multiple && showSelectAll)" class="mw-select__filter-wrap">
          <button
            v-if="multiple && showSelectAll"
            type="button"
            role="checkbox"
            class="mw-select__toggle-all"
            :class="{ 'mw-select__toggle-all--checked': allFilteredSelected }"
            :aria-checked="allFilteredSelected ? 'true' : 'false'"
            :disabled="disabled || readonly || enabledFilteredOptions.length === 0"
            @mousedown.prevent
            @click="toggleSelectAll"
          >
            <Check v-if="allFilteredSelected" aria-hidden="true" />
          </button>
          <input
            v-if="showPanelFilter"
            ref="filterInputRef"
            type="text"
            class="mw-select__filter-input mw-control mw-input"
            :value="filterQuery"
            :placeholder="filterPlaceholder"
            :aria-label="filterPlaceholder || ariaLabel"
            :aria-controls="hideList ? undefined : listboxId"
            :aria-activedescendant="!hideList && activeIndex >= 0 ? optionId(activeIndex) : undefined"
            autocomplete="off"
            spellcheck="false"
            @compositionstart="onCompositionStart"
            @compositionend="onCompositionEnd($event, 'filter')"
            @input="onFilterInput"
            @keydown.stop="onFilterKeydown"
          />
        </div>

        <div
          v-if="!hideList"
          v-scroll-fade.sm
          class="mw-select__list-wrap mw-scroll"
          :style="{ maxHeight: scrollHeight }"
        >
          <ul
            :id="listboxId"
            ref="listboxRef"
            role="listbox"
            class="mw-select__list"
            :aria-multiselectable="multiple ? 'true' : undefined"
            :aria-label="ariaLabel"
            :aria-labelledby="ariaLabelledby"
          >
            <template v-for="entry in filteredEntries.rows" :key="entry.key">
              <li
                v-if="entry.kind === 'group'"
                role="presentation"
                class="mw-select__group-label"
              >
                <slot name="group-label" :group="entry.group" :label="entry.label">
                  {{ entry.label }}
                </slot>
              </li>

              <li
                v-else-if="entry.kind === 'option'"
                :id="optionId(entry.flatIndex)"
                role="option"
                class="mw-select__option"
                :class="{
                  'mw-select__option--selected': isOptionSelected(entry.option),
                  'mw-select__option--highlighted': entry.flatIndex === activeIndex,
                  'mw-select__option--disabled': isOptionDisabled(entry.option),
                }"
                :aria-label="resolveOptionLabel(entry.option)"
                :aria-selected="isOptionSelected(entry.option)"
                :aria-disabled="isOptionDisabled(entry.option) || undefined"
                :data-state="isOptionSelected(entry.option) ? 'checked' : 'unchecked'"
                :data-highlighted="entry.flatIndex === activeIndex ? '' : undefined"
                :data-disabled="isOptionDisabled(entry.option) ? '' : undefined"
                @mousemove="onOptionMousemove(entry.flatIndex, entry.option)"
                @mousedown.prevent
                @click="onOptionClick(entry.option, $event)"
              >
                <span v-if="multiple && showCheckbox" class="mw-select__checkbox" aria-hidden="true">
                  <Check v-if="isOptionSelected(entry.option)" aria-hidden="true" />
                </span>
                <span class="mw-select__option-label">
                  <slot
                    name="option"
                    :option="entry.option"
                    :index="entry.flatIndex"
                    :selected="isOptionSelected(entry.option)"
                    :disabled="isOptionDisabled(entry.option)"
                    :label="resolveOptionLabel(entry.option)"
                  >
                    {{ resolveOptionLabel(entry.option) }}
                  </slot>
                </span>
                <Check
                  v-if="showCheck && !(multiple && showCheckbox) && isOptionSelected(entry.option)"
                  class="mw-select__check"
                  aria-hidden="true"
                />
              </li>

              <li
                v-else
                :id="optionId(entry.flatIndex)"
                role="option"
                class="mw-select__option mw-select__option--create"
                :class="{ 'mw-select__option--highlighted': entry.flatIndex === activeIndex }"
                :aria-selected="false"
                :data-highlighted="entry.flatIndex === activeIndex ? '' : undefined"
                @mousemove="activeIndex = entry.flatIndex"
                @mousedown.prevent
                @click="selectCreateOption(entry.text, $event)"
              >
                <Plus class="mw-select__check" aria-hidden="true" />
                <span class="mw-select__option-label">{{ entry.text }}</span>
              </li>
            </template>

            <li
              v-if="filteredEntries.rows.length === 0"
              class="mw-select__empty"
              role="presentation"
            >
              <slot v-if="loading && $slots.loading" name="loading" />
              <slot v-else name="empty" :query="filterQuery">
                {{ emptyText }}
              </slot>
            </li>
          </ul>
        </div>

        <div v-if="$slots.footer" class="mw-select__footer">
          <slot
            name="footer"
            :close="() => closePanel(false)"
            :clear="clearSelection"
          />
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
