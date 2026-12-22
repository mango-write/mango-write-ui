<script setup lang="ts">
import { computed, ref, useAttrs } from "vue";
import { useMpMessages } from "../lib/mp-locale.js";
import MpBottomActionBar from "./MpBottomActionBar.vue";
import MpButton from "./MpButton.vue";
import MpIcon from "./MpIcon.vue";
import MpInput from "./MpInput.vue";

defineOptions({
  name: "MwMpComposer",
  inheritAttrs: true,
  options: { styleIsolation: "shared", virtualHost: false },
} as any);
const attrs = useAttrs();
const messages = useMpMessages();

export interface MpComposerProps {
  modelValue?: string;
  placeholder?: string;
  sendLabel?: string;
  inputLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  inline?: boolean;
  offsetBottom?: string;
  contained?: boolean;
  inputTestid?: string;
  submitTestid?: string;
}

const props = withDefaults(defineProps<MpComposerProps>(), {
  modelValue: "",
  placeholder: undefined,
  sendLabel: undefined,
  inputLabel: undefined,
  disabled: false,
  loading: false,
  inline: false,
  offsetBottom: undefined,
  contained: false,
  inputTestid: "mp-composer-input",
  submitTestid: "mp-composer-submit",
});
const emit = defineEmits<{
  "update:modelValue": [value: string];
  submit: [value: string];
}>();

const focused = ref(false);
const resolvedPlaceholder = computed(() => props.placeholder ?? messages.value.mp.composerPlaceholder);
const resolvedSendLabel = computed(() => props.sendLabel ?? messages.value.mp.send);
const resolvedInputLabel = computed(() => props.inputLabel ?? messages.value.mp.composerInputLabel);

let lastSubmitSource: "enter" | "click" | null = null;
let lastSubmitValue = "";
let lastSubmitAt = 0;

function submit(overrideValue?: string, source: "enter" | "click" = "click"): void {
  const raw = typeof overrideValue === "string" ? overrideValue : props.modelValue;
  const value = raw.trim();
  if (!value || props.disabled || props.loading) return;
  const now = Date.now();
  if (
    lastSubmitSource &&
    lastSubmitSource !== source &&
    lastSubmitValue === value &&
    now - lastSubmitAt < 80
  ) {
    return;
  }
  lastSubmitSource = source;
  lastSubmitValue = value;
  lastSubmitAt = now;
  emit("submit", value);
}
</script>

<template>
  <div
    v-if="inline"
    :data-testid="attrs['data-testid']"
    class="mw-mp-composer mw-mp-composer--inline"
    :class="{ 'is-focused': focused && !disabled, 'is-disabled': disabled }"
  >
    <MpInput
      :model-value="modelValue"
      :placeholder="resolvedPlaceholder"
      :disabled="disabled"
      :aria-label="resolvedInputLabel"
      :data-testid="inputTestid"
      @update:model-value="emit('update:modelValue', $event)"
      @focus="focused = true"
      @blur="focused = false"
      @enter="submit($event, 'enter')"
    />
    <MpButton
      icon-only
      size="md"
      class="mw-mp-composer__send"
      :disabled="disabled || !modelValue.trim()"
      :loading="loading"
      :aria-label="resolvedSendLabel"
      :data-testid="submitTestid"
      @click="submit(undefined, 'click')"
    >
      <MpIcon v-if="!loading" name="send" :size="20" />
    </MpButton>
  </div>
  <MpBottomActionBar
    v-else
    :data-testid="attrs['data-testid']"
    :offset-bottom="offsetBottom"
    :contained="contained"
  >
    <div
      class="mw-mp-composer"
      :class="{ 'is-focused': focused && !disabled, 'is-disabled': disabled }"
    >
      <MpInput
        :model-value="modelValue"
        :placeholder="resolvedPlaceholder"
        :disabled="disabled"
        :aria-label="resolvedInputLabel"
        :data-testid="inputTestid"
        @update:model-value="emit('update:modelValue', $event)"
        @focus="focused = true"
        @blur="focused = false"
        @enter="submit($event, 'enter')"
      />
      <MpButton
        icon-only
        size="md"
        class="mw-mp-composer__send"
        :disabled="disabled || !modelValue.trim()"
        :loading="loading"
        :aria-label="resolvedSendLabel"
        :data-testid="submitTestid"
        @click="submit(undefined, 'click')"
      >
        <MpIcon v-if="!loading" name="send" :size="20" />
      </MpButton>
    </div>
  </MpBottomActionBar>
</template>
