<script setup lang="ts">
/** @deprecated 请直接使用 `<Select multiple ...>`；本组件保留为向后兼容薄壳。 */
import { useAttrs } from "vue";
import Select from "./Select.vue";
import type {
  MultiSelectChangeEvent,
  MultiSelectDisplay,
  MultiSelectOptionAccessor,
  MultiSelectProps,
  MultiSelectSize,
} from "./multi-select";

export type {
  MultiSelectChangeEvent,
  MultiSelectDisplay,
  MultiSelectOptionAccessor,
  MultiSelectProps,
  MultiSelectSize,
};

defineOptions({
  name: "MultiSelect",
  inheritAttrs: false,
});

const props = withDefaults(defineProps<MultiSelectProps>(), {
  modelValue: () => [],
  options: () => [],
  optionLabel: undefined,
  optionValue: undefined,
  optionDisabled: undefined,
  placeholder: undefined,
  display: "comma",
  maxSelectedLabels: 3,
  selectedItemsLabel: "{0} items selected",
  filter: false,
  filterPlaceholder: undefined,
  emptyMessage: undefined,
  emptyFilterMessage: undefined,
  showClear: false,
  showToggleAll: false,
  disabled: false,
  readonly: false,
  required: false,
  invalid: false,
  fluid: false,
  size: "md",
  ariaLabel: undefined,
  ariaLabelledby: undefined,
  ariaDescribedby: undefined,
  inputId: undefined,
  id: undefined,
  scrollHeight: "15rem",
});

const emit = defineEmits<{
  "update:modelValue": [value: any[]];
  change: [event: MultiSelectChangeEvent];
  show: [];
  hide: [];
}>();

const attrs = useAttrs();
</script>

<template>
  <Select
    v-bind="attrs"
    :model-value="props.modelValue ?? []"
    :options="props.options"
    :option-label="props.optionLabel"
    :option-value="props.optionValue"
    :option-disabled="props.optionDisabled"
    :placeholder="props.placeholder"
    multiple
    :display="props.display"
    :max-selected-labels="props.maxSelectedLabels"
    :selected-items-label="props.selectedItemsLabel"
    :filter="props.filter"
    filter-mode="panel"
    :filter-placeholder="props.filterPlaceholder"
    :empty-message="props.emptyMessage"
    :empty-filter-message="props.emptyFilterMessage"
    :show-clear="props.showClear"
    :show-checkbox="true"
    :show-select-all="props.showToggleAll"
    :disabled="props.disabled"
    :readonly="props.readonly"
    :required="props.required"
    :invalid="props.invalid"
    :fluid="props.fluid"
    :size="props.size"
    :aria-label="props.ariaLabel"
    :aria-labelledby="props.ariaLabelledby"
    :aria-describedby="props.ariaDescribedby"
    :input-id="props.inputId"
    :id="props.id"
    :scroll-height="props.scrollHeight"
    @update:model-value="emit('update:modelValue', Array.isArray($event) ? $event : [])"
    @change="emit('change', { originalEvent: $event.originalEvent as Event, value: Array.isArray($event.value) ? $event.value : [] })"
    @show="emit('show')"
    @hide="emit('hide')"
  >
    <template v-if="$slots.value" #value="slotProps">
      <slot name="value" v-bind="slotProps" />
    </template>
    <template v-if="$slots.header" #header="slotProps">
      <slot name="header" v-bind="slotProps" />
    </template>
    <template v-if="$slots.option" #option="slotProps">
      <slot name="option" v-bind="slotProps" />
    </template>
    <template v-if="$slots.empty" #empty="slotProps">
      <slot name="empty" v-bind="slotProps" />
    </template>
    <template v-if="$slots.footer" #footer="slotProps">
      <slot name="footer" v-bind="slotProps" />
    </template>
  </Select>
</template>
