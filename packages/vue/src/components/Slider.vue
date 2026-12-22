<script setup lang="ts">
import { computed, ref, useAttrs, type CSSProperties } from "vue";
import type {
  SliderEmits,
  SliderOrientation,
  SliderProps,
  SliderSlideEndEvent,
  SliderValue,
} from "./slider-defs.js";
import { vSliderMotion } from "../lib/motion.js";

export type {
  SliderEmits,
  SliderOrientation,
  SliderProps,
  SliderSlideEndEvent,
  SliderValue,
};

defineOptions({
  name: "MwSlider",
  inheritAttrs: false,
});

const props = withDefaults(defineProps<SliderProps>(), {
  modelValue: 0,
  min: 0,
  max: 100,
  step: undefined,
  range: false,
  orientation: "horizontal",
  disabled: false,
  readonly: false,
  invalid: false,
  inputId: undefined,
  id: undefined,
  ariaLabel: undefined,
  ariaLabelledby: undefined,
  ariaDescribedby: undefined,
  showTicks: false,
});

const emit = defineEmits<SliderEmits>();

const attrs = useAttrs();
let emittedInCurrentTurn = false;

const rootRef = ref<HTMLElement | null>(null);
let activePointerId: number | null = null;
let activeHandle: 0 | 1 = 0;
let lastPointerValue: SliderValue | null = null;

function countDecimals(num: number): number {
  if (!Number.isFinite(num)) return 0;
  const str = String(num);
  const dotIdx = str.indexOf(".");
  return dotIdx === -1 ? 0 : str.length - dotIdx - 1;
}

function clamp(val: number): number {
  const minVal = props.min ?? 0;
  const maxVal = props.max ?? 100;
  if (!Number.isFinite(val)) return minVal;
  return Math.min(maxVal, Math.max(minVal, val));
}

const validStep = computed<number | null>(() =>
  props.step && props.step > 0 && Number.isFinite(props.step) ? props.step : null,
);

// 原生 input 的 step：显式刻度走吸附，否则 "any" 让拖动 1:1 跟手
const nativeStep = computed<number | "any">(() => validStep.value ?? "any");

const tickPositions = computed<number[]>(() => {
  const step = validStep.value;
  if (!props.showTicks || !step) return [];
  const minVal = props.min ?? 0;
  const maxVal = props.max ?? 100;
  const span = maxVal - minVal;
  if (span <= 0) return [toPercent(minVal)];
  const positions: number[] = [];
  for (let i = 0; i <= Math.floor(span / step); i += 1) {
    positions.push(toPercent(minVal + i * step));
  }
  const maxPercent = toPercent(maxVal);
  const lastTick = positions[positions.length - 1] ?? 0;
  if (Math.abs(lastTick - maxPercent) > 1e-6) positions.push(maxPercent);
  return positions;
});

function tickStyle(percent: number): CSSProperties {
  if (props.orientation === "vertical") {
    return { bottom: `${percent}%` };
  }
  return { left: `${percent}%` };
}

const singleValue = computed<number>(() => {
  if (Array.isArray(props.modelValue)) {
    return clamp(props.modelValue[0] ?? props.min);
  }
  return clamp(typeof props.modelValue === "number" ? props.modelValue : props.min);
});

const rangeValues = computed<[number, number]>(() => {
  if (Array.isArray(props.modelValue)) {
    const start = clamp(props.modelValue[0] ?? props.min);
    const end = clamp(props.modelValue[1] ?? props.max);
    return start <= end ? [start, end] : [end, start];
  }
  const val = clamp(typeof props.modelValue === "number" ? props.modelValue : props.min);
  return [props.min, val];
});

function toPercent(val: number): number {
  const span = (props.max ?? 100) - (props.min ?? 0);
  if (span <= 0) return 0;
  return Math.min(100, Math.max(0, ((clamp(val) - (props.min ?? 0)) / span) * 100));
}

