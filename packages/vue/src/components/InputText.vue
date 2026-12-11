<script setup lang="ts">
import { computed, ref, useAttrs, watch } from "vue";
import { useI18n } from "vue-i18n";
import { X } from "lucide-vue-next";
import { triggerInputShake } from "@mango-write/ui-core/runtime/motion";
import { uiMessages } from "../locale/index.js";
import Reveal from "./Reveal.vue";

defineOptions({
  name: "MwInputText",
  inheritAttrs: false,
});

export type InputTextSize = "xs" | "sm" | "md" | "lg" | "small" | "large";

export interface InputTextProps {
  modelValue?: string | null;
  inputId?: string;
  id?: string;
  name?: string;
  type?: string;
  placeholder?: string;
  disabled?: boolean;
  readonly?: boolean;
  invalid?: boolean;
  required?: boolean;
  fluid?: boolean;
  size?: InputTextSize;
  maxlength?: number | string;
  min?: number | string;
  step?: number | string;
  autocomplete?: string;
  autofocus?: boolean;
  inputmode?: string;
  spellcheck?: boolean | "true" | "false";
  /** 有内容时平滑显露清除按钮（默认 false） */
  clearable?: boolean;
  /** 清除按钮的无障碍名称 */
  clearLabel?: string;
}

const props = withDefaults(defineProps<InputTextProps>(), {
  modelValue: "",
  inputId: undefined,
  id: undefined,
  name: undefined,
  type: "text",
  placeholder: undefined,
  disabled: false,
  readonly: false,
  invalid: false,
  required: false,
  fluid: false,
  size: undefined,
  maxlength: undefined,
  min: undefined,
  step: undefined,
  autocomplete: undefined,
  autofocus: false,
  inputmode: undefined,
  spellcheck: undefined,
  clearable: false,
  clearLabel: undefined,
});

const emit = defineEmits<{
  "update:modelValue": [value: string];
  input: [event: Event];
  change: [event: Event];
  focus: [event: FocusEvent];
  blur: [event: FocusEvent];
  keydown: [event: KeyboardEvent];
  keyup: [event: KeyboardEvent];
  click: [event: MouseEvent];
  clear: [];
}>();

const attrs = useAttrs();
const inputEl = ref<HTMLInputElement | null>(null);
const wrapEl = ref<HTMLElement | null>(null);
const isComposing = ref(false);

let i18nT: ((key: string) => string) | null = null;
try {
  const i18n = useI18n();
  i18nT = (key: string) => i18n.t(key);
} catch {
  i18nT = null;
}

const resolvedClearLabel = computed(() => {
  if (props.clearLabel) return props.clearLabel;
  const translated = i18nT?.("common.action.clear");
  if (translated && translated !== "common.action.clear") return translated;
  return uiMessages["zh-CN"].common.action.clear;
});

const showClear = computed(
  () =>
    props.clearable &&
    !props.disabled &&
    !props.readonly &&
    Boolean(props.modelValue && props.modelValue.length > 0),
);

function shakeTarget() {
  const el = wrapEl.value ?? inputEl.value;
  if (el) triggerInputShake(el);
}

watch(
  () => props.invalid,
  (next, prev) => {
    if (next && !prev) shakeTarget();
  },
);

const resolvedSize = computed(() => {
  if (props.size === "small" || props.size === "sm") return "sm";
  if (props.size === "large" || props.size === "lg") return "lg";
  if (props.size === "xs" || props.size === "md") return props.size;
  return undefined;
});

const rootClass = computed(() => [
  "mw-input-text",
  "mw-control",
  "mw-input",
  resolvedSize.value ? [`mw-input-text--${resolvedSize.value}`, `mw-size-${resolvedSize.value}`] : undefined,
  {
    "mw-input-text--fluid": props.fluid,
    "mw-input-text--clearable": props.clearable,
  },
  !props.clearable ? attrs.class : undefined,
]);

