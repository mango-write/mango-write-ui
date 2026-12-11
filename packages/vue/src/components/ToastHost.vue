<script setup lang="ts">
import {
  computed,
  getCurrentInstance,
  inject,
  onBeforeUnmount,
  ref,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-vue-next";
import {
  bindHostNotifyStore,
  NOTIFY_KEY,
  type NotifyStore,
  type ToastMessage,
} from "../lib/notify.js";
import { uiMessages } from "../locale/index.js";
import { vFrostSurface } from "../lib/frost.js";
import { vToastSwipe } from "../lib/motion.js";

defineOptions({
  name: "MwToastHost",
});

export type ToastPosition =
  | "top-right"
  | "top-left"
  | "bottom-right"
  | "bottom-left"
  | "top-center"
  | "bottom-center";

export interface ToastHostProps {
  group?: string;
  position?: ToastPosition;
  store?: NotifyStore;
  /** 多条通知是否默认叠放成卡堆（悬停/点击展开，默认 true） */
  stackable?: boolean;
}

const props = withDefaults(defineProps<ToastHostProps>(), {
  group: undefined,
  position: "top-right",
  store: undefined,
  stackable: true,
});

defineSlots<{
  message?: (props: { message: ToastMessage; close: () => void }) => unknown;
}>();

let i18nT: ((key: string) => string) | null = null;
try {
  const i18n = useI18n();
  i18nT = (key: string) => i18n.t(key);
} catch {
  i18nT = null;
}

const closeLabel = computed(() => {
  const translated = i18nT?.("common.action.close");
  if (translated && translated !== "common.action.close") {
    return translated;
  }
  return uiMessages["zh-CN"].common.action.close;
});

const clearLabel = computed(() => {
  const translated = i18nT?.("common.action.clear");
  if (translated && translated !== "common.action.clear") {
    return translated;
  }
  return uiMessages["zh-CN"].common.action.clear;
});

const collapseLabel = computed(() => {
  const translated = i18nT?.("common.action.collapse");
  if (translated && translated !== "common.action.collapse") {
    return translated;
  }
  return uiMessages["zh-CN"].common.action.collapse;
});

const expandLabel = computed(() => {
  const translated = i18nT?.("common.action.expand");
  if (translated && translated !== "common.action.expand") {
    return translated;
  }
  return uiMessages["zh-CN"].common.action.expand;
});

const expanded = ref(false);
let collapseTimer: ReturnType<typeof setTimeout> | null = null;

function cancelCollapse() {
  if (collapseTimer !== null) {
    clearTimeout(collapseTimer);
    collapseTimer = null;
  }
}

const instance = getCurrentInstance();
const injectedStore = inject(NOTIFY_KEY, null);
const { store: notifyStore, unbind: unbindHost } = bindHostNotifyStore(
  instance?.appContext?.app,
  props.group,
  props.store ?? injectedStore ?? undefined,
);

const groupMessages = computed(() =>
  notifyStore.messages.value.filter(
    (m) => (m.group ?? undefined) === (props.group ?? undefined),
  ),
);

const isStacked = computed(
  () => props.stackable && groupMessages.value.length > 1 && !expanded.value,
);

const showStackBar = computed(
  () => props.stackable && groupMessages.value.length > 1 && expanded.value,
);

interface TimerState {
  timer: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
  paused: boolean;
  updatedAt: number;
}

const timers = new Map<string, TimerState>();
const hoveredIds = new Set<string>();
const focusedIds = new Set<string>();

function isStackPaused(): boolean {
  return props.stackable && groupMessages.value.length > 1 && expanded.value;
}

function shouldPause(id: string): boolean {
  return isStackPaused() || hoveredIds.has(id) || focusedIds.has(id);
}

function clearTimer(id: string) {
  const state = timers.get(id);
  if (!state) return;
  if (state.timer !== null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  timers.delete(id);
}

function startOrResetTimer(msg: ToastMessage) {
  if (!msg.life || msg.life <= 0) {
    clearTimer(msg.id);
    return;
  }

  const existing = timers.get(msg.id);
  if (existing && existing.updatedAt === msg.updatedAt) {
    return;
  }

  const paused = shouldPause(msg.id);
  if (existing?.timer !== null && existing?.timer !== undefined) {
    clearTimeout(existing.timer);
  }

  const state: TimerState = {
    timer: null,
    remaining: msg.life,
    startedAt: Date.now(),
    paused,
    updatedAt: msg.updatedAt,
  };

  if (!paused) {
    state.timer = setTimeout(() => {
      timers.delete(msg.id);
      notifyStore.remove(msg.id);
    }, state.remaining);
  }

  timers.set(msg.id, state);
}

function pauseTimer(id: string) {
  const state = timers.get(id);
  if (!state || state.paused) return;
  if (state.timer !== null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  const elapsed = Math.max(0, Date.now() - state.startedAt);
  state.remaining = Math.max(0, state.remaining - elapsed);
  state.paused = true;
}

function resumeTimer(id: string) {
  const state = timers.get(id);
  if (!state || !state.paused) return;
  state.paused = false;
  state.startedAt = Date.now();
  if (state.remaining <= 0) {
    timers.delete(id);
    notifyStore.remove(id);
    return;
  }
  state.timer = setTimeout(() => {
    timers.delete(id);
    notifyStore.remove(id);
  }, state.remaining);
}

function syncPauseState(id: string) {
  if (shouldPause(id)) pauseTimer(id);
  else resumeTimer(id);
}

function syncAllPauseStates() {
  for (const msg of groupMessages.value) {
    syncPauseState(msg.id);
  }
}

function onCardMouseEnter(id: string) {
  hoveredIds.add(id);
  syncPauseState(id);
}

function onCardMouseLeave(id: string) {
  hoveredIds.delete(id);
  syncPauseState(id);
}

function onCardFocusIn(id: string) {
  focusedIds.add(id);
  syncPauseState(id);
}

function onFocusOut(id: string, event: FocusEvent) {
  const current = event.currentTarget;
  const related = event.relatedTarget;
  if (current instanceof Node && related instanceof Node && current.contains(related)) {
    return;
  }
  focusedIds.delete(id);
  syncPauseState(id);
}

watch(
  [groupMessages, () => props.stackable],
  ([list, stackable]) => {
    if ((list.length <= 1 || !stackable) && expanded.value) {
      cancelCollapse();
      expanded.value = false;
    }
    const activeIds = new Set(list.map((m) => m.id));
    for (const id of [...timers.keys()]) {
      if (!activeIds.has(id)) {
        clearTimer(id);
      }
    }
    for (const id of [...hoveredIds]) {
      if (!activeIds.has(id)) hoveredIds.delete(id);
    }
    for (const id of [...focusedIds]) {
      if (!activeIds.has(id)) focusedIds.delete(id);
    }
    for (const msg of list) {
      startOrResetTimer(msg);
    }
    syncAllPauseStates();
  },
  { immediate: true },
);

function closeToast(id: string) {
  hoveredIds.delete(id);
  focusedIds.delete(id);
  clearTimer(id);
  notifyStore.remove(id);
}

function clearAllToasts() {
  cancelCollapse();
  hoveredIds.clear();
  focusedIds.clear();
  for (const msg of [...groupMessages.value]) {
    clearTimer(msg.id);
    notifyStore.remove(msg.id);
  }
  expanded.value = false;
}

function expandNow() {
  if (!props.stackable || groupMessages.value.length <= 1) return;
  cancelCollapse();
  expanded.value = true;
  syncAllPauseStates();
}

function collapseNow() {
  cancelCollapse();
  expanded.value = false;
  syncAllPauseStates();
}

function onHostMouseEnter() {
  cancelCollapse();
  if (props.stackable && groupMessages.value.length > 1) {
    expanded.value = true;
    syncAllPauseStates();
  }
}

function onHostMouseLeave() {
  cancelCollapse();
  if (!expanded.value) return;
  // 120ms 离场宽限，防止鼠标滑过卡片间隙或展开重排瞬间触发反复收起闪动
  collapseTimer = setTimeout(() => {
    collapseTimer = null;
    expanded.value = false;
    syncAllPauseStates();
  }, 120);
}

function onCardClick() {
  if (isStacked.value) {
    expandNow();
  }
}

function onActionClick(msg: ToastMessage) {
  msg.action?.onClick();
}

const severityIconMap = {
  success: CheckCircle2,
  info: Info,
  warn: AlertTriangle,
  error: AlertCircle,
} as const;

onBeforeUnmount(() => {
  cancelCollapse();
  for (const id of [...timers.keys()]) {
    clearTimer(id);
  }
  unbindHost();
});
</script>

<template>
  <div
    class="mw-toast-host"
    :class="`mw-toast-host--${position}`"
    :data-position="position"
    :data-group="group"
    :data-has-toasts="groupMessages.length > 0 ? '' : undefined"
    :data-stacked="isStacked ? '' : undefined"
    :data-expanded="showStackBar ? '' : undefined"
    @mouseenter="onHostMouseEnter"
    @mouseleave="onHostMouseLeave"
  >
    <div class="mw-toast-host__list">
      <div
        v-for="(msg, idx) in groupMessages"
        :key="msg.announceKey"
        v-frost-surface="{
          variant: 'regular',
          choices: false,
          motion: 'arrive',
          open: true,
          side: position.startsWith('bottom') ? 'bottom' : 'top',
        }"
        v-toast-swipe="{
          onDismiss: () => closeToast(msg.id),
          enabled: !isStacked || idx === groupMessages.length - 1,
        }"
        class="mw-toast mw-frost"
        :class="`mw-toast--${msg.severity}`"
        :style="{ '--mw-toast-depth': groupMessages.length - 1 - idx } as any"
        :data-stack-front="idx === groupMessages.length - 1 ? '' : undefined"
        :data-stack-hidden="groupMessages.length - 1 - idx >= 3 ? '' : undefined"
        :inert="(isStacked && idx !== groupMessages.length - 1) || undefined"
        :aria-hidden="isStacked && idx !== groupMessages.length - 1 ? 'true' : undefined"
        :data-toast-id="msg.id"
        :data-announce-key="msg.announceKey"
        :data-severity="msg.severity"
        :role="msg.severity === 'error' ? 'alert' : 'status'"
        :aria-live="msg.severity === 'error' ? 'assertive' : 'polite'"
        aria-atomic="true"
        @click="onCardClick"
        @mouseenter="onCardMouseEnter(msg.id)"
        @mouseleave="onCardMouseLeave(msg.id)"
        @focusin="onCardFocusIn(msg.id)"
        @focusout="onFocusOut(msg.id, $event)"
      >
        <slot name="message" :message="msg" :close="() => closeToast(msg.id)">
          <span class="mw-toast__icon" aria-hidden="true">
            <component :is="severityIconMap[msg.severity]" :size="16" />
          </span>
          <div class="mw-toast__body">
            <div v-if="msg.summary" class="mw-toast__summary">
              {{ msg.summary }}
            </div>
            <div v-if="msg.detail" class="mw-toast__detail">
              {{ msg.detail }}
            </div>
            <div v-if="msg.action" class="mw-toast__actions">
              <button
                type="button"
                class="mw-toast__action-btn"
                @click="onActionClick(msg)"
              >
                {{ msg.action.label }}
              </button>
            </div>
          </div>
          <button
            v-if="msg.closable"
            type="button"
            class="mw-toast__close"
            :aria-label="closeLabel"
            @click.stop="closeToast(msg.id)"
          >
            <X :size="14" aria-hidden="true" />
          </button>
        </slot>
      </div>
    </div>
    <button
      v-if="isStacked"
      type="button"
      class="mw-toast-host__bar-btn mw-toast-host__expand-btn"
      aria-expanded="false"
      @click="expandNow"
    >
      {{ expandLabel }} ({{ groupMessages.length }})
    </button>
    <div v-if="showStackBar" class="mw-toast-host__bar">
      <button
        type="button"
        class="mw-toast-host__bar-btn"
        aria-expanded="true"
        @click="collapseNow"
      >
        {{ collapseLabel }}
      </button>
      <button
        type="button"
        class="mw-toast-host__bar-btn"
        @click="clearAllToasts"
      >
        {{ clearLabel }}
      </button>
    </div>
  </div>
</template>