const startPercent = computed<number>(() =>
  props.range ? toPercent(rangeValues.value[0]) : 0,
);

const endPercent = computed<number>(() =>
  props.range ? toPercent(rangeValues.value[1]) : toPercent(singleValue.value),
);

const rangeStyle = computed<CSSProperties>(() => {
  if (props.orientation === "vertical") {
    return {
      bottom: `${startPercent.value}%`,
      height: `${Math.max(0, endPercent.value - startPercent.value)}%`,
    };
  }
  return {
    left: `${startPercent.value}%`,
    width: `${Math.max(0, endPercent.value - startPercent.value)}%`,
  };
});

function handleStyle(percent: number): CSSProperties {
  if (props.orientation === "vertical") {
    return { bottom: `${percent}%` };
  }
  return { left: `${percent}%` };
}

const rootClass = computed(() => [
  "mw-slider",
  `mw-slider--${props.orientation}`,
  {
    "mw-slider--range": props.range,
    "mw-slider--disabled": props.disabled,
    "mw-slider--readonly": props.readonly,
    "mw-slider--invalid": props.invalid,
  },
  attrs.class,
]);

const controlAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

function computeNextValue(rawNumber: number, handleIndex: 0 | 1): SliderValue {
  const clamped = clamp(rawNumber);
  if (!props.range) {
    return clamped;
  }
  const [curStart, curEnd] = rangeValues.value;
  if (handleIndex === 0) {
    return [Math.min(clamped, curEnd), curEnd];
  }
  return [curStart, Math.max(clamped, curStart)];
}

function commitValue(nextValue: SliderValue, emitSlideEndEvent?: Event) {
  if (!emittedInCurrentTurn) {
    emittedInCurrentTurn = true;
    queueMicrotask(() => {
      emittedInCurrentTurn = false;
    });
    emit("update:modelValue", nextValue);
    emit("change", nextValue);
  }
  if (emitSlideEndEvent) {
    emit("slideend", { originalEvent: emitSlideEndEvent, value: nextValue });
  }
}

function onRangeInput(handleIndex: 0 | 1, event: Event) {
  if (props.disabled || props.readonly) return;
  const target = event.target as HTMLInputElement;
  const nextVal = computeNextValue(Number(target.value), handleIndex);
  commitValue(nextVal);
}

function onRangeChange(handleIndex: 0 | 1, event: Event) {
  if (props.disabled || props.readonly) return;
  const target = event.target as HTMLInputElement;
  const nextVal = computeNextValue(Number(target.value), handleIndex);
  commitValue(nextVal, event);
}

// 原生 range 是横向控件、只映射横坐标，竖向（vertical）拖动天然无效，且 range 双 input
// 重叠导致 start 手柄不可拖——指针交互必须收归根元素按轴取值，input 只留键盘/AT 面
function valueFromPointer(event: PointerEvent): number {
  const el = rootRef.value;
  const minVal = props.min ?? 0;
  const maxVal = props.max ?? 100;
  if (!el) return minVal;
  const rect = el.getBoundingClientRect();
  const span = props.orientation === "vertical" ? rect.bottom - rect.top : rect.right - rect.left;
  if (span <= 0) return minVal;
  const distance = props.orientation === "vertical"
    ? rect.bottom - event.clientY
    : event.clientX - rect.left;
  const ratio = Math.min(1, Math.max(0, distance / span));
  return minVal + ratio * (maxVal - minVal);
}

function nearestHandleIndex(raw: number): 0 | 1 {
  if (!props.range) return 0;
  const [start, end] = rangeValues.value;
  return Math.abs(raw - start) <= Math.abs(raw - end) ? 0 : 1;
}

function snapToStep(raw: number): number {
  const stepVal = validStep.value;
  if (!stepVal) return raw;
  const minVal = props.min ?? 0;
  const steps = Math.round((raw - minVal) / stepVal);
  const precision = Math.max(countDecimals(minVal), countDecimals(stepVal));
  const snapped = Number((minVal + steps * stepVal).toFixed(Math.min(20, precision)));
  return clamp(snapped);
}

