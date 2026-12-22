/**
 * MangoWrite UI · Batch A 微透镜控件绑定器（Switch / Slider / Checkbox / Radio）
 *
 * Vue 与 React 共同复用同一套物理状态机与绘制函数，确保跨框架 1:1 光学与交互手感一致。
 */
import {
  SLIDER_LENS_OPTICS,
  SWITCH_FLICK,
  computePressedLens,
  resolveSwitchRelease,
  scaleLensOptics,
  stepSliderStretch,
  type SwitchTrailSample,
} from "../headless/lens-core.js";
import {
  clamp,
  lerp,
  MOTION_RAIL,
  MOTION_SPRINGS,
  stepSpring,
  type Spring,
} from "../headless/motion-core.js";
import { getFrostConfig } from "./frost-controller.js";
import { bindLensCanvas, type LensViewHandle, type ResolvedLensTokens } from "./lens-engine.js";
import { detectRecentInputSource } from "./motion-runtime.js";

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(w, 0), Math.max(h, 0), rr);
}

function drawPillTrack(
  ctx: CanvasRenderingContext2D,
  o: {
    x: number;
    y: number;
    length: number;
    height: number;
    fillStart?: number;
    fillEnd: number;
    track: string;
    accent: string;
    fillOpacity?: number;
  },
) {
  const { x, y, length, height, fillEnd } = o;
  drawRoundRect(ctx, x, y - height / 2, length, height, height / 2);
  ctx.fillStyle = o.track;
  ctx.fill();

  const alpha = o.fillOpacity ?? 1;
  const start = clamp(o.fillStart ?? x, x, x + length);
  if (fillEnd <= start || alpha <= 0.004) return;
  const span = Math.max(fillEnd - start, height);
  const clampedStart = Math.min(start, x + length - span);
  const clampedEnd = Math.min(x + length, clampedStart + span);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  drawRoundRect(ctx, clampedStart, y - height / 2, clampedEnd - clampedStart, height, height / 2);
  ctx.fillStyle = o.accent;
  ctx.fill();
  ctx.restore();
}

function drawVerticalPillTrack(
  ctx: CanvasRenderingContext2D,
  o: {
    x: number;
    y: number;
    width: number;
    length: number;
    fillTop: number;
    fillBottom: number;
    track: string;
    accent: string;
    fillOpacity?: number;
  },
) {
  const { x, y, width, length, fillTop, fillBottom } = o;
  drawRoundRect(ctx, x - width / 2, y, width, length, width / 2);
  ctx.fillStyle = o.track;
  ctx.fill();

  const alpha = o.fillOpacity ?? 1;
  const top = clamp(fillTop, y, y + length);
  const bottom = clamp(fillBottom, y, y + length);
  if (bottom <= top || alpha <= 0.004) return;
  const span = Math.max(bottom - top, width);
  const clampedTop = Math.min(top, y + length - span);
  const clampedBottom = Math.min(y + length, clampedTop + span);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  drawRoundRect(ctx, x - width / 2, clampedTop, width, clampedBottom - clampedTop, width / 2);
  ctx.fillStyle = o.accent;
  ctx.fill();
  ctx.restore();
}

/* ── 1. ToggleSwitch 微透镜 + 拖拽 / 甩动惯性 ────────────────────────────────── */

const SW_TRACK = { w: 137, h: 60 };
const SW_KNOB = { w: 81, h: 51 };
const SW_PAD = (SW_TRACK.h - SW_KNOB.h) / 2;
const SW_TRAVEL = SW_TRACK.w - SW_KNOB.w - SW_PAD * 2;
const SW_MARGIN = { x: 46, top: 34, bottom: 80 };
const SW_LENS_SCALE = 1.55;
const SW_REFRACTION = 26;
const SW_KNOB_BOUNCE = 0.3;

export interface SwitchLensHandle {
  setChecked: (checked: boolean) => void;
  setDisabled: (disabled: boolean) => void;
  destroy: () => void;
}

export interface SwitchLensOptions {
  initialChecked: boolean;
  disabled?: boolean;
  onToggle?: (nextChecked: boolean) => void;
}

