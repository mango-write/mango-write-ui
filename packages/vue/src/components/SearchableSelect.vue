<script setup lang="ts">
/** @deprecated 请直接使用 `<Select filter filter-mode="inline" ...>`；本组件保留为向后兼容薄壳。 */
import { computed, useAttrs } from "vue";
import Select from "./Select.vue";

defineOptions({
  name: "MwSearchableSelect",
  inheritAttrs: false,
});

const props = withDefaults(
  defineProps<{
    modelValue: unknown;
    options: readonly Record<string, unknown>[];
    optionLabel: string;
    optionValue?: string;
    inputId?: string;
    ariaLabel?: string;
    ariaLabelledby?: string;
    ariaDescribedby?: string;
    placeholder?: string;
    showClear?: boolean;
    disabled?: boolean;
    invalid?: boolean;
    required?: boolean;
    size?: "small" | "large";
    emptyMessage?: string;
  }>(),
  {
    optionValue: undefined,
    inputId: undefined,
    ariaLabel: undefined,
    ariaLabelledby: undefined,
    ariaDescribedby: undefined,
    placeholder: undefined,
    showClear: false,
    disabled: false,
    invalid: false,
    required: false,
    size: undefined,
    emptyMessage: undefined,
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: unknown): void;
  (e: "show"): void;
}>();

const attrs = useAttrs();
const objectFallback = computed(() =>
  !props.optionValue && props.modelValue !== null && typeof props.modelValue === "object"
    ? props.modelValue
    : undefined,
);
</script>

<template>
  <Select
    v-bind="attrs"
    :model-value="props.modelValue"
    :options="props.options"
    :option-label="props.optionLabel"
    :option-value="props.optionValue"
    :fallback-option="objectFallback"
    :input-id="props.inputId"
    :aria-label="props.ariaLabel"
    :aria-labelledby="props.ariaLabelledby"
    :aria-describedby="props.ariaDescribedby"
    :placeholder="props.placeholder"
    :show-clear="props.showClear"
    :disabled="props.disabled"
    :invalid="props.invalid"
    :required="props.required"
    :size="props.size"
    :empty-message="props.emptyMessage"
    :empty-filter-message="props.emptyMessage"
    filter
    filter-mode="inline"
    :show-check="false"
    @update:model-value="emit('update:modelValue', $event)"
    @show="emit('show')"
  />
</template>