function applyPointer(raw: number) {
  const snapped = snapToStep(raw);
  const nextVal = computeNextValue(snapped, props.range ? activeHandle : 0);
  lastPointerValue = nextVal;
  commitValue(nextVal);
}

function onPointerDown(event: PointerEvent) {
  if (props.disabled || props.readonly) return;
  if (event.pointerType === "mouse" && event.button !== 0) return;
  const el = rootRef.value;
  if (!el || activePointerId !== null) return;
  const raw = valueFromPointer(event);
  activeHandle = nearestHandleIndex(raw);
  activePointerId = event.pointerId;
  try {
    el.setPointerCapture(event.pointerId);
  } catch {
    // Pointer Capture 未实现的环境（测试 DOM）降级为元素内监听
  }
  const inputs = el.querySelectorAll<HTMLInputElement>('input[type="range"]');
  inputs[props.range ? activeHandle : 0]?.focus();
  event.preventDefault();
  applyPointer(raw);
}

function onPointerMove(event: PointerEvent) {
  if (activePointerId === null) return;
  applyPointer(valueFromPointer(event));
}

function onPointerUp(event: PointerEvent) {
  const el = rootRef.value;
  if (activePointerId === null || event.pointerId !== activePointerId) return;
  activePointerId = null;
  if (el?.hasPointerCapture?.(event.pointerId)) {
    try {
      el.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer Capture 未实现的环境（测试 DOM）降级为元素内监听
    }
  }
  if (lastPointerValue !== null) {
    emit("slideend", { originalEvent: event, value: lastPointerValue });
  }
  lastPointerValue = null;
}

function onKeydown(handleIndex: 0 | 1, event: KeyboardEvent) {
  if (props.disabled || props.readonly) return;
  const stepAmount = validStep.value ?? 1;
  const current = props.range ? rangeValues.value[handleIndex] : singleValue.value;
  const precision = Math.max(countDecimals(current), countDecimals(stepAmount));

  let targetVal: number | null = null;
  if (event.key === "ArrowRight" || event.key === "ArrowUp") {
    event.preventDefault();
    targetVal = Number((current + stepAmount).toFixed(Math.min(20, precision)));
  } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
    event.preventDefault();
    targetVal = Number((current - stepAmount).toFixed(Math.min(20, precision)));
  } else if (event.key === "PageUp") {
    event.preventDefault();
    targetVal = Number((current + stepAmount * 10).toFixed(Math.min(20, precision)));
  } else if (event.key === "PageDown") {
    event.preventDefault();
    targetVal = Number((current - stepAmount * 10).toFixed(Math.min(20, precision)));
  } else if (event.key === "Home") {
    event.preventDefault();
    targetVal = props.min ?? 0;
  } else if (event.key === "End") {
    event.preventDefault();
    targetVal = props.max ?? 100;
  }

  if (targetVal !== null) {
    const nextVal = computeNextValue(targetVal, handleIndex);
    commitValue(nextVal, event);
  }
}
</script>