const wrapClass = computed(() => [
  "mw-input-text__wrap",
  { "mw-input-text__wrap--fluid": props.fluid },
  attrs.class,
]);

const controlAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

function onCompositionStart() {
  isComposing.value = true;
}

function onCompositionEnd(event: CompositionEvent) {
  if (!isComposing.value) return;
  isComposing.value = false;
  const target = event.target as HTMLInputElement | null;
  emit("update:modelValue", target?.value ?? "");
}

function onInput(event: Event) {
  emit("input", event);
  const inputEvent = event as InputEvent;
  if (isComposing.value || inputEvent.isComposing) {
    return;
  }
  const target = event.target as HTMLInputElement | null;
  emit("update:modelValue", target?.value ?? "");
}

function onClear() {
  if (props.disabled || props.readonly) return;
  emit("update:modelValue", "");
  emit("clear");
  inputEl.value?.focus();
}

defineExpose({
  focus: () => inputEl.value?.focus(),
  el: inputEl,
});
</script>

<template>
  <span
    v-if="clearable"
    ref="wrapEl"
    :class="wrapClass"
    :style="($attrs.style as any)"
  >
    <input
      ref="inputEl"
      v-bind="controlAttrs"
      :id="inputId ?? id"
      :name="name"
      :type="type"
      :class="rootClass"
      :value="modelValue ?? ''"
      :placeholder="placeholder"
      :disabled="disabled"
      :readonly="readonly"
      :required="required"
      :maxlength="maxlength"
      :min="min"
      :step="step"
      :autocomplete="autocomplete"
      :autofocus="autofocus"
      :inputmode="(inputmode as any)"
      :spellcheck="spellcheck"
      :aria-invalid="invalid || undefined"
      :data-invalid="invalid ? '' : undefined"
      :data-disabled="disabled ? '' : undefined"
      :data-readonly="readonly ? '' : undefined"
      :data-size="resolvedSize"
      @invalid="shakeTarget"
      @compositionstart="onCompositionStart"
      @compositionend="onCompositionEnd"
      @input="onInput"
      @change="emit('change', $event)"
      @focus="emit('focus', $event)"
      @blur="emit('blur', $event)"
      @keydown="emit('keydown', $event)"
      @keyup="emit('keyup', $event)"
      @click="emit('click', $event)"
    />
    <span class="mw-input-text__clear-slot">
      <Reveal :open="showClear">
        <button
          type="button"
          class="mw-input-text__clear"
          :aria-label="resolvedClearLabel"
          @mousedown.prevent
          @click="onClear"
        >
          <X :size="13" aria-hidden="true" />
        </button>
      </Reveal>
    </span>
  </span>
  <input
    v-else
    ref="inputEl"
    v-bind="controlAttrs"
    :id="inputId ?? id"
    :name="name"
    :type="type"
    :class="rootClass"
    :style="($attrs.style as any)"
    :value="modelValue ?? ''"
    :placeholder="placeholder"
    :disabled="disabled"
    :readonly="readonly"
    :required="required"
    :maxlength="maxlength"
    :min="min"
    :step="step"
    :autocomplete="autocomplete"
    :autofocus="autofocus"
    :inputmode="(inputmode as any)"
    :spellcheck="spellcheck"
    :aria-invalid="invalid || undefined"
    :data-invalid="invalid ? '' : undefined"
    :data-disabled="disabled ? '' : undefined"
    :data-readonly="readonly ? '' : undefined"
    :data-size="resolvedSize"
    @invalid="shakeTarget"
    @compositionstart="onCompositionStart"
    @compositionend="onCompositionEnd"
    @input="onInput"
    @change="emit('change', $event)"
    @focus="emit('focus', $event)"
    @blur="emit('blur', $event)"
    @keydown="emit('keydown', $event)"
    @keyup="emit('keyup', $event)"
    @click="emit('click', $event)"
  />
</template>
