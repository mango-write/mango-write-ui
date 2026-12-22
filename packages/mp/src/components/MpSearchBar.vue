<script setup lang="ts">
import { computed, ref, useAttrs } from "vue";
import { readMpConfirmValue, readMpInputValue } from "../lib/mp-dom.js";
import { useMpMessages } from "../lib/mp-locale.js";
import MpIcon from "./MpIcon.vue";

defineOptions({
  name: "MwMpSearchBar",
  inheritAttrs: false,
  options: { styleIsolation: "shared", virtualHost: true },
} as any);

export interface MpSearchBarProps {
  modelValue?: string;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  clearLabel?: string;
  ariaLabel?: string;
}

const props = withDefaults(defineProps<MpSearchBarProps>(), {
  modelValue: "",
  placeholder: undefined,
  disabled: false,
  clearable: true,
  clearLabel: undefined,
  ariaLabel: undefined,
});
const emit = defineEmits<{
  "update:modelValue": [value: string];
  search: [value: string];
  clear: [];
}>();
const attrs = useAttrs();
const messages = useMpMessages();
const composing = ref(false);
const focused = ref(false);
const resolvedPlaceholder = computed(() => props.placeholder ?? messages.value.mp.searchPlaceholder);
const resolvedClearLabel = computed(() => props.clearLabel ?? messages.value.mp.clearSearch);
const resolvedAriaLabel = computed(() => props.ariaLabel ?? messages.value.mp.searchAriaLabel);
const inputAttrs = computed<Record<string, any>>(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

let lastConfirmSource: "keydown" | "confirm" | null = null;
let lastConfirmAt = 0;

function emitSearch(value: string, source: "keydown" | "confirm"): void {
  if (props.disabled || composing.value) return;
  const now = Date.now();
  if (lastConfirmSource && lastConfirmSource !== source && now - lastConfirmAt < 80) {
    return;
  }
  lastConfirmSource = source;
  lastConfirmAt = now;
  emit("search", value);
}

function onInput(event: unknown): void {
  if (props.disabled) return;
  if (!composing.value) emit("update:modelValue", readMpInputValue(event));
}
function onCompositionEnd(event: unknown): void {
  composing.value = false;
  if (props.disabled) return;
  emit("update:modelValue", readMpInputValue(event));
}
function onClear(): void {
  if (props.disabled) return;
  emit("update:modelValue", "");
  emit("clear");
}
function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter") emitSearch(props.modelValue, "keydown");
}
function onConfirm(event: unknown): void {
  emitSearch(readMpConfirmValue(event, props.modelValue), "confirm");
}
</script>

<template>
  <div class="mw-mp-search" :class="$attrs.class" :style="($attrs.style as any)">
    <div
      class="mw-mp-search__field"
      :class="{ 'is-focused': focused && !disabled, 'is-disabled': disabled }"
      :data-focused="focused && !disabled ? 'true' : undefined"
      :data-disabled="disabled ? 'true' : undefined"
    >
      <MpIcon name="search" :size="22" />
      <input
        :name="inputAttrs.name"
        :autocomplete="inputAttrs.autocomplete"
        :inputmode="inputAttrs.inputmode"
        :enterkeyhint="inputAttrs.enterkeyhint"
        :aria-labelledby="inputAttrs['aria-labelledby']"
        :aria-describedby="inputAttrs['aria-describedby']"
        :aria-hidden="inputAttrs['aria-hidden']"
        :data-testid="inputAttrs['data-testid'] || 'mp-search-input'"
        type="search"
        class="mw-mp-search__input"
        :value="modelValue"
        :placeholder="resolvedPlaceholder"
        :disabled="disabled"
        :aria-label="resolvedAriaLabel || resolvedPlaceholder"
        @input="onInput"
        @focus="focused = true"
        @blur="focused = false"
        @compositionstart="composing = true"
        @compositionend="onCompositionEnd"
        @keydown="onKeydown"
        @confirm="onConfirm"
      />
      <button
        v-if="clearable && modelValue && !disabled"
        type="button"
        class="mw-mp-search__clear"
        hover-class="is-pressed"
        :aria-label="resolvedClearLabel"
        data-testid="mp-search-clear"
        @click="onClear"
      >
        <MpIcon name="close" :size="18" />
      </button>
    </div>
    <slot name="action" />
  </div>
</template>
