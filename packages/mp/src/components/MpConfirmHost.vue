<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useMpConfirm, type MpConfirmService } from "../lib/mp-confirm.js";
import { useMpMessages } from "../lib/mp-locale.js";
import { useMpOverlay } from "../lib/use-mp-overlay.js";

defineOptions({
  name: "MwMpConfirmHost",
  inheritAttrs: true,
  options: { styleIsolation: "shared", virtualHost: false },
} as any);
const messages = useMpMessages();

export interface MpConfirmHostProps {
  contained?: boolean;
  service?: MpConfirmService;
}

const props = withDefaults(defineProps<MpConfirmHostProps>(), {
  contained: false,
  service: undefined,
});
const confirm = props.service ?? useMpConfirm();
const panel = ref<HTMLElement | null>(null);
const cancelBtn = ref<HTMLButtonElement | null>(null);
const acceptBtn = ref<HTMLButtonElement | null>(null);
const displayed = ref(confirm.active.value);

watch(
  () => confirm.active.value,
  (active) => {
    if (active) displayed.value = active;
  },
  { immediate: true },
);

const resolvedTitle = computed(() => displayed.value?.title || messages.value.confirm.title);

function onBackdropClick(): void {
  if (displayed.value?.dismissableMask) {
    confirm.reject();
  }
}

const { layerZ, rendered, closing } = useMpOverlay({
  open: () => Boolean(confirm.active.value),
  close: () => confirm.reject(),
  panel,
  lockScroll: () => !props.contained && (confirm.active.value?.blockScroll ?? true),
  closeOnEscape: () => confirm.active.value?.closeOnEscape ?? true,
  initialFocus: (panelEl) => {
    const mode = confirm.active.value?.defaultFocus;
    if (mode === "accept") return acceptBtn.value ?? panelEl;
    if (mode === "reject") return cancelBtn.value ?? panelEl;
    if (mode === "none") return panelEl;
    return undefined;
  },
  exitDurationMs: 110,
});
</script>

<template>
  <div
    v-if="rendered && displayed"
    class="mw-mp-dialog-backdrop"
    :class="{
      'mw-mp-dialog-backdrop--contained': contained,
      'mw-mp-dialog-backdrop--closing': closing,
    }"
    :style="{ zIndex: layerZ }"
    data-testid="mp-confirm-dialog"
    @touchmove.stop.prevent="() => {}"
    @click.self="onBackdropClick"
  >
    <div
      ref="panel"
      class="mw-mp-dialog mw-frost mw-frost--thick"
      :class="{ 'mw-mp-dialog--closing': closing }"
      role="alertdialog"
      aria-modal="true"
      :aria-label="resolvedTitle"
      tabindex="-1"
    >
      <div class="mw-mp-dialog__body">
        <div class="mw-mp-dialog__title">{{ resolvedTitle }}</div>
        <div v-if="displayed.message" class="mw-mp-dialog__message">
          {{ displayed.message }}
        </div>
      </div>
      <div class="mw-mp-dialog__actions">
        <button
          ref="cancelBtn"
          type="button"
          class="mw-mp-dialog__btn mw-mp-dialog__btn--cancel"
          hover-class="is-pressed"
          data-testid="mp-confirm-cancel"
          @click="confirm.reject()"
        >
          {{ displayed.rejectLabel || messages.confirm.reject }}
        </button>
        <button
          ref="acceptBtn"
          type="button"
          class="mw-mp-dialog__btn"
          :class="displayed.danger || displayed.acceptSeverity === 'danger'
            ? 'mw-mp-dialog__btn--danger'
            : 'mw-mp-dialog__btn--confirm'"
          hover-class="is-pressed"
          data-testid="mp-confirm-accept"
          @click="confirm.accept()"
        >
          {{ displayed.acceptLabel || messages.confirm.accept }}
        </button>
      </div>
    </div>
  </div>
</template>
