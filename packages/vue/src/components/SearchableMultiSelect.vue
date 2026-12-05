<script setup lang="ts">
/** @deprecated 请直接使用 `<Select multiple filter filter-mode="inline" display="chip" ...>`；本组件保留为向后兼容薄壳。 */
import { useAttrs } from "vue";
import Select from "./Select.vue";

defineOptions({
  name: "MwSearchableMultiSelect",
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<{
    modelValue: unknown[];
    options: readonly Record<string, unknown>[];
    optionLabel: string;
    optionValue?: string;
    optionFilter?: (option: Record<string, unknown>, query: string) => boolean;
    inputId?: string;
    ariaLabel?: string;
    ariaLabelledby?: string;
    ariaDescribedby?: string;
    placeholder?: string;
    disabled?: boolean;
    invalid?: boolean;
    required?: boolean;
    size?: "small" | "large";
    emptyMessage?: string;
  }>(),
  {
    optionValue: undefined,
    optionFilter: undefined,
    inputId: undefined,
    ariaLabel: undefined,
    ariaLabelledby: undefined,
    ariaDescribedby: undefined,
    placeholder: undefined,
    disabled: false,
    invalid: false,
    required: false,
    size: undefined,
    emptyMessage: undefined,
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: unknown[]): void;
  (e: "show"): void;
}>();

const attrs = useAttrs();
</script>

<template>
  <Select
    v-bind="attrs"
    :model-value="props.modelValue"
    :options="props.options"
    :option-label="props.optionLabel"
    :option-value="props.optionValue"
    :option-filter="props.optionFilter"
    :input-id="props.inputId"
    :aria-label="props.ariaLabel"
    :aria-labelledby="props.ariaLabelledby"
    :aria-describedby="props.ariaDescribedby"
    :placeholder="props.placeholder"
    :disabled="props.disabled"
    :invalid="props.invalid"
    :required="props.required"
    :size="props.size"
    :empty-message="props.emptyMessage"
    :empty-filter-message="props.emptyMessage"
    multiple
    filter
    filter-mode="inline"
    display="chip"
    fluid
    :show-check="false"
    @update:model-value="emit('update:modelValue', Array.isArray($event) ? $event : [])"
    @show="emit('show')"
  >
    <template v-if="$slots.chip" #chip="slotProps">
      <slot name="chip" v-bind="slotProps" />
    </template>
    <template v-if="$slots.option" #option="slotProps">
      <slot name="option" v-bind="slotProps" />
    </template>
  </Select>
</template>