<template>
  <div
    ref="rootRef"
    v-slider-motion="{
      fraction: endPercent / 100,
      startFraction: startPercent / 100,
      range,
      orientation,
      enabled: !disabled && !readonly,
      ticks: tickPositions,
    }"
    :class="rootClass"
    :style="($attrs.style as CSSProperties)"
    :data-orientation="orientation"
    :data-disabled="disabled ? '' : undefined"
    :data-readonly="readonly ? '' : undefined"
    :data-invalid="invalid ? '' : undefined"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <div class="mw-slider__track">
      <div class="mw-slider__range" :style="rangeStyle" />
    </div>

    <div v-if="tickPositions.length > 0" class="mw-slider__ticks" aria-hidden="true">
      <span
        v-for="(percent, index) in tickPositions"
        :key="index"
        class="mw-slider__tick"
        :style="tickStyle(percent)"
      />
    </div>

    <template v-if="range">
      <input
        v-bind="controlAttrs"
        type="range"
        class="mw-slider__input mw-slider__input--start"
        :id="inputId ?? id"
        :min="min"
        :max="max"
        :step="nativeStep"
        :value="rangeValues[0]"
        :disabled="disabled"
        :aria-orientation="orientation"
        :aria-valuemin="min"
        :aria-valuemax="rangeValues[1]"
        :aria-valuenow="rangeValues[0]"
        :aria-label="ariaLabel ?? (attrs['aria-label'] as string | undefined)"
        :aria-labelledby="ariaLabelledby ?? (attrs['aria-labelledby'] as string | undefined)"
        :aria-describedby="ariaDescribedby ?? (attrs['aria-describedby'] as string | undefined)"
        :aria-invalid="invalid || undefined"
        :aria-readonly="readonly || undefined"
        :data-disabled="disabled ? '' : undefined"
        :data-readonly="readonly ? '' : undefined"
        :data-invalid="invalid ? '' : undefined"
        @input="onRangeInput(0, $event)"
        @change="onRangeChange(0, $event)"
        @keydown="onKeydown(0, $event)"
      />
      <input
        type="range"
        class="mw-slider__input mw-slider__input--end"
        :min="min"
        :max="max"
        :step="nativeStep"
        :value="rangeValues[1]"
        :disabled="disabled"
        :aria-orientation="orientation"
        :aria-valuemin="rangeValues[0]"
        :aria-valuemax="max"
        :aria-valuenow="rangeValues[1]"
        :aria-label="ariaLabel ?? (attrs['aria-label'] as string | undefined)"
        :aria-labelledby="ariaLabelledby ?? (attrs['aria-labelledby'] as string | undefined)"
        :aria-describedby="ariaDescribedby ?? (attrs['aria-describedby'] as string | undefined)"
        :aria-invalid="invalid || undefined"
        :aria-readonly="readonly || undefined"
        :data-disabled="disabled ? '' : undefined"
        :data-readonly="readonly ? '' : undefined"
        :data-invalid="invalid ? '' : undefined"
        @input="onRangeInput(1, $event)"
        @change="onRangeChange(1, $event)"
        @keydown="onKeydown(1, $event)"
      />
      <span
        class="mw-slider__handle"
        :style="handleStyle(startPercent)"
        aria-hidden="true"
      />
      <span
        class="mw-slider__handle"
        :style="handleStyle(endPercent)"
        aria-hidden="true"
      />
    </template>

    <template v-else>
      <input
        v-bind="controlAttrs"
        type="range"
        class="mw-slider__input"
        :id="inputId ?? id"
        :min="min"
        :max="max"
        :step="nativeStep"
        :value="singleValue"
        :disabled="disabled"
        :aria-orientation="orientation"
        :aria-valuemin="min"
        :aria-valuemax="max"
        :aria-valuenow="singleValue"
        :aria-label="ariaLabel ?? (attrs['aria-label'] as string | undefined)"
        :aria-labelledby="ariaLabelledby ?? (attrs['aria-labelledby'] as string | undefined)"
        :aria-describedby="ariaDescribedby ?? (attrs['aria-describedby'] as string | undefined)"
        :aria-invalid="invalid || undefined"
        :aria-readonly="readonly || undefined"
        :data-disabled="disabled ? '' : undefined"
        :data-readonly="readonly ? '' : undefined"
        :data-invalid="invalid ? '' : undefined"
        @input="onRangeInput(0, $event)"
        @change="onRangeChange(0, $event)"
        @keydown="onKeydown(0, $event)"
      />
      <span
        class="mw-slider__handle"
        :style="handleStyle(endPercent)"
        aria-hidden="true"
      />
    </template>
  </div>
</template>
