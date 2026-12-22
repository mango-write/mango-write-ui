<script setup lang="ts">
import { computed } from "vue";

defineOptions({
  name: "MwFormField",
});

const props = withDefaults(
  defineProps<{
    inputId: string;
    label: string;
    hint?: string;
    error?: string;
    required?: boolean;
    disabled?: boolean;
    readonly?: boolean;
  }>(),
  {
    hint: undefined,
    error: undefined,
    required: false,
    disabled: false,
    readonly: false,
  },
);

const hintId = computed(() => `${props.inputId}-hint`);
const errorId = computed(() => `${props.inputId}-error`);
const describedBy = computed(() =>
  [props.hint ? hintId.value : null, props.error ? errorId.value : null]
    .filter(Boolean)
    .join(" ") || undefined,
);
</script>

<template>
  <div class="mw-form-field">
    <label class="mw-form-field__label" :for="inputId">
      <span>{{ label }}</span>
      <span v-if="required" class="mw-form-field__required" aria-hidden="true">*</span>
    </label>
    <div class="mw-form-field__control">
      <slot
        :input-id="inputId"
        :described-by="describedBy"
        :invalid="Boolean(error)"
        :required="required"
        :disabled="disabled"
        :readonly="readonly"
      />
    </div>
    <p v-if="hint" :id="hintId" class="mw-form-field__message">{{ hint }}</p>
    <p v-if="error" :id="errorId" class="mw-form-field__message mw-form-field__message--error" role="alert">
      {{ error }}
    </p>
  </div>
</template>
