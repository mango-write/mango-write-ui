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
  if (fillEnd <= x || alpha <= 0.004) return;
  const end = Math.min(x + length, Math.max(x + height, fillEnd));
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  drawRoundRect(ctx, x, y - height / 2, end - x, height, height / 2);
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
      const trackLenU = w / Math.max(unit, 0.01);
      const travelU = Math.max(trackLenU - SW_KNOB.w - SW_PAD * 2, 1);
      return {
        width: w + SW_MARGIN.x * 2 * unit,
        height: h + (SW_MARGIN.top + SW_MARGIN.bottom) * unit,
        unit,
        offsetX: -SW_MARGIN.x * unit,
        offsetY: -SW_MARGIN.top * unit,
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
          const b = stepSpring(press, pressed || travelling ? 1 : 0, MOTION_SPRINGS.press, dt);
          return a || b;
        },
        draw(bg, _fg, tokens) {
          drawPillTrack(bg, {
            x: SW_MARGIN.x * unit,
            y: (SW_MARGIN.top + SW_TRACK.h / 2) * unit,
            length: w,
            height: h,
            fillEnd: SW_MARGIN.x * unit + w,
            track: tokens.trackCss,
            accent: tokens.accentCss,
            fillOpacity: clamp(pos.x, 0, 1),
          });
          const k = (SW_KNOB.h * SW_LENS_SCALE) / 120;
          const optics = {
            ...scaleLensOptics(SLIDER_LENS_OPTICS, k),
            refraction: SW_REFRACTION,
            cornerRadius: 999,
          };
          const lens = computePressedLens(
            press.x,
            SW_KNOB,
            { w: SW_KNOB.w * SW_LENS_SCALE, h: SW_KNOB.h * SW_LENS_SCALE },
            1,
            optics,
          );
          return {
            ...lens,
            x: SW_MARGIN.x + SW_PAD + SW_KNOB.w / 2 + pos.x * travelU,
            y: SW_MARGIN.top + SW_TRACK.h / 2,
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

/* ── 2. Slider 微透镜 + 速度挤压拉伸（水平单手柄） ─────────────────────────────── */

const SL_TRACK = 32;
const SL_REST = { w: 120, h: 64 };
const SL_HELD = { w: 204, h: 104 };
const SL_PRESS_LEAD = 16;
const SL_MARGIN = { x: 56, top: 56, bottom: 132 };

export interface SliderLensHandle {
  setFraction: (fraction: number) => void;
  setEnabled: (enabled: boolean) => void;
  setTicks: (ticks: readonly number[]) => void;
  destroy: () => void;
}

export interface SliderLensOptions {
  initialFraction: number;
  enabled: boolean;
  ticks?: readonly number[];
}

export function attachSliderLens(
  rootEl: HTMLElement,
  options: SliderLensOptions,
): SliderLensHandle {
  let fraction = clamp(options.initialFraction, 0, 1);
  let enabled = options.enabled;
  let ticks: readonly number[] = options.ticks ?? [];
  const valSpring: Spring = { x: fraction, v: 0 };
  const pressSpring: Spring = { x: 0, v: 0 };
  let stretch = 0;
  let pressed = false;
  let canvasHandle: LensViewHandle | null = null;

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

  const trackHeightPx = () => {
    const trackEl = rootEl.querySelector<HTMLElement>(".mw-slider__track");
    return Math.max(trackEl?.offsetHeight || 8, 6);
  };

  const mountCanvas = () => {
    if (canvasHandle || !enabled || isDomVisualHidden()) return;
    canvasHandle = bindLensCanvas(rootEl, () => {
      const areaW = Math.max(rootEl.offsetWidth || 160, 24);
      const areaH = Math.max(rootEl.offsetHeight || 32, 24);
      const th = trackHeightPx();
      const unit = th / SL_TRACK;
      const lengthU = Math.max(areaW / unit, 1);
      const scale = SL_HELD.h / 120;
      const optics = scaleLensOptics(SLIDER_LENS_OPTICS, scale);

      return {
        width: areaW + SL_MARGIN.x * 2 * unit,
        height: (SL_MARGIN.top + SL_MARGIN.bottom) * unit,
        unit,
        offsetX: -SL_MARGIN.x * unit,
        offsetY: areaH / 2 - SL_MARGIN.top * unit,
        cursorLight: true,
        step(dt, reduced) {
          const pressTarget = pressed ? 1 : 0;
          if (reduced) {
            valSpring.x = fraction;
            valSpring.v = 0;
            pressSpring.x = pressTarget;
            pressSpring.v = 0;
            stretch = 0;
            return false;
          }
          const moving = stepSpring(valSpring, fraction, { omega: 30, zeta: 1 }, dt);
          const speed = valSpring.v * lengthU;
          stretch = stepSliderStretch(stretch, speed, dt, 3);
          const pressing = stepSpring(pressSpring, pressTarget, MOTION_SPRINGS.press, dt);
          return moving || pressing || Math.abs(stretch) > 1e-4;
        },
        draw(bg, _fg, tokens) {
          const tx = SL_MARGIN.x * unit;
          const ty = SL_MARGIN.top * unit;
          drawPillTrack(bg, {
            x: tx,
            y: ty,
            length: areaW,
            height: th,
            fillEnd: tx + valSpring.x * areaW,
            track: tokens.sliderTrackCss,
            accent: tokens.accentCss,
          });
          if (ticks.length > 0) {
            bg.save();
            bg.fillStyle = tokens.borderCss;
            const dotR = Math.max(1.5, th * 0.2);
            for (const pct of ticks) {
              bg.beginPath();
              bg.arc(tx + (pct / 100) * areaW, ty, dotR, 0, Math.PI * 2);
              bg.fill();
            }
            bg.restore();
          }
          const lens = computePressedLens(pressSpring.x, SL_REST, SL_HELD, 1, optics);
          const pc = clamp(pressSpring.x, 0, 1);
          const inset = lens.hx * (1 - 0.44 * pc);
          const cx = clamp(
            valSpring.x * lengthU - SL_PRESS_LEAD * scale * pc,
            inset,
            Math.max(inset, lengthU - inset),
          );
          // 静止白胶囊在纯白纸面上补一层柔和接触影与细描边，按压融化成透明透镜时渐隐让位给着色器阴影
          const restAlpha = clamp(1 - pc * 2.2, 0, 1);
          if (restAlpha > 0.01) {
            const rw = lens.hx * 2 * unit;
            const rh = lens.hy * 2 * unit;
            const rx = (SL_MARGIN.x + cx) * unit - rw / 2;
            const ry = SL_MARGIN.top * unit - rh / 2;
            bg.save();
            bg.globalAlpha = restAlpha;
            bg.shadowColor = tokens.borderCss;
            bg.shadowBlur = 5;
            bg.shadowOffsetY = 1.5;
            drawRoundRect(bg, rx, ry, rw, rh, rh / 2);
            bg.fillStyle = tokens.knobCss;
            bg.fill();
            bg.shadowColor = "transparent";
            bg.lineWidth = 0.75;
            bg.strokeStyle = tokens.borderCss;
            bg.stroke();
            bg.restore();
          }
          return {
            ...lens,
            x: SL_MARGIN.x + cx,
            y: SL_MARGIN.top,
            stretchX: 1 + Math.abs(stretch),
            stretchY: 1 - Math.abs(stretch) * 0.45,
            shiftX: stretch * -60,
          };
        },
      };
    });
  };

  const unmountCanvas = () => {
    canvasHandle?.destroy();
    canvasHandle = null;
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
      pressed = true;
      canvasHandle?.invalidate();
    },
    { passive: true, signal: ac.signal },
  );
  const onRelease = () => {
    if (!pressed) return;
    pressed = false;
    canvasHandle?.invalidate();
  };
  win?.addEventListener("pointerup", onRelease, { passive: true, signal: ac.signal });
  win?.addEventListener("pointercancel", onRelease, { passive: true, signal: ac.signal });
  win?.addEventListener("blur", onRelease, { signal: ac.signal });

  return {
    setFraction: (next) => {
      const clamped = clamp(next, 0, 1);
      if (Math.abs(clamped - fraction) < 1e-6) return;
      fraction = clamped;
      canvasHandle?.invalidate();
    },
    setEnabled: (next) => {
      if (next === enabled) return;
      enabled = next;
      if (enabled) mountCanvas();
      else {
        pressed = false;
        unmountCanvas();
      }
    },
    setTicks: (next) => {
      ticks = next;
      canvasHandle?.invalidate();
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
  restRefraction: 4,
  bevelWidth: 36,
  magnification: 0.06,
  dispersion: 0.06,
  blurCenter: 0,
  blurEdge: 0.6,
  rimIntensity: 0.42,
  topReflection: 0.12,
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
    return {
      width: (CAP_BOX + CAP_MARGIN.x * 2) * unit,
      height: (CAP_BOX + CAP_MARGIN.top + CAP_MARGIN.bottom) * unit,
      unit,
      offsetX: -CAP_MARGIN.x * unit,
      offsetY: -CAP_MARGIN.top * unit,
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
        const b = stepSpring(press, pressed ? 1 : 0, MOTION_SPRINGS.press, dt);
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
        // 静止态无多余投影，按压抬升时才柔和浮起
        const pc = clamp(press.x, 0, 1);
        lens.shadowOpacity = optics.shadowOpacity * pc;
        lens.rim = optics.rimIntensity * (0.35 + 0.65 * pc);

        const cxPx = (CAP_MARGIN.x + CAP_BOX / 2) * unit;
        const cyPx = (CAP_MARGIN.top + CAP_BOX / 2) * unit;
        const curBox = lens.hx * 2 * unit;
        const x = cxPx - curBox / 2;
        const y = cyPx - curBox / 2;
        const r = lens.radius * unit;
        const p = clamp(fill.x, 0, 1);

        // 未选中时绘制干净浅凹底与单细框；选中后边框随 p 淡出，避免灰框残留在橙色玻璃内
        drawRoundRect(bg, x, y, curBox, curBox, r);
        bg.fillStyle = tokens.wellCss;
        bg.fill();
        if (p < 0.99) {
          bg.save();
          bg.globalAlpha = 1 - p;
          drawRoundRect(bg, x + 0.5, y + 0.5, curBox - 1, curBox - 1, Math.max(0, r - 0.5));
          bg.lineWidth = 1;
          bg.strokeStyle = tokens.borderCss;
          bg.stroke();
          bg.restore();
        }

        if (p > 0.004) {
          bg.save();
          bg.globalAlpha = p;
          // 底色微扩 0.75px 被透镜 SDF 精准裁切，杜绝边缘亚像素漏底灰线
          drawRoundRect(bg, x - 0.75, y - 0.75, curBox + 1.5, curBox + 1.5, r + 0.75);
          bg.fillStyle = tokens.accentCss;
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

        return {
          ...lens,
          x: CAP_MARGIN.x + CAP_BOX / 2,
          y: CAP_MARGIN.top + CAP_BOX / 2,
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
      if (next !== "unchecked") lastActiveState = next;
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

/* ── 5. SelectButton / 胶囊分段导轨 · 移动放大液态透镜（GlassLens 思路） ─────────── */

const RAIL_OPTION_U = 80;
const RAIL_TRAVEL_W = 0.12;
const RAIL_TRAVEL_H = 0.28;
const RAIL_MARGIN = { x: 40, top: 32, bottom: 72 };
const RAIL_LENS_OPTICS = {
  ...SLIDER_LENS_OPTICS,
  refraction: 24,
  restRefraction: 4,
  magnification: 0.14,
  dispersion: 0.12,
  blurCenter: 0.15,
  blurEdge: 1.4,
  rimIntensity: 0.52,
  topReflection: 0.22,
  innerShading: 0.05,
  causticStrength: 0.08,
  shadowOpacity: 0.11,
  shadowSoftness: 28,
  shadowOffset: 16,
};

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

function paintRailScene(
  bg: CanvasRenderingContext2D,
  fg: CanvasRenderingContext2D,
  containerEl: HTMLElement,
  ox: number,
  oy: number,
  trackCss: string,
  activeTextCss: string,
  onReady: () => void,
) {
  const rootRect = containerEl.getBoundingClientRect();
  const rootStyle = getComputedStyle(containerEl);
  const rawRadius = parseFloat(rootStyle.borderTopLeftRadius) || rootRect.height / 2;
  const trackR = Math.min(rawRadius, rootRect.width / 2, rootRect.height / 2);

  drawRoundRect(bg, ox, oy, rootRect.width, rootRect.height, trackR);
  bg.fillStyle = trackCss;
  bg.fill();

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
        paintRailSvg(bg, el, activeTextCss, sx, sy, r.width, r.height, onReady);
        paintRailSvg(fg, el, activeTextCss, sx, sy, r.width, r.height, onReady);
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
        const text = child.textContent.trim();
        const font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
        bg.font = font;
        bg.textAlign = "left";
        bg.textBaseline = "alphabetic";
        const mt = bg.measureText(text);
        const tx = ox + (m.left - rootRect.left);
        const ty =
          oy +
          (m.top - rootRect.top) +
          (m.height - mt.fontBoundingBoxAscent - mt.fontBoundingBoxDescent) / 2 +
          mt.fontBoundingBoxAscent;
        // bg 与 fg 均用高对比选中文字色，透镜外画布全透明（由原生 DOM 渲染清晰选项），彻底无重影
        bg.fillStyle = activeTextCss;
        bg.fillText(text, tx, ty);

        fg.font = font;
        fg.textAlign = "left";
        fg.textBaseline = "alphabetic";
        fg.fillStyle = activeTextCss;
        fg.fillText(text, tx, ty);
      }
    }
  };
  walk(containerEl);
}

/**
 * 为胶囊分段控制器（SelectButton）挂接移动放大液态透镜：
 * - 静止时画布透明休眠（0 FPS），原生 DOM 白色胶囊与文字保持锐利；
 * - 切换选中或按住拖拽滑选时膨胀为清澈放大透镜，真实折射放大沿途选项文字，落位后平滑收束。
 */
export function attachRailLens(
  containerEl: HTMLElement,
  options: RailLensOptions,
): RailLensHandle {
  let disabled = Boolean(options.disabled);
  let active = false;
  let pressed = false;
  let dragPoint: { x: number; y: number } | null = null;
  let dragPointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragMoved = false;
  let suppressNextClick = false;
  let programmaticClick = false;
  let suppressTimer: ReturnType<typeof setTimeout> | null = null;

  let target: RailOptionBox | null = null;
  const mx: Spring = { x: 0, v: 0 };
  const my: Spring = { x: 0, v: 0 };
  const mw: Spring = { x: 0, v: 0 };
  const mh: Spring = { x: 0, v: 0 };
  const press: Spring = { x: 0, v: 0 };

  const measureItems = (): RailOptionBox[] => {
    const a = containerEl.getBoundingClientRect();
    const els = Array.from(
      containerEl.querySelectorAll<HTMLElement>(".mw-select-button__item, [role='radio'], [role='tab']"),
    );
    return els
      .map((el) => {
        const b = el.getBoundingClientRect();
        return {
          el,
          x: b.left - a.left + b.width / 2,
          y: b.top - a.top + b.height / 2,
          w: b.width,
          h: b.height,
        };
      })
      .filter((b) => b.w > 1 && b.h > 1);
  };

  const measureActive = (): RailOptionBox | null => {
    const el = containerEl.querySelector<HTMLElement>(options.activeSelector);
    if (!el) return null;
    const a = containerEl.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (!(b.width > 1 && b.height > 1)) return null;
    return {
      el,
      x: b.left - a.left + b.width / 2,
      y: b.top - a.top + b.height / 2,
      w: b.width,
      h: b.height,
    };
  };

  const snapTo = (b: RailOptionBox) => {
    mx.x = b.x;
    my.x = b.y;
    mw.x = b.w;
    mh.x = b.h;
    mx.v = my.v = mw.v = mh.v = 0;
  };

  let canvasHandle: LensViewHandle | null = null;

  const stopLens = () => {
    active = false;
    pressed = false;
    dragPoint = null;
    press.x = press.v = 0;
    delete containerEl.dataset.mwLensMoving;
    canvasHandle?.invalidate();
  };

  const nearestOption = (x: number, y: number): RailOptionBox | null => {
    const list = measureItems().filter(
      (o) => !o.el.hasAttribute("disabled") && !o.el.hasAttribute("data-disabled"),
    );
    let best: RailOptionBox | null = null;
    let bestDist = Infinity;
    for (const item of list) {
      const d = Math.hypot(item.x - x, item.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  };

  canvasHandle = bindLensCanvas(
    containerEl,
    () => {
      const rect = containerEl.getBoundingClientRect();
      const w = Math.max(rect.width || containerEl.offsetWidth || 120, 24);
      const h = Math.max(rect.height || containerEl.offsetHeight || 32, 20);
      const optH = Math.max(target?.h ?? h - 4, 20);
      const unit = optH / RAIL_OPTION_U;
      const ox = RAIL_MARGIN.x * unit;
      const oy = RAIL_MARGIN.top * unit;

      return {
        width: w + ox * 2,
        height: h + (RAIL_MARGIN.top + RAIL_MARGIN.bottom) * unit,
        unit,
        offsetX: -ox,
        offsetY: -oy,
        cursorLight: true,
        fgUnderLens: 2,
        step(dt, reduced) {
          if (!active || !target || disabled) return false;
          if (reduced) {
            snapTo(target);
            stopLens();
            return false;
          }

          let goalX = target.x;
          let goalY = target.y;
          let goalW = target.w;
          let goalH = target.h;
          if (dragPoint !== null) {
            const all = measureItems();
            const near = nearestOption(dragPoint.x, dragPoint.y);
            if (all.length > 0 && near) {
              const rowItems = all.filter((o) => Math.abs(o.y - near.y) <= Math.max(near.h * 0.6, 8));
              const span = rowItems.length > 0 ? rowItems : all;
              const minX = Math.min(...span.map((o) => o.x));
              const maxX = Math.max(...span.map((o) => o.x));
              goalX = clamp(dragPoint.x, minX, maxX);
              goalY = near.y;
              goalW = near.w;
              goalH = near.h;
            }
          }

          const quick = getFrostConfig().tempo === "quick";
          const moveCfg =
            dragPoint !== null
              ? { omega: 38, zeta: 1 }
              : quick
                ? MOTION_RAIL.moveQuick
                : MOTION_RAIL.move;
          const m1 = stepSpring(mx, goalX, moveCfg, dt);
          const m2 = stepSpring(my, goalY, moveCfg, dt);
          const m3 = stepSpring(mw, goalW, moveCfg, dt);
          const m4 = stepSpring(mh, goalH, moveCfg, dt);
          const dist = Math.hypot(mx.x - goalX, my.x - goalY);
          const travelling = dist > 2.5;
          const pMoving = stepSpring(press, pressed || travelling ? 1 : 0, MOTION_SPRINGS.press, dt);

          if (!m1 && !m2 && !m3 && !m4 && !pMoving && !pressed && dragPoint === null) {
            snapTo(target);
            stopLens();
            return false;
          }
          return true;
        },
        draw(bg, fg, tokens) {
          if (!active || !target || disabled) {
            return {
              ...computePressedLens(0, { w: 40, h: 40 }, { w: 40, h: 40 }, 1, RAIL_LENS_OPTICS),
              x: 0,
              y: 0,
              stretchX: 1,
              stretchY: 1,
              shiftX: 0,
              visible: false,
            };
          }

          const textCss =
            getComputedStyle(containerEl).getPropertyValue("--text-primary").trim() ||
            getComputedStyle(target.el).color;
          paintRailScene(bg, fg, containerEl, ox, oy, tokens.sliderTrackCss, textCss, () =>
            canvasHandle?.invalidate(),
          );

          const curW = Math.max(mw.x, 12) / unit;
          const curH = Math.max(mh.x, 12) / unit;
          const opticsScale = (RAIL_OPTION_U * (1 + RAIL_TRAVEL_H)) / 120;
          const optics = {
            ...scaleLensOptics(RAIL_LENS_OPTICS, opticsScale),
            cornerRadius: 999,
          };
          const lens = computePressedLens(
            press.x,
            { w: curW, h: curH },
            { w: curW * (1 + RAIL_TRAVEL_W), h: curH * (1 + RAIL_TRAVEL_H) },
            1,
            optics,
          );
          const speedStretch = clamp(Math.abs(mx.v) * 0.00018, 0, 0.045);
          return {
            ...lens,
            x: RAIL_MARGIN.x + mx.x / unit,
            y: RAIL_MARGIN.top + my.x / unit,
            stretchX: 1 + speedStretch,
            stretchY: 1 - speedStretch * 0.45,
            shiftX: clamp(-mx.v * 0.006, -4, 4),
            visible: true,
          };
        },
      };
    },
    {
      onDetach: () => {
        dragPointerId = null;
        dragMoved = false;
        stopLens();
      },
    },
  );

  const sync = (instant = false) => {
    const next = measureActive();
    if (!next || disabled) {
      target = next;
      if (active) stopLens();
      return;
    }
    const prev = target;
    target = next;
    const isLiquid = getFrostConfig().resolvedTier === "liquid";
    const byKey = detectRecentInputSource(containerEl.ownerDocument) === "keyboard";
    if (instant || !prev || !isLiquid || byKey) {
      snapTo(next);
      if (!pressed) stopLens();
      return;
    }
    const moved = Math.hypot(next.x - prev.x, next.y - prev.y) > 2;
    if (!moved && !active) {
      snapTo(next);
      return;
    }
    if (!active) {
      snapTo(prev);
      active = true;
    }
    containerEl.dataset.mwLensMoving = "1";
    canvasHandle?.invalidate();
  };

  const ac = new AbortController();
  const win = containerEl.ownerDocument.defaultView;
  const localPos = (e: PointerEvent) => {
    const r = containerEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  containerEl.addEventListener(
    "pointerdown",
    (e) => {
      if (
        disabled ||
        e.button !== 0 ||
        getFrostConfig().resolvedTier !== "liquid" ||
        containerEl.hasAttribute("data-disabled") ||
        containerEl.hasAttribute("data-readonly")
      ) {
        return;
      }
      if (suppressTimer) {
        clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      suppressNextClick = false;
      const cur = measureActive();
      if (!cur) return;
      target = cur;
      dragPointerId = e.pointerId;
      const pos = localPos(e);
      dragStartX = pos.x;
      dragStartY = pos.y;
      dragMoved = false;

      // 按在当前已选胶囊上立即原地撑开放大透镜，方便直观按住滑选
      if (cur.el.contains(e.target as Node)) {
        if (!active) snapTo(cur);
        active = true;
        pressed = true;
        containerEl.dataset.mwLensMoving = "1";
        canvasHandle?.invalidate();
      }
    },
    { signal: ac.signal },
  );

  const onMove = (e: PointerEvent) => {
    if (dragPointerId === null || e.pointerId !== dragPointerId) return;
    const pos = localPos(e);
    if (!dragMoved && Math.hypot(pos.x - dragStartX, pos.y - dragStartY) < 6) return;
    if (!dragMoved) {
      dragMoved = true;
      const cur = measureActive();
      if (cur && !active) {
        target = cur;
        snapTo(cur);
      }
      active = true;
      pressed = true;
      containerEl.dataset.mwLensMoving = "1";
    }
    dragPoint = pos;
    canvasHandle?.invalidate();
  };

  const finishDrag = (e: PointerEvent) => {
    if (dragPointerId === null || e.pointerId !== dragPointerId) return;
    const wasDragged = dragMoved;
    const endPos = localPos(e);
    dragPointerId = null;
    dragMoved = false;
    pressed = false;
    dragPoint = null;

    if (wasDragged && e.type !== "pointercancel") {
      const chosen = nearestOption(endPos.x, endPos.y);
      if (chosen && target && chosen.el !== target.el) {
        // 先标记程序化点击放行，再拦截紧随其后的浏览器原生 pointer click
        programmaticClick = true;
        try {
          chosen.el.click();
        } finally {
          programmaticClick = false;
        }
      }
      suppressNextClick = true;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(() => {
        suppressNextClick = false;
        suppressTimer = null;
      }, 60);
    }
    canvasHandle?.invalidate();
  };

  const onBlur = () => {
    if (dragPointerId === null && !pressed) return;
    dragPointerId = null;
    dragMoved = false;
    pressed = false;
    dragPoint = null;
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
      disabled = next;
      if (disabled) stopLens();
    },
    destroy: () => {
      if (suppressTimer) {
        clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      ac.abort();
      delete containerEl.dataset.mwLensMoving;
      canvasHandle?.destroy();
    },
  };
}