export function attachSwitchLens(
  rootEl: HTMLElement,
  options: SwitchLensOptions,
): SwitchLensHandle {
  let checked = options.initialChecked;
  let disabled = Boolean(options.disabled);
  const pos: Spring = { x: checked ? 1 : 0, v: 0 };
  const press: Spring = { x: 0, v: 0 };
  let pressed = false;
  let dragPos: number | null = null;
  let suppressNextClick = false;
  let suppressTimer: ReturnType<typeof setTimeout> | null = null;
  let drag: {
    id: number;
    startX: number;
    startY: number;
    startPos: number;
    moved: boolean;
    captured: boolean;
    trail: SwitchTrailSample[];
  } | null = null;

  const measure = () => {
    const w = rootEl.offsetWidth || 52;
    const h = rootEl.offsetHeight || 24;
    const unit = h / SW_TRACK.h;
    return { w, h, unit };
  };

  const canvasHandle: LensViewHandle = bindLensCanvas(
    rootEl,
    () => {
      const { w, h, unit } = measure();
      const padX = Math.ceil(SW_MARGIN.x * unit);
      const padTop = Math.ceil(SW_MARGIN.top * unit);
      const padBottom = Math.ceil(SW_MARGIN.bottom * unit);
      const marginXU = padX / Math.max(unit, 0.01);
      const marginTopU = padTop / Math.max(unit, 0.01);
      const trackLenU = w / Math.max(unit, 0.01);
      const travelU = Math.max(trackLenU - SW_KNOB.w - SW_PAD * 2, 1);
      return {
        width: w + padX * 2,
        height: h + padTop + padBottom,
        unit,
        offsetX: -padX - rootEl.clientLeft,
        offsetY: -padTop - rootEl.clientTop,
        cursorLight: true,
        step(dt, reduced) {
          const target = dragPos ?? (checked ? 1 : 0);
          if (reduced) {
            pos.x = target;
            pos.v = 0;
            press.x = pressed ? 1 : 0;
            press.v = 0;
            return false;
          }
          const travelling = dragPos === null && Math.abs(pos.x - target) > 0.08;
          const a =
            dragPos !== null
              ? stepSpring(pos, target, { omega: 40, zeta: 1 }, dt)
              : stepSpring(pos, target, { omega: 15, zeta: 1 - SW_KNOB_BOUNCE }, dt);
          const pressTarget = pressed || travelling ? 1 : 0;
          const pressCfg = pressTarget > 0 ? MOTION_SPRINGS.press : { omega: 18, zeta: 0.86 };
          const b = stepSpring(press, pressTarget, pressCfg, dt);
          return a || b;
        },
        draw(bg, _fg, tokens) {
          const fillAlpha = clamp(pos.x, 0, 1);
          drawPillTrack(bg, {
            x: padX,
            y: padTop + h / 2,
            length: w,
            height: h,
            fillEnd: padX + w,
            track: tokens.trackCss,
            accent: tokens.accentSolidCss,
            fillOpacity: fillAlpha,
          });
          if (tokens.invalid && fillAlpha < 0.99) {
            bg.save();
            bg.globalAlpha = 1 - fillAlpha;
            drawRoundRect(bg, padX + 0.5, padTop + 0.5, w - 1, h - 1, Math.max(0, h / 2 - 0.5));
            bg.lineWidth = 1.25;
            bg.strokeStyle = tokens.accentSolidCss;
            bg.stroke();
            bg.restore();
          }
          const k = (SW_KNOB.h * SW_LENS_SCALE) / 120;
          const optics = {
            ...scaleLensOptics(SLIDER_LENS_OPTICS, k),
            refraction: SW_REFRACTION,
            cornerRadius: 999,
          };
          const pc = clamp(press.x, 0, 1);
          const lens = computePressedLens(
            press.x,
            SW_KNOB,
            { w: SW_KNOB.w * SW_LENS_SCALE, h: SW_KNOB.h * SW_LENS_SCALE },
            0.9,
            optics,
          );
          return {
            ...lens,
            shadowOpacity: optics.shadowOpacity * lerp(0.72, 1, pc),
            topBase: 0,
            bezelShine: lerp(tokens.dark ? 0.34 : 0.44, 0.56, pc),
            rimBorderAlpha: tokens.dark ? 0.28 : 0.36,
            rimBorderRgb: [1, 1, 1],
            rimBorderWidth: 0.75,
            x: marginXU + SW_PAD + SW_KNOB.w / 2 + pos.x * travelU,
            y: marginTopU + SW_TRACK.h / 2,
            stretchX: 1,
            stretchY: 1,
            shiftX: 0,
          };
        },
      };
    },
    {
      onDetach: () => {
        drag = null;
        dragPos = null;
        pressed = false;
      },
    },
  );

  const ac = new AbortController();
  const win = rootEl.ownerDocument.defaultView;
  const localPos = (e: PointerEvent) => {
    const r = rootEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  rootEl.addEventListener(
    "pointerdown",
    (e) => {
      if (disabled || e.button !== 0 || drag) return;
      if (getFrostConfig().resolvedTier !== "liquid") return;
      if (suppressTimer) {
        clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      suppressNextClick = false;
      pressed = true;
      const p = localPos(e);
      drag = {
        id: e.pointerId,
        startX: p.x,
        startY: p.y,
        startPos: checked ? 1 : 0,
        moved: false,
        captured: false,
        trail: [{ x: p.x, t: e.timeStamp }],
      };
      canvasHandle.invalidate();
    },
    { signal: ac.signal },
  );

  const onMove = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = localPos(e);
    drag.trail.push({ x: p.x, t: e.timeStamp });
    while (drag.trail.length > 2 && e.timeStamp - drag.trail[0]!.t > SWITCH_FLICK.windowMs) {
      drag.trail.shift();
    }
    const dx = p.x - drag.startX;
    const dy = p.y - drag.startY;
    if (!drag.moved) {
      if (Math.abs(dy) >= SWITCH_FLICK.dragThresholdPx && Math.abs(dy) > Math.abs(dx)) {
        // 纵向滚动意图：立刻释放手势，避免阻断触屏列表滚动或误切开关
        drag = null;
        dragPos = null;
        pressed = false;
        canvasHandle.invalidate();
        return;
      }
      if (Math.abs(dx) < SWITCH_FLICK.dragThresholdPx) return;
      drag.moved = true;
      try {
        rootEl.setPointerCapture(e.pointerId);
        drag.captured = true;
      } catch {
        // 测试 DOM 未实现 Pointer Capture 时降级
      }
    }
    const { w, unit } = measure();
    const travelPx = Math.max(w - (SW_KNOB.w + SW_PAD * 2) * unit, SW_TRAVEL * unit, 1);
    dragPos = clamp(drag.startPos + dx / travelPx, 0, 1);
    canvasHandle.invalidate();
  };

  const finishDrag = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    pressed = false;
    if (d.captured && rootEl.hasPointerCapture?.(e.pointerId)) {
      try {
        rootEl.releasePointerCapture(e.pointerId);
      } catch {
        // 忽略释放异常
      }
    }
    if (e.type === "pointercancel") {
      dragPos = null;
      canvasHandle.invalidate();
      return;
    }
    // 只有真正发生横向拖拽/甩动时由微透镜接管切换并拦截本次 click，轻点完全交给原生 click / Reka / Radix
    if (d.moved) {
      const next = resolveSwitchRelease({
        currentOn: checked,
        moved: true,
        dragPos,
        endX: localPos(e).x,
        endTime: e.timeStamp,
        trail: d.trail,
      });
      dragPos = null;
      suppressNextClick = true;
      if (suppressTimer) clearTimeout(suppressTimer);
      // pointerup 后浏览器在下一宏任务派发 click，必须跨宏任务窗口拦截，避免被 Reka/Radix 反切回原态
      suppressTimer = setTimeout(() => {
        suppressNextClick = false;
        suppressTimer = null;
      }, 60);
      if (next !== checked) {
        options.onToggle?.(next);
      }
      canvasHandle.invalidate();
      return;
    }
    dragPos = null;
    canvasHandle.invalidate();
  };

  const onBlur = () => {
    if (!drag && !pressed) return;
    drag = null;
    dragPos = null;
    pressed = false;
    canvasHandle.invalidate();
  };

  win?.addEventListener("pointermove", onMove, { signal: ac.signal });
  win?.addEventListener("pointerup", finishDrag, { signal: ac.signal });
  win?.addEventListener("pointercancel", finishDrag, { signal: ac.signal });
  win?.addEventListener("blur", onBlur, { signal: ac.signal });
  rootEl.addEventListener(
    "click",
    (e) => {
      if (!suppressNextClick) return;
      suppressNextClick = false;
      if (suppressTimer) {
        clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true, signal: ac.signal },
  );

  return {
    setChecked: (next) => {
      if (next === checked) return;
      checked = next;
      canvasHandle.pulseLight();
      canvasHandle.invalidate();
    },
    setDisabled: (next) => {
      disabled = next;
      if (disabled) {
        pressed = false;
        drag = null;
        dragPos = null;
      }
      canvasHandle.invalidate();
    },
    destroy: () => {
      if (suppressTimer) {
        clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      ac.abort();
      canvasHandle.destroy();
    },
  };
}

/* ── 2. Slider 微透镜 + 速度挤压拉伸（水平/纵向 · 单/双手柄） ──────────────────── */

const SL_TRACK = 32;
const SL_REST = { w: 120, h: 64 };
const SL_HELD = { w: 204, h: 104 };
const SL_V_REST = { w: 72, h: 112 };
const SL_V_HELD = { w: 108, h: 168 };
const SL_PRESS_LEAD = 16;
const SL_MARGIN = { x: 56, top: 56, bottom: 132 };
const SL_MARGIN_V = { x: 88, top: 56, bottom: 96 };

export type SliderLensOrientation = "horizontal" | "vertical";

export interface SliderLensHandle {
  setFraction: (fraction: number, startFraction?: number) => void;
  setMode: (mode: { range?: boolean; orientation?: SliderLensOrientation }) => void;
  setEnabled: (enabled: boolean) => void;
  setTicks: (ticks: readonly number[]) => void;
  destroy: () => void;
}

export interface SliderLensOptions {
  initialFraction: number;
  initialStartFraction?: number;
  range?: boolean;
  orientation?: SliderLensOrientation;
  enabled: boolean;
  ticks?: readonly number[];
}

export function attachSliderLens(
  rootEl: HTMLElement,
  options: SliderLensOptions,
): SliderLensHandle {
  let endFraction = clamp(options.initialFraction, 0, 1);
  let startFraction = clamp(options.initialStartFraction ?? 0, 0, 1);
  let isRange = Boolean(options.range);
  let orientation: SliderLensOrientation = options.orientation ?? "horizontal";
  let enabled = options.enabled;
  let ticks: readonly number[] = options.ticks ?? [];

  const endVal: Spring = { x: endFraction, v: 0 };
  const endPress: Spring = { x: 0, v: 0 };
  let endStretch = 0;

  const startVal: Spring = { x: startFraction, v: 0 };
  const startPress: Spring = { x: 0, v: 0 };
  let startStretch = 0;

  let pressedHandle: 0 | 1 | null = null;
  let endCanvas: LensViewHandle | null = null;
  let startCanvas: LensViewHandle | null = null;

  const isDomVisualHidden = () => {
    const view = rootEl.ownerDocument.defaultView;
    if (!view) return false;
    const trackEl = rootEl.querySelector<HTMLElement>(".mw-slider__track");
    const handleEl = rootEl.querySelector<HTMLElement>(".mw-slider__handle");
    for (const el of [trackEl, handleEl]) {
      if (!el) continue;
      const st = view.getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden") return true;
    }
    return false;
  };

  const measureLayout = () => {
    const trackEl = rootEl.querySelector<HTMLElement>(".mw-slider__track");
    const vertical = orientation === "vertical";
    const areaW = Math.max(rootEl.offsetWidth || (vertical ? 32 : 160), 24);
    const areaH = Math.max(rootEl.offsetHeight || (vertical ? 168 : 32), 24);
    const thickness = Math.max((vertical ? trackEl?.offsetWidth : trackEl?.offsetHeight) || 8, 6);
    const unit = thickness / SL_TRACK;
    if (vertical) {
      const padX = Math.ceil(SL_MARGIN_V.x * unit);
      const padTop = Math.ceil(SL_MARGIN_V.top * unit);
      const padBottom = Math.ceil(SL_MARGIN_V.bottom * unit);
      return {
        vertical: true as const,
        areaW,
        areaH,
        thickness,
        unit,
        padX,
        padTop,
        padBottom,
        width: padX * 2,
        height: areaH + padTop + padBottom,
        offsetX: Math.round(areaW / 2) - padX - rootEl.clientLeft,
        offsetY: -padTop - rootEl.clientTop,
        lengthU: Math.max(areaH / unit, 1),
      };
    }
    const padX = Math.ceil(SL_MARGIN.x * unit);
    const padTop = Math.ceil(SL_MARGIN.top * unit);
    const padBottom = Math.ceil(SL_MARGIN.bottom * unit);
    return {
      vertical: false as const,
      areaW,
      areaH,
      thickness,
      unit,
      padX,
      padTop,
      padBottom,
      width: areaW + padX * 2,
      height: padTop + padBottom,
      offsetX: -padX - rootEl.clientLeft,
      offsetY: Math.round(areaH / 2) - padTop - rootEl.clientTop,
      lengthU: Math.max(areaW / unit, 1),
    };
  };

  const drawTrackAndTicks = (
    bg: CanvasRenderingContext2D,
    layout: ReturnType<typeof measureLayout>,
    tokens: ResolvedLensTokens,
  ) => {
    const dotR = Math.max(1.5, layout.thickness * 0.2);
    if (layout.vertical) {
      const tx = layout.padX;
      const ty = layout.padTop;
      drawVerticalPillTrack(bg, {
        x: tx,
        y: ty,
        width: layout.thickness,
        length: layout.areaH,
        fillTop: ty + (1 - endVal.x) * layout.areaH,
        fillBottom: ty + (1 - (isRange ? startVal.x : 0)) * layout.areaH,
        track: tokens.sliderTrackCss,
        accent: tokens.accentCss,
      });
      if (ticks.length > 0) {
        bg.save();
        bg.fillStyle = tokens.borderCss;
        for (const pct of ticks) {
          bg.beginPath();
          bg.arc(tx, ty + (1 - pct / 100) * layout.areaH, dotR, 0, Math.PI * 2);
          bg.fill();
        }
        bg.restore();
      }
      return;
    }

    const tx = layout.padX;
    const ty = layout.padTop;
    drawPillTrack(bg, {
      x: tx,
      y: ty,
      length: layout.areaW,
      height: layout.thickness,
      fillStart: tx + (isRange ? startVal.x * layout.areaW : 0),
      fillEnd: tx + endVal.x * layout.areaW,
      track: tokens.sliderTrackCss,
      accent: tokens.accentCss,
    });
    if (ticks.length > 0) {
      bg.save();
      bg.fillStyle = tokens.borderCss;
      for (const pct of ticks) {
        bg.beginPath();
        bg.arc(tx + (pct / 100) * layout.areaW, ty, dotR, 0, Math.PI * 2);
        bg.fill();
      }
      bg.restore();
    }
  };

  const buildHandleLens = (
    which: 0 | 1,
    layout: ReturnType<typeof measureLayout>,
    tokens: ResolvedLensTokens,
  ) => {
    const valSpring = which === 0 ? startVal : endVal;
    const pressSpring = which === 0 ? startPress : endPress;
    const stretch = which === 0 ? startStretch : endStretch;
    const marginXU = layout.padX / Math.max(layout.unit, 0.01);
    const marginTopU = layout.padTop / Math.max(layout.unit, 0.01);
    const pc = clamp(pressSpring.x, 0, 1);

    if (layout.vertical) {
      const scale = SL_V_HELD.w / 120;
      const optics = scaleLensOptics(SLIDER_LENS_OPTICS, scale);
      const lens = computePressedLens(pressSpring.x, SL_V_REST, SL_V_HELD, 0.9, optics);
      const inset = lens.hy * (1 - 0.44 * pc);
      const cy = clamp(
        (1 - valSpring.x) * layout.lengthU,
        inset,
        Math.max(inset, layout.lengthU - inset),
      );
      return {
        ...lens,
        shadowOpacity: optics.shadowOpacity * lerp(0.74, 1, pc),
        topBase: 0,
        bezelShine: lerp(tokens.dark ? 0.34 : 0.44, 0.56, pc),
        rimBorderAlpha: tokens.dark ? 0.28 : 0.36,
        rimBorderRgb: [1, 1, 1] as [number, number, number],
        rimBorderWidth: 0.75,
        fgAlpha: which === 0 ? 0 : undefined,
        x: marginXU,
        y: marginTopU + cy,
        stretchX: 1 - Math.abs(stretch) * 0.45,
        stretchY: 1 + Math.abs(stretch),
        shiftX: 0,
        shiftY: stretch * 60,
      };
    }

    const scale = SL_HELD.h / 120;
    const optics = scaleLensOptics(SLIDER_LENS_OPTICS, scale);
    const lens = computePressedLens(pressSpring.x, SL_REST, SL_HELD, 0.9, optics);
    const inset = lens.hx * (1 - 0.44 * pc);
    const lead = isRange ? 0 : SL_PRESS_LEAD * scale * pc;
    const cx = clamp(
      valSpring.x * layout.lengthU - lead,
      inset,
      Math.max(inset, layout.lengthU - inset),
    );
    return {
      ...lens,
      shadowOpacity: optics.shadowOpacity * lerp(0.74, 1, pc),
      topBase: 0,
      bezelShine: lerp(tokens.dark ? 0.34 : 0.44, 0.56, pc),
      rimBorderAlpha: tokens.dark ? 0.28 : 0.36,
      rimBorderRgb: [1, 1, 1] as [number, number, number],
      rimBorderWidth: 0.75,
      fgAlpha: which === 0 ? 0 : undefined,
      x: marginXU + cx,
      y: marginTopU,
      stretchX: 1 + Math.abs(stretch),
      stretchY: 1 - Math.abs(stretch) * 0.45,
      shiftX: stretch * -60,
      shiftY: 0,
    };
  };

  const unmountStartCanvas = () => {
    startCanvas?.destroy();
    startCanvas = null;
  };

  const mountStartCanvas = () => {
    if (startCanvas || !enabled || !isRange || isDomVisualHidden()) return;
    startCanvas = bindLensCanvas(
      rootEl,
      () => {
        const layout = measureLayout();
        return {
          width: layout.width,
          height: layout.height,
          unit: layout.unit,
          offsetX: layout.offsetX,
          offsetY: layout.offsetY,
          // 左端透镜只输出自身 SDF（lensOnly），必须始终位于承载轨道的 endCanvas 之上
          zIndex: 3,
          fgUnderLens: 2,
          cursorLight: true,
          step(dt, reduced) {
            const pressTarget = pressedHandle === 0 ? 1 : 0;
            if (reduced) {
              startVal.x = startFraction;
              startVal.v = 0;
              startPress.x = pressTarget;
              startPress.v = 0;
              startStretch = 0;
              return false;
            }
            const moving = stepSpring(startVal, startFraction, { omega: 30, zeta: 1 }, dt);
            const speed = startVal.v * layout.lengthU;
            startStretch = stepSliderStretch(startStretch, speed, dt, 3);
            const pressCfg = pressTarget > 0 ? MOTION_SPRINGS.press : { omega: 18, zeta: 0.86 };
            const pressing = stepSpring(startPress, pressTarget, pressCfg, dt);
            if (moving) endCanvas?.invalidate();
            return moving || pressing || Math.abs(startStretch) > 1e-4;
          },
          draw(bg, _fg, tokens) {
            drawTrackAndTicks(bg, layout, tokens);
            return buildHandleLens(0, layout, tokens);
          },
        };
      },
      { manageReady: false },
    );
  };

  const mountCanvas = () => {
    if (!enabled || isDomVisualHidden()) return;
    if (!endCanvas) {
      endCanvas = bindLensCanvas(rootEl, () => {
        const layout = measureLayout();
        return {
          width: layout.width,
          height: layout.height,
          unit: layout.unit,
          offsetX: layout.offsetX,
          offsetY: layout.offsetY,
          zIndex: 2,
          cursorLight: true,
          step(dt, reduced) {
            const pressTarget = pressedHandle === 1 ? 1 : 0;
            if (reduced) {
              endVal.x = endFraction;
              endVal.v = 0;
              endPress.x = pressTarget;
              endPress.v = 0;
              endStretch = 0;
              return false;
            }
            const moving = stepSpring(endVal, endFraction, { omega: 30, zeta: 1 }, dt);
            const speed = endVal.v * layout.lengthU;
            endStretch = stepSliderStretch(endStretch, speed, dt, 3);
            const pressCfg = pressTarget > 0 ? MOTION_SPRINGS.press : { omega: 18, zeta: 0.86 };
            const pressing = stepSpring(endPress, pressTarget, pressCfg, dt);
            if (moving && isRange) startCanvas?.invalidate();
            return moving || pressing || Math.abs(endStretch) > 1e-4;
          },
          draw(bg, _fg, tokens) {
            drawTrackAndTicks(bg, layout, tokens);
            return buildHandleLens(1, layout, tokens);
          },
        };
      });
    }
    if (isRange) mountStartCanvas();
    else unmountStartCanvas();
  };

  const unmountCanvas = () => {
    unmountStartCanvas();
    endCanvas?.destroy();
    endCanvas = null;
  };

  const invalidateAll = () => {
    endCanvas?.invalidate();
    startCanvas?.invalidate();
  };

  if (enabled) mountCanvas();

  const ac = new AbortController();
  const win = rootEl.ownerDocument.defaultView;
  rootEl.addEventListener(
    "pointerdown",
    (e) => {
      if (!enabled || e.button !== 0 || rootEl.hasAttribute("data-disabled") || rootEl.hasAttribute("data-readonly")) {
        return;
      }
      if (isRange) {
        const rect = rootEl.getBoundingClientRect();
        const span = orientation === "vertical" ? rect.bottom - rect.top : rect.right - rect.left;
        const dist = orientation === "vertical" ? rect.bottom - e.clientY : e.clientX - rect.left;
        const ratio = span > 0 ? clamp(dist / span, 0, 1) : 0;
        pressedHandle =
          Math.abs(ratio - startFraction) <= Math.abs(ratio - endFraction) ? 0 : 1;
      } else {
        pressedHandle = 1;
      }
      invalidateAll();
    },
    { passive: true, signal: ac.signal },
  );
  const onRelease = () => {
    if (pressedHandle === null) return;
    pressedHandle = null;
    invalidateAll();
  };
  win?.addEventListener("pointerup", onRelease, { passive: true, signal: ac.signal });
  win?.addEventListener("pointercancel", onRelease, { passive: true, signal: ac.signal });
  win?.addEventListener("blur", onRelease, { signal: ac.signal });

  return {
    setFraction: (nextEnd, nextStart) => {
      const clampedEnd = clamp(nextEnd, 0, 1);
      const clampedStart =
        nextStart === undefined ? startFraction : clamp(nextStart, 0, 1);
      if (
        Math.abs(clampedEnd - endFraction) < 1e-6 &&
        Math.abs(clampedStart - startFraction) < 1e-6
      ) {
        return;
      }
      endFraction = clampedEnd;
      startFraction = clampedStart;
      invalidateAll();
    },
    setMode: (mode) => {
      const nextRange = mode.range === undefined ? isRange : Boolean(mode.range);
      const nextOrientation = mode.orientation ?? orientation;
      if (nextRange === isRange && nextOrientation === orientation) return;
      isRange = nextRange;
      orientation = nextOrientation;
      if (enabled) {
        if (isRange) mountStartCanvas();
        else unmountStartCanvas();
      }
      invalidateAll();
    },
    setEnabled: (next) => {
      if (next === enabled) return;
      enabled = next;
      if (enabled) mountCanvas();
      else {
        pressedHandle = null;
        unmountCanvas();
      }
    },
    setTicks: (next) => {
      ticks = next;
      invalidateAll();
    },
    destroy: () => {
      ac.abort();
      unmountCanvas();
    },
  };
}

/* ── 3 & 4. Checkbox / RadioButton 一体化微透镜玻璃体（共享底座） ──────────────── */

const CAP_BOX = 100;
const CAP_MARGIN = { x: 36, top: 36, bottom: 84 };
const CAP_SWELL = 1.14;
const CAP_LENS_OPTICS = {
  ...SLIDER_LENS_OPTICS,
  refraction: 20,
  restRefraction: 7,
  bevelWidth: 36,
  magnification: 0.06,
  dispersion: 0.06,
  blurCenter: 0,
  blurEdge: 0.6,
  rimIntensity: 0.52,
  topReflection: 0.14,
  // 小尺寸（14–18px）必须极克制内暗影，杜绝灰环/分层感
  innerShading: 0.015,
  causticStrength: 0.06,
  shadowOpacity: 0.08,
  shadowSoftness: 24,
  shadowOffset: 12,
};

export type CapLensKind = "checkbox" | "radio";
export type CapCheckState = "unchecked" | "checked" | "indeterminate";

export interface CapLensHandle {
  setState: (state: CapCheckState) => void;
  setDisabled: (disabled: boolean) => void;
  destroy: () => void;
}

export interface CapLensOptions {
  kind: CapLensKind;
  initialState: CapCheckState;
  disabled?: boolean;
}

function drawCapMark(
  kind: CapLensKind,
  state: CapCheckState,
  ctx: CanvasRenderingContext2D,
  progress: number,
  cx: number,
  cy: number,
  box: number,
  tokens: ResolvedLensTokens,
) {
  if (progress <= 0.02) return;
  ctx.save();
  if (kind === "radio") {
    const r = box * 0.23 * clamp(progress, 0, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = tokens.onAccentCss;
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.strokeStyle = tokens.onAccentCss;
  ctx.lineWidth = Math.max(1.5, box * 0.125);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (state === "indeterminate") {
    const half = box * 0.25 * clamp(progress, 0, 1);
    ctx.beginPath();
    ctx.moveTo(cx - half, cy);
    ctx.lineTo(cx + half, cy);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // 对勾按弹簧进度一笔描出（lineDashOffset）
  const p0: [number, number] = [cx - 0.25 * box, cy + 0.02 * box];
  const p1: [number, number] = [cx - 0.06 * box, cy + 0.2 * box];
  const p2: [number, number] = [cx + 0.27 * box, cy - 0.19 * box];
  const total =
    Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  ctx.setLineDash([total, total]);
  ctx.lineDashOffset = total * (1 - clamp(progress, 0, 1));
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.lineTo(p1[0], p1[1]);
  ctx.lineTo(p2[0], p2[1]);
  ctx.stroke();
  ctx.restore();
}

export function attachCapLens(rootEl: HTMLElement, options: CapLensOptions): CapLensHandle {
  let state: CapCheckState = options.initialState;
  let lastActiveState: "checked" | "indeterminate" =
    state === "indeterminate" ? "indeterminate" : "checked";
  let disabled = Boolean(options.disabled);
  const fill: Spring = { x: state !== "unchecked" ? 1 : 0, v: 0 };
  const press: Spring = { x: 0, v: 0 };
  let pressed = false;
  const radiusU = options.kind === "radio" ? CAP_BOX / 2 : 26;

  const canvasHandle = bindLensCanvas(rootEl, () => {
    const box = Math.max(rootEl.offsetWidth || 16, 12);
    const unit = box / CAP_BOX;
    const padX = Math.ceil(CAP_MARGIN.x * unit);
    const padTop = Math.ceil(CAP_MARGIN.top * unit);
    const padBottom = Math.ceil(CAP_MARGIN.bottom * unit);
    const marginXU = padX / Math.max(unit, 0.01);
    const marginTopU = padTop / Math.max(unit, 0.01);
    return {
      width: box + padX * 2,
      height: box + padTop + padBottom,
      unit,
      offsetX: -padX - rootEl.clientLeft,
      offsetY: -padTop - rootEl.clientTop,
      cursorLight: true,
      step(dt, reduced) {
        const targetFill = state !== "unchecked" ? 1 : 0;
        if (reduced) {
          fill.x = targetFill;
          fill.v = 0;
          press.x = pressed ? 1 : 0;
          press.v = 0;
          return false;
        }
        const a = stepSpring(fill, targetFill, { omega: 18, zeta: 1 }, dt);
        const pressCfg = pressed ? MOTION_SPRINGS.press : { omega: 18, zeta: 0.86 };
        const b = stepSpring(press, pressed ? 1 : 0, pressCfg, dt);
        return a || b;
      },
      draw(bg, _fg, tokens) {
        const scaled = scaleLensOptics(CAP_LENS_OPTICS, (CAP_BOX * CAP_SWELL) / 120);
        const optics = {
          ...scaled,
          cornerRadius: radiusU * CAP_SWELL,
        };
        // 透镜边界与底层本体 1:1 严格重合（按压时同步微膨），消除外溢双环分层感
        const lens = computePressedLens(
          press.x,
          { w: CAP_BOX, h: CAP_BOX },
          { w: CAP_BOX * CAP_SWELL, h: CAP_BOX * CAP_SWELL },
          0,
          optics,
        );
        lens.radius = Math.min(radiusU * (lens.hy / (CAP_BOX / 2)), Math.min(lens.hx, lens.hy) - 0.5);
        const pc = clamp(press.x, 0, 1);
        const p = clamp(fill.x, 0, 1);
        lens.shadowOpacity = optics.shadowOpacity * lerp(p * 0.25, 1, pc);
        lens.rim = optics.rimIntensity * (0.45 + 0.55 * pc);

        const cxPx = padX + box / 2;
        const cyPx = padTop + box / 2;
        const curBox = lens.hx * 2 * unit;
        const x = cxPx - curBox / 2;
        const y = cyPx - curBox / 2;
        const r = lens.radius * unit;

        // 未选中时绘制干净浅凹底与单细框（报错态自动切 --danger）；选中后边框随 p 淡出
        drawRoundRect(bg, x, y, curBox, curBox, r);
        bg.fillStyle = tokens.wellCss;
        bg.fill();
        if (p < 0.99) {
          bg.save();
          bg.globalAlpha = 1 - p;
          drawRoundRect(bg, x + 0.5, y + 0.5, curBox - 1, curBox - 1, Math.max(0, r - 0.5));
          bg.lineWidth = tokens.invalid ? 1.25 : 1;
          bg.strokeStyle = tokens.invalid ? tokens.accentSolidCss : tokens.borderCss;
          bg.stroke();
          bg.restore();
        }

        if (p > 0.004) {
          bg.save();
          bg.globalAlpha = p;
          // 底色微扩 0.75px 被透镜 SDF 精准裁切，杜绝边缘亚像素漏底灰线
          drawRoundRect(bg, x - 0.75, y - 0.75, curBox + 1.5, curBox + 1.5, r + 0.75);
          bg.fillStyle = tokens.accentSolidCss;
          bg.fill();
          drawCapMark(
            options.kind,
            state === "unchecked" ? lastActiveState : state,
            bg,
            p,
            cxPx,
            cyPx,
            curBox,
            tokens,
          );
          bg.restore();
        }

        const lit = Math.max(p, pc);
        return {
          ...lens,
          topBase: 0,
          bezelShine: lerp(tokens.dark ? 0.14 : 0, 0.52, lit),
          rimBorderAlpha: lerp(0, 0.36, lit),
          rimBorderRgb: [1, 1, 1],
          rimBorderWidth: 0.75,
          x: marginXU + CAP_BOX / 2,
          y: marginTopU + CAP_BOX / 2,
          stretchX: 1,
          stretchY: 1,
          shiftX: 0,
        };
      },
    };
  });

  const ac = new AbortController();
  const clearPress = () => {
    if (!pressed) return;
    pressed = false;
    canvasHandle.invalidate();
  };
  rootEl.addEventListener(
    "pointerdown",
    (e) => {
      if (disabled || e.button !== 0 || rootEl.hasAttribute("data-readonly")) return;
      pressed = true;
      canvasHandle.invalidate();
    },
    { passive: true, signal: ac.signal },
  );
  rootEl.addEventListener("pointerup", clearPress, { passive: true, signal: ac.signal });
  rootEl.addEventListener("pointerleave", clearPress, { passive: true, signal: ac.signal });
  rootEl.addEventListener("pointercancel", clearPress, { passive: true, signal: ac.signal });

  return {
    setState: (next) => {
      if (next === state) return;
      if (next !== "unchecked") {
        lastActiveState = next;
        canvasHandle.pulseLight();
      }
      state = next;
      canvasHandle.invalidate();
    },
    setDisabled: (next) => {
      disabled = next;
      if (disabled) pressed = false;
      canvasHandle.invalidate();
    },
    destroy: () => {
      ac.abort();
      canvasHandle.destroy();
    },
  };
}

/* ── 5. SelectButton / 胶囊分段导轨 · 全程液态玻璃透镜（吸收自 bilalgursen/liquid-glass） ── */

const RAIL_OPTION_U = 80;
const RAIL_TRAVEL_W = 0.12;
const RAIL_TRAVEL_H = 0.3;
const RAIL_HOLD_MS = 100;
const RAIL_GRACE_MS = 80;
const RAIL_MARGIN = { x: 40, top: 36, bottom: 72 };
const RAIL_PRESS_OPEN = { omega: 16, zeta: 0.64 };
const RAIL_PRESS_CLOSE = { omega: 18, zeta: 0.88 };

interface RailOptionBox {
  el: HTMLElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RailLensHandle {
  sync: (instant?: boolean) => void;
  setDisabled: (disabled: boolean) => void;
  destroy: () => void;
}

export interface RailLensOptions {
  activeSelector: string;
  disabled?: boolean;
}

const railSvgCache = new WeakMap<Element, Map<string, HTMLImageElement>>();

function paintRailSvg(
  ctx: CanvasRenderingContext2D,
  svg: SVGSVGElement,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
  onReady: () => void,
) {
  let byColor = railSvgCache.get(svg);
  if (!byColor) railSvgCache.set(svg, (byColor = new Map()));
  let img = byColor.get(color);
  if (!img) {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute("class");
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(w));
    clone.setAttribute("height", String(h));
    clone.style.color = color;
    img = new Image();
    img.onload = onReady;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      new XMLSerializer().serializeToString(clone),
    )}`;
    byColor.set(color, img);
  }
  if (img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, x, y, w, h);
  }
}

function relativeLuminance(rgb: readonly [number, number, number]): number {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

function contrastRatio(
  css: string,
  trackRgb: readonly [number, number, number],
  parseColor: ResolvedLensTokens["parseColor"],
): number {
  const c = parseColor(css);
  const a = relativeLuminance([
    lerp(trackRgb[0], c[0], c[3]),
    lerp(trackRgb[1], c[1], c[3]),
    lerp(trackRgb[2], c[2], c[3]),
  ]);
  const b = relativeLuminance(trackRgb);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function paintRailScene(
  bg: CanvasRenderingContext2D,
  fg: CanvasRenderingContext2D,
  containerEl: HTMLElement,
  ox: number,
  oy: number,
  trackCss: string,
  includeLabels: boolean,
  selectedColor: string,
  throughColor: (own: string) => string,
  onReady: () => void,
) {
  const rootRect = containerEl.getBoundingClientRect();
  const rootW = containerEl.offsetWidth || rootRect.width;
  const rootH = containerEl.offsetHeight || rootRect.height;
  const rootStyle = getComputedStyle(containerEl);
  const rawRadius = parseFloat(rootStyle.borderTopLeftRadius) || rootH / 2;
  const trackR = Math.min(rawRadius, rootW / 2, rootH / 2);

  drawRoundRect(bg, ox, oy, rootW, rootH, trackR);
  bg.fillStyle = trackCss;
  bg.fill();

  if (!includeLabels) return;

  let lang: string | undefined;
  try {
    lang = Intl.getCanonicalLocales(containerEl.ownerDocument.documentElement.lang)[0];
  } catch {
    lang = undefined;
  }

  const walk = (el: Element) => {
    if (
      el instanceof HTMLCanvasElement ||
      el.classList.contains("mw-select-button__indicator") ||
      el.classList.contains("mw-tab-list__indicator")
    ) {
      return;
    }
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden") return;
    if (el instanceof SVGSVGElement) {
      const r = el.getBoundingClientRect();
      if (r.width >= 1 && r.height >= 1) {
        const sx = ox + (r.left - rootRect.left);
        const sy = oy + (r.top - rootRect.top);
        paintRailSvg(bg, el, throughColor(st.color), sx, sy, r.width, r.height, onReady);
        paintRailSvg(fg, el, selectedColor, sx, sy, r.width, r.height, onReady);
      }
      return;
    }
    for (const child of el.childNodes) {
      if (child instanceof Element) {
        walk(child);
      } else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
        const range = containerEl.ownerDocument.createRange();
        range.selectNodeContents(child);
        const m = range.getBoundingClientRect();
        if (m.width < 1) continue;
        const raw = child.textContent.trim();
        const text =
          st.textTransform === "uppercase"
            ? raw.toLocaleUpperCase(lang)
            : st.textTransform === "lowercase"
              ? raw.toLocaleLowerCase(lang)
              : raw;
        const font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
        const letterSpacing = st.letterSpacing === "normal" ? "0px" : st.letterSpacing;
        for (const [ctx, color] of [
          [bg, throughColor(st.color)],
          [fg, selectedColor],
        ] as const) {
          ctx.font = font;
          if ("letterSpacing" in ctx) {
            (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
              letterSpacing;
          }
          ctx.textAlign = "left";
          ctx.textBaseline = "alphabetic";
          const mt = ctx.measureText(text);
          const tx = ox + (m.left - rootRect.left);
          const ty =
            oy +
            (m.top - rootRect.top) +
            (m.height - mt.fontBoundingBoxAscent - mt.fontBoundingBoxDescent) / 2 +
            mt.fontBoundingBoxAscent;
          ctx.fillStyle = color;
          ctx.fillText(text, tx, ty);
        }
      }
    }
  };
  walk(containerEl);
}

/**
 * 为胶囊分段控制器（SelectButton）挂接全程液态玻璃透镜（吸收自 bilalgursen/liquid-glass GlassLens）：
 * - 静止态常驻为位于文字下方的真实 WebGL2 液态玻璃胶囊（含折射边、iOS 26 对角弧面高光、光标追踪边光与柔和抬升影，静止 0 FPS）；
 * - 点击切换或按住/拖拽时升至文字上方膨胀为清澈放大折光透镜，支持在未选项上长按/拖拽萌发透镜（bud），落位时触发轻柔落位光后无缝回归静止液态玻璃。
 */
export function attachRailLens(
  containerEl: HTMLElement,
  options: RailLensOptions,
): RailLensHandle {
  let disabled = Boolean(options.disabled);
  let moving = false;
  let pressed = false;
  let apart = false;
  let leaving = false;
  let wasTraveling = false;
  let dragPoint: { x: number; y: number } | null = null;
  let dragPointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragMoved = false;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;
  let suppressNextClick = false;
  let programmaticClick = false;
  let suppressTimer: ReturnType<typeof setTimeout> | null = null;
  let lastVisible = false;

  let target: RailOptionBox | null = null;
  const mx: Spring = { x: 0, v: 0 };
  const my: Spring = { x: 0, v: 0 };
  const mw: Spring = { x: 0, v: 0 };
  const mh: Spring = { x: 0, v: 0 };
  const press: Spring = { x: 0, v: 0 };
  const bud: Spring = { x: 1, v: 0 };

  const clearTimers = () => {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    if (graceTimer) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }
  };

  // 使用无缩放布局坐标（offsetLeft/offsetTop/offsetWidth/offsetHeight + clientLeft/clientTop），
  // 防止 SelectButton 挂载在带 transform: scale() 入场动画的 Dialog/Popover 内时被 getBoundingClientRect() 锁死在缩放后的错误位置。
  const measureInContainer = (el: HTMLElement): RailOptionBox | null => {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w > 1 && h > 1) {
      let left = 0;
      let top = 0;
      let cur: HTMLElement | null = el;
      while (cur && cur !== containerEl) {
        left += cur.offsetLeft;
        top += cur.offsetTop;
        const parent = cur.offsetParent as HTMLElement | null;
        if (!parent) break;
        if (parent !== containerEl) {
          left += parent.clientLeft;
          top += parent.clientTop;
        }
        cur = parent;
      }
      if (cur === containerEl) {
        return {
          el,
          x: containerEl.clientLeft + left + w / 2,
          y: containerEl.clientTop + top + h / 2,
          w,
          h,
        };
      }
    }
    const a = containerEl.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (!(b.width > 1 && b.height > 1)) return null;
    const sx = a.width > 0 && containerEl.offsetWidth > 0 ? containerEl.offsetWidth / a.width : 1;
    const sy = a.height > 0 && containerEl.offsetHeight > 0 ? containerEl.offsetHeight / a.height : 1;
    return {
      el,
      x: (b.left - a.left + b.width / 2) * sx,
      y: (b.top - a.top + b.height / 2) * sy,
      w: b.width * sx,
      h: b.height * sy,
    };
  };

  const measureItems = (): RailOptionBox[] => {
    const els = Array.from(
      containerEl.querySelectorAll<HTMLElement>(".mw-select-button__item, [role='radio'], [role='tab']"),
    );
    const out: RailOptionBox[] = [];
    for (const el of els) {
      const box = measureInContainer(el);
      if (box) out.push(box);
    }
    return out;
  };

  const measureActive = (): RailOptionBox | null => {
    const el = containerEl.querySelector<HTMLElement>(options.activeSelector);
    if (!el) return null;
    return measureInContainer(el);
  };

  const snapTo = (b: RailOptionBox) => {
    mx.x = b.x;
    my.x = b.y;
    mw.x = b.w;
    mh.x = b.h;
    mx.v = my.v = mw.v = mh.v = 0;
  };

  const isElevated = () =>
    moving || apart || leaving || press.x > 0.015 || bud.x < 0.995;

  let canvasHandle: LensViewHandle | null = null;

  const settleToRest = () => {
    moving = false;
    pressed = false;
    apart = false;
    leaving = false;
    wasTraveling = false;
    dragPoint = null;
    press.x = press.v = 0;
    bud.x = 1;
    bud.v = 0;
    clearTimers();
    if (target) snapTo(target);
    delete containerEl.dataset.mwLensMoving;
    delete containerEl.dataset.mwLensTraveling;
    canvasHandle?.invalidate();
  };

  const clearAllDatasets = () => {
    delete containerEl.dataset.mwLensActive;
    delete containerEl.dataset.mwLensMoving;
    delete containerEl.dataset.mwLensTraveling;
  };

  const nearestOption = (x: number, y: number): RailOptionBox | null => {
    const list = measureItems().filter(
      (o) => !o.el.hasAttribute("disabled") && !o.el.hasAttribute("data-disabled"),
    );
    let best: RailOptionBox | null = null;
    let bestDist = Infinity;
    for (const item of list) {
      const d = Math.abs(item.x - x) + Math.abs(item.y - y) * 4;
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  };

  const clampDragGoal = (pos: { x: number; y: number }): RailOptionBox | null => {
    const all = measureItems();
    const near = nearestOption(pos.x, pos.y);
    if (!all.length || !near) return null;
    const rowItems = all.filter((o) => Math.abs(o.y - near.y) <= Math.max(near.h * 0.6, 8));
    const span = rowItems.length > 0 ? rowItems : all;
    const minX = Math.min(...span.map((o) => o.x));
    const maxX = Math.max(...span.map((o) => o.x));
    return {
      el: near.el,
      x: clamp(pos.x, minX, maxX),
      y: near.y,
      w: near.w,
      h: near.h,
    };
  };

  canvasHandle = bindLensCanvas(
    containerEl,
    () => {
      const w = Math.max(
        containerEl.offsetWidth || Math.round(containerEl.getBoundingClientRect().width) || 120,
        24,
      );
      const h = Math.max(
        containerEl.offsetHeight || Math.round(containerEl.getBoundingClientRect().height) || 32,
        20,
      );
      const optH = Math.max(target?.h ?? h - 4, 16);
      const unit = optH / RAIL_OPTION_U;
      // 整数 CSS 边距并扣减 clientLeft/clientTop，确保与 border-box 测量坐标 0.00px 严格对齐
      const padX = Math.max(16, Math.round(RAIL_MARGIN.x * unit));
      const padTop = Math.max(12, Math.round(RAIL_MARGIN.top * unit));
      const padBottom = Math.max(24, Math.round(RAIL_MARGIN.bottom * unit));
      return {
        width: w + padX * 2,
        height: h + padTop + padBottom,
        unit,
        offsetX: -padX - containerEl.clientLeft,
        offsetY: -padTop - containerEl.clientTop,
        // 透镜始终位于原生 DOM 文字下方（z-index: 0），彻底杜绝 Canvas/DOM 交接时的文字粗细跳动
        zIndex: 0,
        cursorLight: true,
        fgUnderLens: 2,
        step(dt, reduced) {
          if (disabled || !target) return false;
          if (!isElevated()) return false;
          if (reduced) {
            settleToRest();
            return false;
          }

          let goalX = target.x;
          let goalY = target.y;
          let goalW = target.w;
          let goalH = target.h;
          if (dragPoint !== null) {
            const clamped = clampDragGoal(dragPoint);
            if (clamped) {
              goalX = clamped.x;
              goalY = clamped.y;
              goalW = clamped.w;
              goalH = clamped.h;
            }
          } else if (apart) {
            goalX = mx.x;
            goalY = my.x;
            goalW = mw.x;
            goalH = mh.x;
          }

          const quick = getFrostConfig().tempo === "quick";
          const moveCfg =
            dragPoint !== null
              ? MOTION_SPRINGS.drag
              : quick
                ? MOTION_RAIL.moveQuick
                : MOTION_RAIL.move;
          const m1 = stepSpring(mx, goalX, moveCfg, dt);
          const m2 = stepSpring(my, goalY, moveCfg, dt);
          const m3 = stepSpring(mw, goalW, moveCfg, dt);
          const m4 = stepSpring(mh, goalH, moveCfg, dt);

          const dist = Math.hypot(mx.x - goalX, my.x - goalY);
          const traveling = dragPoint === null && dist > Math.max(target.w * 0.06, 2.5);
          if (wasTraveling && !traveling && !pressed && !apart && !leaving) {
            canvasHandle?.pulseLight();
          }
          wasTraveling = traveling;

          const open = pressed || traveling || apart;
          delete containerEl.dataset.mwLensTraveling;

          const pMoving = stepSpring(
            press,
            open ? 1 : 0,
            open ? RAIL_PRESS_OPEN : RAIL_PRESS_CLOSE,
            dt,
          );
          const bMoving = stepSpring(bud, leaving ? 0 : 1, RAIL_PRESS_OPEN, dt);

          if (leaving && bud.x < 0.02) {
            settleToRest();
            return false;
          }

          if (!m1 && !m2 && !m3 && !m4 && !pMoving && !bMoving && !pressed && !apart && dragPoint === null) {
            settleToRest();
            return false;
          }
          return true;
        },
        draw(bg, fg, tokens) {
          const canShow = !disabled && target !== null && (!leaving || bud.x >= 0.02);
          lastVisible = canShow;
          if (!canShow || !target) {
            return {
              ...computePressedLens(0, { w: 40, h: 40 }, { w: 40, h: 40 }, 1, SLIDER_LENS_OPTICS),
              x: 0,
              y: 0,
              stretchX: 1,
              stretchY: 1,
              shiftX: 0,
              fgAlpha: 0,
              visible: false,
            };
          }

          const cs = getComputedStyle(containerEl);
          const trackCss = cs.backgroundColor || tokens.sliderTrackCss;
          const trackRgba = tokens.parseColor(trackCss);
          const trackRgb: [number, number, number] = [
            lerp(tokens.surfaceRgb[0], trackRgba[0], trackRgba[3]),
            lerp(tokens.surfaceRgb[1], trackRgba[1], trackRgba[3]),
            lerp(tokens.surfaceRgb[2], trackRgba[2], trackRgba[3]),
          ];

          // 读取实际主题胶囊色（--mw-select-button-thumb），深色下绝不误退回纯白 --control-knob
          const rawThumb = cs.getPropertyValue("--mw-select-button-thumb").trim();
          const thumbRgba = rawThumb
            ? tokens.parseColor(rawThumb)
            : tokens.dark
              ? tokens.parseColor(tokens.trackCss)
              : [tokens.knobRgb[0], tokens.knobRgb[1], tokens.knobRgb[2], 1];
          const baseThumbRgb: [number, number, number] = [
            lerp(trackRgb[0], thumbRgba[0], thumbRgba[3]),
            lerp(trackRgb[1], thumbRgba[1], thumbRgba[3]),
            lerp(trackRgb[2], thumbRgba[2], thumbRgba[3]),
          ];
          const frostCenter: [number, number, number] = tokens.dark
            ? [
                clamp(baseThumbRgb[0] * 1.18 + 0.04, 0, 0.34),
                clamp(baseThumbRgb[1] * 1.18 + 0.04, 0, 0.33),
                clamp(baseThumbRgb[2] * 1.18 + 0.04, 0, 0.32),
              ]
            : baseThumbRgb;
          const frostEdge: [number, number, number] = tokens.dark
            ? [
                clamp(frostCenter[0] * 0.86, 0, 1),
                clamp(frostCenter[1] * 0.86, 0, 1),
                clamp(frostCenter[2] * 0.88, 0, 1),
              ]
            : [
                clamp(frostCenter[0] * 0.96, 0, 1),
                clamp(frostCenter[1] * 0.96, 0, 1),
                clamp(frostCenter[2] * 0.97, 0, 1),
              ];

          const selectedColor =
            cs.getPropertyValue("--text-primary").trim() || getComputedStyle(target.el).color;
          const selContrast = contrastRatio(selectedColor, trackRgb, tokens.parseColor);
          const throughColor = (own: string) =>
            selContrast >= contrastRatio(own, trackRgb, tokens.parseColor) ? selectedColor : own;

          const drawElevated = isElevated();
          if (!drawElevated) {
            const fresh = measureActive();
            if (fresh) {
              target = fresh;
              snapTo(fresh);
            }
          }
          paintRailScene(
            bg,
            fg,
            containerEl,
            padX,
            padTop,
            trackCss,
            false,
            selectedColor,
            throughColor,
            () => canvasHandle?.invalidate(),
          );

          // 绝不允许 press 负过冲把胶囊压小或视觉下沉
          const p = drawElevated ? clamp(press.x, 0, 1.12) : 0;
          const pc = clamp(p, 0, 1);
          const s = drawElevated ? clamp(bud.x, 0, 1.12) : 1;

          const curW = Math.max(mw.x, 12) / unit;
          const curH = Math.max(mh.x, 12) / unit;
          const opticsScale = (RAIL_OPTION_U * (1 + RAIL_TRAVEL_H)) / 120;
          const restFrost = tokens.dark ? 0.56 : 0.78;
          const frost = restFrost * (1 - pc);
          const hx = (curW / 2) * (1 + RAIL_TRAVEL_W * p) * s;
          const hy = (curH / 2) * (1 + RAIL_TRAVEL_H * p) * s;
          const radius = Math.max(0, Math.min(hx, hy) - 0.5);
          const bevel = Math.max(lerp(curH * 0.42, 62 * opticsScale, pc), 2);
          const restRefract = (tokens.dark ? 10 : 7) * opticsScale;
          const speedStretch = drawElevated ? clamp(Math.abs(mx.v) * 0.00016, 0, 0.04) : 0;

          const fgAlpha = 0;

          return {
            x: (padX + mx.x) / unit,
            y: (padTop + my.x) / unit,
            hx,
            hy,
            radius,
            bevel,
            refract: lerp(restRefract, 37 * opticsScale, pc),
            mag: 0.12 * pc,
            disp: 0.12 * pc,
            blurCenter: lerp(0.25, 3.2, frost),
            blurEdge: lerp(1.8, 3.4, frost),
            frost,
            frostCenter,
            frostEdge,
            rim: lerp(tokens.dark ? 0.58 : 0.46, 0.68, pc),
            caustic: lerp(tokens.dark ? 0.05 : 0.04, 0.09, pc),
            inner: lerp(tokens.dark ? 0.05 : 0.03, 0.08, pc),
            topRefl: lerp(tokens.dark ? 0.08 : 0.06, 0.22, pc),
            topBase: 0,
            bezelShine: lerp(tokens.dark ? 0.56 : 0.72, 0.78, pc),
            rimBorderRgb: tokens.dark ? [1, 0.99, 0.97] : [0.12, 0.1, 0.09],
            rimBorderAlpha: lerp(tokens.dark ? 0.1 : 0.08, tokens.dark ? 0.18 : 0.12, pc),
            rimBorderWidth: 0.75,
            shadowOpacity: lerp(tokens.dark ? 0.14 : 0.065, 0.12, pc),
            shadowSoftness: lerp(16, 30, pc) * opticsScale,
            shadowOffset: lerp(4, 14, pc) * opticsScale,
            stretchX: 1 + speedStretch,
            stretchY: 1 - speedStretch * 0.45,
            shiftX: drawElevated ? clamp(-mx.v * 0.005, -3.5, 3.5) : 0,
            fgAlpha,
            visible: true,
          };
        },
        onDrawn() {
          if (lastVisible && getFrostConfig().resolvedTier === "liquid") {
            containerEl.dataset.mwLensActive = "1";
            if (isElevated()) containerEl.dataset.mwLensMoving = "1";
            else {
              delete containerEl.dataset.mwLensMoving;
              delete containerEl.dataset.mwLensTraveling;
            }
          } else {
            clearAllDatasets();
          }
        },
      };
    },
    {
      onResize: () => {
        if (disabled || isElevated()) return;
        const cur = measureActive();
        target = cur;
        if (cur) snapTo(cur);
      },
      onDetach: () => {
        clearTimers();
        dragPointerId = null;
        dragMoved = false;
        moving = false;
        pressed = false;
        apart = false;
        leaving = false;
        dragPoint = null;
        clearAllDatasets();
      },
    },
  );

  const sync = (instant = false) => {
    const next = measureActive();
    if (!next || disabled) {
      target = next;
      if (isElevated()) settleToRest();
      else canvasHandle?.invalidate();
      return;
    }
    const prev = target;
    target = next;
    const isLiquid = getFrostConfig().resolvedTier === "liquid";
    const byKey = detectRecentInputSource(containerEl.ownerDocument) === "keyboard";

    // 若已在未选项上萌发透镜（apart），点击落地后顺滑收束为新选中项的液态玻璃
    if (apart) {
      apart = false;
      leaving = false;
      clearTimers();
    }

    if (instant || !prev || !isLiquid || byKey) {
      snapTo(next);
      if (!pressed) {
        moving = false;
        press.x = press.v = 0;
        bud.x = 1;
        bud.v = 0;
        delete containerEl.dataset.mwLensMoving;
        delete containerEl.dataset.mwLensTraveling;
      }
      canvasHandle?.invalidate();
      return;
    }

    const moved =
      Math.hypot(next.x - prev.x, next.y - prev.y) > 0.5 ||
      Math.abs(next.w - prev.w) > 0.5 ||
      Math.abs(next.h - prev.h) > 0.5;
    if (!moved && !isElevated()) {
      snapTo(next);
      canvasHandle?.invalidate();
      return;
    }
    if (!isElevated()) {
      snapTo(prev);
    }
    moving = true;
    canvasHandle?.invalidate();
  };

  const ac = new AbortController();
  const win = containerEl.ownerDocument.defaultView;
  const localPos = (e: PointerEvent) => {
    const r = containerEl.getBoundingClientRect();
    const sx = r.width > 0 && containerEl.offsetWidth > 0 ? containerEl.offsetWidth / r.width : 1;
    const sy = r.height > 0 && containerEl.offsetHeight > 0 ? containerEl.offsetHeight / r.height : 1;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  };

  // 在未选项上长按/拖拽时直接从指尖萌发清澈液态玻璃透镜（GlassLens `appear` 模型）
  const appearAtPointer = () => {
    holdTimer = null;
    if (!pressed || moving || apart || !target || disabled) return;
    const clamped = clampDragGoal(dragPoint ?? { x: dragStartX, y: dragStartY });
    if (!clamped) return;
    snapTo(clamped);
    bud.x = 0;
    bud.v = 0;
    press.x = 1;
    press.v = 0;
    apart = true;
    leaving = false;
    moving = true;
    dragPoint = { x: clamped.x, y: clamped.y };
    canvasHandle?.invalidate();
  };

  const startLeaving = () => {
    graceTimer = null;
    if (!apart || pressed) return;
    leaving = true;
    canvasHandle?.invalidate();
  };

  containerEl.addEventListener(
    "pointerdown",
    (e) => {
      if (
        disabled ||
        e.button !== 0 ||
        dragPointerId !== null ||
        getFrostConfig().resolvedTier !== "liquid" ||
        containerEl.hasAttribute("data-disabled") ||
        containerEl.hasAttribute("data-readonly")
      ) {
        return;
      }
      const optionEl =
        e.target instanceof Element ? e.target.closest<HTMLElement>(".mw-select-button__item") : null;
      if (!optionEl) return;

      if (suppressTimer) {
        clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      suppressNextClick = false;
      clearTimers();
      if (leaving) settleToRest();

      const cur = measureActive();
      if (!cur) return;
      target = cur;
      dragPointerId = e.pointerId;
      const pos = localPos(e);
      dragStartX = pos.x;
      dragStartY = pos.y;
      dragMoved = false;

      const isOther =
        !cur.el.contains(optionEl) &&
        !optionEl.hasAttribute("disabled") &&
        !optionEl.hasAttribute("data-disabled");

      if (isOther && !isElevated()) {
        pressed = true;
        holdTimer = setTimeout(appearAtPointer, RAIL_HOLD_MS);
      } else if (cur.el.contains(optionEl)) {
        if (!isElevated()) snapTo(cur);
        moving = true;
        pressed = true;
        canvasHandle?.invalidate();
      }
    },
    { signal: ac.signal },
  );

  const onMove = (e: PointerEvent) => {
    if (dragPointerId === null || e.pointerId !== dragPointerId) return;
    const pos = localPos(e);
    if (!dragMoved && Math.hypot(pos.x - dragStartX, pos.y - dragStartY) < 4) return;
    dragMoved = true;
    dragPoint = pos;
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
      appearAtPointer();
    } else if (!isElevated()) {
      const cur = measureActive();
      if (cur) {
        target = cur;
        snapTo(cur);
      }
      moving = true;
      pressed = true;
    }
    canvasHandle?.invalidate();
  };

  const finishDrag = (e: PointerEvent) => {
    if (dragPointerId === null || e.pointerId !== dragPointerId) return;
    const wasDragged = dragMoved;
    const endPos = localPos(e);
    dragPointerId = null;
    dragMoved = false;
    pressed = false;
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }

    if (wasDragged && e.type !== "pointercancel") {
      const chosen = nearestOption(endPos.x, endPos.y);
      if (chosen && target && chosen.el !== target.el) {
        programmaticClick = true;
        try {
          chosen.el.click();
        } finally {
          programmaticClick = false;
        }
      } else {
        apart = false;
      }
      suppressNextClick = true;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(() => {
        suppressNextClick = false;
        suppressTimer = null;
      }, 60);
    }

    if (apart) {
      if (e.type === "pointercancel") startLeaving();
      else graceTimer = setTimeout(startLeaving, RAIL_GRACE_MS);
    }

    dragPoint = null;
    canvasHandle?.invalidate();
  };

  const onBlur = () => {
    if (dragPointerId === null && !pressed) return;
    clearTimers();
    dragPointerId = null;
    dragMoved = false;
    pressed = false;
    dragPoint = null;
    if (apart) startLeaving();
    canvasHandle?.invalidate();
  };

  win?.addEventListener("pointermove", onMove, { signal: ac.signal });
  win?.addEventListener("pointerup", finishDrag, { signal: ac.signal });
  win?.addEventListener("pointercancel", finishDrag, { signal: ac.signal });
  win?.addEventListener("blur", onBlur, { signal: ac.signal });
  containerEl.addEventListener(
    "click",
    (e) => {
      if (programmaticClick) return;
      if (!suppressNextClick) return;
      suppressNextClick = false;
      if (suppressTimer) {
        clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true, signal: ac.signal },
  );

  sync(true);

  return {
    sync,
    setDisabled: (next) => {
      if (next === disabled) return;
      disabled = next;
      if (disabled) {
        clearTimers();
        moving = false;
        pressed = false;
        apart = false;
        leaving = false;
        dragPoint = null;
        clearAllDatasets();
      }
      canvasHandle?.invalidate();
    },
    destroy: () => {
      clearTimers();
      if (suppressTimer) {
        clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      ac.abort();
      clearAllDatasets();
      canvasHandle?.destroy();
    },
  };
}
