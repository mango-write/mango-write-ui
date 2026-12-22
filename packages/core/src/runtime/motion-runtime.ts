/**
 * MangoWrite UI · 独立于 WebGL 的跨框架统一动效调度器（仅桌面浏览器运行时子路径）
 *
 * 保证即使在 lightweight / solid 降级档位下，解析解弹簧、单一 rAF 锁步、
 * 键鼠分流（byKey）与单调时钟截止（quick <= 250/200ms）依然完整生效。
 */
import {
  clamp,
  computeGrowAxes,
  formatSafeBlur,
  lerp,
  MOTION_ARRIVE,
  MOTION_DEADLINE_MS,
  MOTION_GROW,
  MOTION_MORPH,
  MOTION_RAIL,
  MOTION_REVEAL,
  MOTION_RISE,
  MOTION_SPRINGS,
  rubberBand,
  smoothstep,
  stepSpring,
  type InputSource,
  type MotionTempo,
  type PopupMotionKind,
  type Spring,
} from "../headless/motion-core.js";
import { getFrostConfig } from "./frost-controller.js";

export type MotionDriver = (dt: number, now: number) => boolean;

const KEYBOARD_WINDOW_MS = 140;

interface DocScheduler {
  drivers: Set<MotionDriver>;
  afterStepHooks: Set<(dt: number) => void>;
  raf: number;
  lastNow: number;
  lastKeyAt: number;
  lastPointerAt: number;
  ac: AbortController;
}

const schedulers = new WeakMap<Document, DocScheduler>();

function getScheduler(doc: Document): DocScheduler {
  let s = schedulers.get(doc);
  if (s) return s;
  const ac = new AbortController();
  s = {
    drivers: new Set(),
    afterStepHooks: new Set(),
    raf: 0,
    lastNow: 0,
    lastKeyAt: -Infinity,
    lastPointerAt: -Infinity,
    ac,
  };
  const win = doc.defaultView ?? (typeof window !== "undefined" ? window : null);
  if (win) {
    win.addEventListener(
      "keydown",
      (e) => {
        if (
          e.key === "Enter" ||
          e.key === " " ||
          e.key === "Escape" ||
          e.key.startsWith("Arrow") ||
          e.key === "Tab"
        ) {
          s!.lastKeyAt = performance.now();
        }
      },
      { capture: true, passive: true, signal: ac.signal },
    );
    win.addEventListener(
      "pointerdown",
      () => {
        s!.lastPointerAt = performance.now();
      },
      { capture: true, passive: true, signal: ac.signal },
    );
  }
  schedulers.set(doc, s);
  return s;
}

function scheduleTick(doc: Document, s: DocScheduler) {
  if (s.raf || typeof requestAnimationFrame === "undefined") return;
  s.raf = requestAnimationFrame((now) => {
    s.raf = 0;
    const dt = s.lastNow ? Math.min((now - s.lastNow) / 1000, 1 / 30) : 1 / 60;
    s.lastNow = now;
    let active = false;
    for (const driver of [...s.drivers]) {
      try {
        if (driver(dt, now)) active = true;
        else s.drivers.delete(driver);
      } catch {
        s.drivers.delete(driver);
      }
    }
    for (const hook of [...s.afterStepHooks]) {
      try {
        hook(dt);
      } catch {
        // 单条后置钩子异常不得阻断共享 rAF 主循环
      }
    }
    if (active) scheduleTick(doc, s);
    else s.lastNow = 0;
  });
}

/** 向全局单一 rAF 帧首注册一个物理步进回调；返回取消函数。 */
export function driveMotion(driver: MotionDriver, doc?: Document): () => void {
  const targetDoc = doc ?? (typeof document !== "undefined" ? document : null);
  if (!targetDoc) return () => {};
  const s = getScheduler(targetDoc);
  s.drivers.add(driver);
  scheduleTick(targetDoc, s);
  return () => {
    s.drivers.delete(driver);
  };
}

/** WebGL2 引擎挂接在所有 layout drivers 之后的同帧绘制钩子。 */
export function registerAfterMotionHook(
  hook: (dt: number) => void,
  doc?: Document,
): () => void {
  const targetDoc = doc ?? (typeof document !== "undefined" ? document : null);
  if (!targetDoc) return () => {};
  const s = getScheduler(targetDoc);
  s.afterStepHooks.add(hook);
  return () => {
    s.afterStepHooks.delete(hook);
  };
}

/** 提前挂接文档级键鼠输入捕捉，确保首次键盘打开浮层就能准确识别为 keyboard。 */
export function ensureMotionInputTracking(doc?: Document): void {
  const targetDoc = doc ?? (typeof document !== "undefined" ? document : null);
  if (!targetDoc) return;
  getScheduler(targetDoc);
}

/** 结合最近 140ms 内的键鼠事件判断本次浮层触发来源，避免远古按键误伤程序化打开。 */
export function detectRecentInputSource(doc?: Document): InputSource {
  const targetDoc = doc ?? (typeof document !== "undefined" ? document : null);
  if (!targetDoc) return "programmatic";
  const s = getScheduler(targetDoc);
  const now = performance.now();
  const keyFresh = now - s.lastKeyAt <= KEYBOARD_WINDOW_MS;
  const ptrFresh = now - s.lastPointerAt <= KEYBOARD_WINDOW_MS;
  if (keyFresh && s.lastKeyAt >= s.lastPointerAt) return "keyboard";
  if (ptrFresh) return "pointer";
  return "programmatic";
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export interface PopupMotionHandle {
  /** 更新目标开关态（true 打开 / false 关闭）；可显式传入 inputSource。 */
  setOpen: (open: boolean, source?: InputSource) => void;
  /** 立即清理残留行内变量与未完成驱动。 */
  destroy: () => void;
}

/**
 * 给任意浮层容器（Reka UI / Radix UI / 自管面板）附加液态物理入场编排：
 * - 保留宿主本身 CSS 退场动画，绝不破坏上游 Presence 卸载与焦点恢复；
 * - 使用单调时钟对 `quick` 节拍封顶（250ms / 200ms）；
 * - 键盘触发与 `prefers-reduced-motion` 下直达终态零拖尾。
 */
export function attachPopupMotion(
  panelEl: HTMLElement,
  kind: PopupMotionKind,
  options: {
    getTempo?: () => MotionTempo;
    getSide?: () => "top" | "bottom" | "left" | "right";
    onFrame?: () => void;
  } = {},
): PopupMotionHandle {
  const openSpring: Spring = { x: 0, v: 0 };
  const crossSpring: Spring = { x: 0, v: 0 };
  const calmSpring: Spring = { x: 0, v: 0 };
  let cancelDrive: (() => void) | null = null;
  let startedAt = 0;
  let targetGoal = 0;
  let wroteInline = false;
  const touchedProps =
    kind === "rise"
      ? (["transform", "opacity", "filter"] as const)
      : (["translate", "scale", "opacity", "filter"] as const);
  let savedInline: Array<readonly [string, string, string]> | null = null;

  const snapshotInlineStyles = () => {
    if (wroteInline) return;
    savedInline = touchedProps.map((prop) => [
      prop,
      panelEl.style.getPropertyValue(prop),
      panelEl.style.getPropertyPriority(prop),
    ]);
    wroteInline = true;
  };

  const clearInlineStyles = () => {
    if (!wroteInline) return;
    wroteInline = false;
    if (savedInline) {
      for (const [prop, val, prio] of savedInline) {
        if (val) panelEl.style.setProperty(prop, val, prio);
        else panelEl.style.removeProperty(prop);
      }
      savedInline = null;
    } else {
      for (const prop of touchedProps) {
        panelEl.style.removeProperty(prop);
      }
    }
  };

  const settleOpen = () => {
    clearInlineStyles();
    // 保留 data-mw-motion="open" 持续屏蔽宿主 [data-state="open"] 的 CSS 入场关键帧，
    // 防止弹簧落稳移除属性时触发浏览器重播第二遍 CSS 入场动画（闪两下）。
    panelEl.setAttribute("data-mw-motion", "open");
  };

  const clearAll = () => {
    panelEl.removeAttribute("data-mw-motion");
    clearInlineStyles();
  };

  const applyFrame = (p: number, cross: number, calm: number) => {
    snapshotInlineStyles();
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const side = options.getSide?.() ?? (panelEl.getAttribute("data-side") as "top" | "bottom" | "left" | "right") ?? "bottom";
    const alongY = side === "top" || side === "bottom";

    // 使用 CSS 独立变换属性 translate / scale（不碰 transform），避免与 Floating UI / 居中位移冲突
    if (kind === "grow") {
      const { px, py } = computeGrowAxes(p, alongY);
      const sx = clamp(lerp(0.92, 1, px), 0.85, 1.04);
      const sy = clamp(lerp(0.86, 1, py), 0.8, 1.04);
      const dirY = side === "top" ? 6 : side === "bottom" ? -6 : 0;
      const dirX = side === "left" ? 6 : side === "right" ? -6 : 0;
      const tx = dirX * (1 - clamp(px));
      const ty = dirY * (1 - clamp(py));
      const soft = formatSafeBlur(
        MOTION_GROW.contentBlurPx * (1 - smoothstep(MOTION_GROW.contentFrom, MOTION_GROW.contentTo, clamp(p))),
        dpr,
      );
      panelEl.style.translate = `${tx.toFixed(2)}px ${ty.toFixed(2)}px`;
      panelEl.style.scale = `${sx.toFixed(4)} ${sy.toFixed(4)}`;
      panelEl.style.opacity = clamp(smoothstep(0, 0.35, p)).toFixed(3);
      if (soft) panelEl.style.filter = soft;
      else panelEl.style.removeProperty("filter");
    } else if (kind === "morph") {
      const sx = clamp(lerp(0.9, 1, alongY ? cross : p), 0.82, MOTION_MORPH.maxStretch);
      const sy = clamp(lerp(0.88, 1, alongY ? p : cross), 0.82, MOTION_MORPH.maxStretch);
      const ty = (side === "top" ? 5 : -5) * (1 - clamp(p));
      const soft = formatSafeBlur(MOTION_MORPH.contentBlurPx * (1 - clamp(calm)), dpr);
      panelEl.style.translate = `0px ${ty.toFixed(2)}px`;
      panelEl.style.scale = `${sx.toFixed(4)} ${sy.toFixed(4)}`;
      panelEl.style.opacity = clamp(smoothstep(0, 0.3, calm)).toFixed(3);
      if (soft) panelEl.style.filter = soft;
      else panelEl.style.removeProperty("filter");
    } else if (kind === "arrive") {
      const s = lerp(MOTION_ARRIVE.startScale, 1, p);
      const offset = MOTION_ARRIVE.startOffsetPx * (1 - p);
      const tx = side === "right" ? offset : side === "left" ? -offset : 0;
      const ty = side === "top" ? -offset : side === "bottom" ? offset : 0;
      const soft = formatSafeBlur(MOTION_ARRIVE.contentBlurPx * (1 - clamp(calm)), dpr);
      panelEl.style.translate = `${tx.toFixed(2)}px ${ty.toFixed(2)}px`;
      panelEl.style.scale = `${s.toFixed(4)}`;
      panelEl.style.opacity = clamp(smoothstep(0, 0.35, calm)).toFixed(3);
      if (soft) panelEl.style.filter = soft;
      else panelEl.style.removeProperty("filter");
    } else {
      // rise (Dialog / ConfirmHost)：宿主用 CSS `translate: -50% -50%` 居中，走 transform 与其叠加而不覆盖居中
      const s = lerp(MOTION_RISE.startScale, 1, p);
      const ty = MOTION_RISE.startOffsetY * (1 - p);
      const soft = formatSafeBlur(MOTION_RISE.contentBlurPx * (1 - clamp(calm)), dpr);
      panelEl.style.transform = `translate3d(0px, ${ty.toFixed(2)}px, 0px) scale(${s.toFixed(4)})`;
      panelEl.style.opacity = clamp(smoothstep(0, 0.4, calm)).toFixed(3);
      if (soft) panelEl.style.filter = soft;
      else panelEl.style.removeProperty("filter");
    }
    options.onFrame?.();
  };

  const setOpen = (open: boolean, explicitSource?: InputSource) => {
    cancelDrive?.();
    cancelDrive = null;
    targetGoal = open ? 1 : 0;

    if (!open) {
      // 关闭交由宿主 CSS 有限退场动画接管，确保 Reka / Radix Presence 卸载与焦点归位零冲突
      clearAll();
      openSpring.x = openSpring.v = crossSpring.x = crossSpring.v = calmSpring.x = calmSpring.v = 0;
      return;
    }

    const source = explicitSource ?? detectRecentInputSource(panelEl.ownerDocument);
    if (prefersReducedMotion() || source === "keyboard") {
      openSpring.x = crossSpring.x = calmSpring.x = 1;
      openSpring.v = crossSpring.v = calmSpring.v = 0;
      settleOpen();
      return;
    }

    const tempo = options.getTempo?.() ?? getFrostConfig().tempo;
    const deadlineMs = MOTION_DEADLINE_MS[tempo].open;
    startedAt = performance.now();
    openSpring.x = 0.02;
    crossSpring.x = 0.02;
    calmSpring.x = 0.02;
    openSpring.v = crossSpring.v = calmSpring.v = 0;
    panelEl.setAttribute("data-mw-motion", "entering");
    applyFrame(openSpring.x, crossSpring.x, calmSpring.x);

    cancelDrive = driveMotion((dt, now) => {
      if (!panelEl.isConnected || targetGoal === 0) {
        clearAll();
        return false;
      }
      if (prefersReducedMotion() || now - startedAt >= deadlineMs) {
        openSpring.x = crossSpring.x = calmSpring.x = 1;
        openSpring.v = crossSpring.v = calmSpring.v = 0;
        settleOpen();
        options.onFrame?.();
        return false;
      }

      const quick = tempo === "quick";
      let moving = false;
      if (kind === "grow") {
        const period = quick ? MOTION_GROW.quickOpenPeriod : MOTION_GROW.openPeriod;
        moving = stepSpring(
          openSpring,
          1,
          { omega: (2 * Math.PI) / period, zeta: 1 - MOTION_GROW.openBounce },
          dt,
        );
        crossSpring.x = openSpring.x;
        calmSpring.x = openSpring.x;
      } else if (kind === "morph") {
        const stepDt = quick ? dt * MOTION_MORPH.quickScale : dt;
        const m1 = stepSpring(
          openSpring,
          1,
          { omega: MOTION_MORPH.openSpeed, zeta: MOTION_MORPH.openDamping },
          stepDt,
        );
        const m2 = stepSpring(
          crossSpring,
          1,
          { omega: MOTION_MORPH.crossSpeed, zeta: MOTION_MORPH.crossDamping },
          stepDt,
        );
        const m3 = stepSpring(calmSpring, 1, { omega: MOTION_MORPH.calmSpeed, zeta: 1 }, stepDt);
        moving = m1 || m2 || m3;
      } else if (kind === "arrive") {
        const cfg = quick ? MOTION_ARRIVE.openQuick : MOTION_ARRIVE.open;
        const m1 = stepSpring(openSpring, 1, cfg, dt);
        const m2 = stepSpring(calmSpring, 1, { omega: cfg.omega, zeta: 1 }, dt);
        crossSpring.x = openSpring.x;
        moving = m1 || m2;
      } else {
        const cfg = quick ? MOTION_RISE.openQuick : MOTION_RISE.open;
        const m1 = stepSpring(openSpring, 1, cfg, dt);
        const m2 = stepSpring(calmSpring, 1, { omega: cfg.omega, zeta: 1 }, dt);
        crossSpring.x = openSpring.x;
        moving = m1 || m2;
      }

      if (!moving) {
        settleOpen();
        options.onFrame?.();
        return false;
      }
      applyFrame(openSpring.x, crossSpring.x, calmSpring.x);
      return true;
    }, panelEl.ownerDocument);
  };

  return {
    setOpen,
    destroy: () => {
      cancelDrive?.();
      cancelDrive = null;
      clearAll();
    },
  };
}

/* ── M2 · 轨内归属游走（Tabs / SelectButton） ───────────────────────────────── */

export interface RailIndicatorOptions {
  /** 选中项选择器 */
  activeSelector: string;
  /** pill：胶囊背景滑块（SelectButton）；underline：底线/侧线滑块（TabList） */
  mode: "pill" | "underline";
  /** 返回 true 时暂停并隐藏游走指示物（如 SelectButton 多选模式） */
  isDisabled?: () => boolean;
}

export interface RailIndicatorHandle {
  sync: (instant?: boolean) => void;
  destroy: () => void;
}

export function attachRailIndicator(
  railEl: HTMLElement,
  options: RailIndicatorOptions,
): RailIndicatorHandle {
  const doc = railEl.ownerDocument;
  const indicator = doc.createElement("span");
  indicator.className =
    options.mode === "pill" ? "mw-select-button__indicator" : "mw-tab-list__indicator";
  indicator.setAttribute("aria-hidden", "true");
  railEl.appendChild(indicator);

  const sx: Spring = { x: 0, v: 0 };
  const sy: Spring = { x: 0, v: 0 };
  const sw: Spring = { x: 0, v: 0 };
  const sh: Spring = { x: 0, v: 0 };
  let target = { x: 0, y: 0, w: 0, h: 0 };
  let initialized = false;
  let cancelDrive: (() => void) | null = null;
  let destroyed = false;

  const hide = () => {
    cancelDrive?.();
    cancelDrive = null;
    initialized = false;
    railEl.removeAttribute("data-mw-rail-ready");
    indicator.style.opacity = "0";
  };

  const applyBox = (x: number, y: number, w: number, h: number, vertical: boolean) => {
    if (options.mode === "pill") {
      indicator.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
      indicator.style.width = `${Math.max(0, w).toFixed(2)}px`;
      indicator.style.height = `${Math.max(0, h).toFixed(2)}px`;
    } else if (vertical) {
      indicator.style.translate = `0px ${y.toFixed(2)}px`;
      indicator.style.height = `${Math.max(0, h).toFixed(2)}px`;
      indicator.style.removeProperty("width");
    } else {
      indicator.style.translate = `${x.toFixed(2)}px 0px`;
      indicator.style.width = `${Math.max(0, w).toFixed(2)}px`;
      indicator.style.removeProperty("height");
    }
    indicator.style.opacity = "1";
    railEl.setAttribute("data-mw-rail-ready", "1");
  };

  const syncWrapped = () => {
    if (options.mode !== "pill") return;
    const items = railEl.querySelectorAll<HTMLElement>(".mw-select-button__item");
    if (items.length < 2) {
      railEl.removeAttribute("data-mw-rail-wrapped");
      return;
    }
    let minTop = Infinity;
    let maxTop = -Infinity;
    for (const item of items) {
      if (item.offsetHeight <= 0) continue;
      if (item.offsetTop < minTop) minTop = item.offsetTop;
      if (item.offsetTop > maxTop) maxTop = item.offsetTop;
    }
    if (maxTop - minTop > 4) railEl.setAttribute("data-mw-rail-wrapped", "1");
    else railEl.removeAttribute("data-mw-rail-wrapped");
  };

  const sync = (instant = false) => {
    if (destroyed) return;
    syncWrapped();
    if (options.isDisabled?.()) {
      hide();
      return;
    }
    const active = railEl.querySelector<HTMLElement>(options.activeSelector);
    if (!active) {
      hide();
      return;
    }
    const w = active.offsetWidth;
    const h = active.offsetHeight;
    if (!(w > 0 && h > 0)) {
      hide();
      return;
    }
    const vertical =
      railEl.getAttribute("aria-orientation") === "vertical" ||
      active.getAttribute("data-orientation") === "vertical";
    const x = active.offsetLeft;
    let y = active.offsetTop;
    let targetH = h;
    if (options.mode === "underline" && vertical) {
      // 对齐 .mw-tab[data-orientation="vertical"]::after 的 inset-block: var(--space-1)
      const cs = doc.defaultView?.getComputedStyle(railEl);
      const rawInset = cs ? Number.parseFloat(cs.getPropertyValue("--space-1")) : 4;
      const inset = Number.isFinite(rawInset) && rawInset > 0 ? Math.min(rawInset, h * 0.25) : Math.min(4, h * 0.25);
      y += inset;
      targetH = Math.max(0, h - inset * 2);
    }

    target = { x, y, w, h: targetH };

    if (!initialized || instant || prefersReducedMotion()) {
      cancelDrive?.();
      cancelDrive = null;
      sx.x = x;
      sy.x = y;
      sw.x = w;
      sh.x = targetH;
      sx.v = sy.v = sw.v = sh.v = 0;
      initialized = true;
      applyBox(x, y, w, targetH, vertical);
      return;
    }

    if (
      Math.abs(sx.x - x) < 0.25 &&
      Math.abs(sy.x - y) < 0.25 &&
      Math.abs(sw.x - w) < 0.25 &&
      Math.abs(sh.x - targetH) < 0.25
    ) {
      applyBox(x, y, w, targetH, vertical);
      return;
    }

    cancelDrive?.();
    cancelDrive = driveMotion((dt) => {
      if (destroyed || !railEl.isConnected) return false;
      if (prefersReducedMotion()) {
        sx.x = target.x;
        sy.x = target.y;
        sw.x = target.w;
        sh.x = target.h;
        sx.v = sy.v = sw.v = sh.v = 0;
        applyBox(target.x, target.y, target.w, target.h, vertical);
        return false;
      }
      const cfg =
        getFrostConfig().tempo === "quick" ? MOTION_RAIL.moveQuick : MOTION_RAIL.move;
      const m1 = stepSpring(sx, target.x, cfg, dt);
      const m2 = stepSpring(sy, target.y, cfg, dt);
      const m3 = stepSpring(sw, target.w, { omega: cfg.omega, zeta: 0.95 }, dt);
      const m4 = stepSpring(sh, target.h, { omega: cfg.omega, zeta: 0.95 }, dt);
      applyBox(sx.x, sy.x, sw.x, sh.x, vertical);
      return m1 || m2 || m3 || m4;
    }, doc);
  };

  let mo: MutationObserver | null = null;
  if (typeof MutationObserver !== "undefined") {
    mo = new MutationObserver(() => sync(false));
    mo.observe(railEl, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-state", "class", "aria-selected", "aria-pressed", "aria-orientation"],
    });
  }

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(() => sync(true));
    ro.observe(railEl);
  }

  sync(true);

  return {
    sync,
    destroy: () => {
      destroyed = true;
      cancelDrive?.();
      cancelDrive = null;
      mo?.disconnect();
      ro?.disconnect();
      railEl.removeAttribute("data-mw-rail-ready");
      railEl.removeAttribute("data-mw-rail-wrapped");
      indicator.remove();
    },
  };
}

/* ── M3 · 手风琴块级弹簧形变（Accordion part） ──────────────────────────────── */

export interface AccordionMotionHandle {
  setOpen: (open: boolean, instant?: boolean) => void;
  destroy: () => void;
}

export function attachAccordionMotion(contentEl: HTMLElement): AccordionMotionHandle {
  const heightSpring: Spring = { x: 0, v: 0 };
  let cancelDrive: (() => void) | null = null;
  let currentOpen = false;
  let destroyed = false;

  const getInner = () => contentEl.querySelector<HTMLElement>(".mw-accordion__content-inner");

  const clearInner = () => {
    const inner = getInner();
    if (!inner) return;
    inner.style.removeProperty("opacity");
    inner.style.removeProperty("translate");
    inner.style.removeProperty("filter");
  };

  const applyInstant = (open: boolean) => {
    cancelDrive?.();
    cancelDrive = null;
    currentOpen = open;
    contentEl.inert = !open;
    if (open) contentEl.setAttribute("data-mw-motion", "open");
    else contentEl.removeAttribute("data-mw-motion");
    contentEl.style.removeProperty("height");
    contentEl.style.removeProperty("overflow");
    contentEl.style.display = open ? "" : "none";
    clearInner();
    heightSpring.v = 0;
    heightSpring.x = open ? contentEl.scrollHeight : 0;
  };

  const setOpen = (open: boolean, instant = false) => {
    if (destroyed) return;
    if (instant || prefersReducedMotion()) {
      applyInstant(open);
      return;
    }
    if (open === currentOpen && !cancelDrive) return;

    const wasHidden = contentEl.style.display === "none";
    const startHeight = wasHidden ? 0 : contentEl.getBoundingClientRect().height;
    contentEl.style.display = "";
    const inner = getInner();
    const fullHeight = Math.max(contentEl.scrollHeight, inner?.scrollHeight ?? 0);

    // 无真实布局高度（如 Happy DOM 单测环境）直接同步落位，保证测试确定性
    if (!(fullHeight > 0)) {
      applyInstant(open);
      return;
    }

    currentOpen = open;
    contentEl.inert = !open;
    if (!cancelDrive) {
      heightSpring.x = startHeight;
      heightSpring.v = 0;
    }
    const targetH = open ? fullHeight : 0;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;

    contentEl.setAttribute("data-mw-motion", "entering");
    contentEl.style.overflow = "hidden";
    contentEl.style.height = `${Math.max(0, heightSpring.x).toFixed(2)}px`;

    cancelDrive?.();
    cancelDrive = driveMotion((dt) => {
      if (destroyed || !contentEl.isConnected) return false;
      if (prefersReducedMotion()) {
        applyInstant(currentOpen);
        return false;
      }
      const quick = getFrostConfig().tempo === "quick";
      const cfg = quick
        ? MOTION_SPRINGS.accordionQuickBounce
        : MOTION_SPRINGS.accordionBounce;
      const moving = stepSpring(heightSpring, targetH, cfg, dt);
      const h = Math.max(0, heightSpring.x);
      contentEl.style.height = `${h.toFixed(2)}px`;

      if (inner) {
        const ratio = clamp(h / Math.max(fullHeight, 1));
        inner.style.opacity = clamp(smoothstep(0.08, 0.85, ratio)).toFixed(3);
        inner.style.translate = `0px ${((1 - ratio) * -6).toFixed(2)}px`;
        const soft = formatSafeBlur(2.2 * (1 - ratio), dpr);
        if (soft) inner.style.filter = soft;
        else inner.style.removeProperty("filter");
      }

      if (!moving) {
        cancelDrive = null;
        if (currentOpen) contentEl.setAttribute("data-mw-motion", "open");
        else contentEl.removeAttribute("data-mw-motion");
        contentEl.style.removeProperty("height");
        contentEl.style.removeProperty("overflow");
        clearInner();
        if (!currentOpen) {
          contentEl.style.display = "none";
        }
        return false;
      }
      return true;
    }, contentEl.ownerDocument);
  };

  return {
    setOpen,
    destroy: () => {
      destroyed = true;
      cancelDrive?.();
      cancelDrive = null;
      contentEl.inert = false;
      contentEl.removeAttribute("data-mw-motion");
      contentEl.style.removeProperty("height");
      contentEl.style.removeProperty("overflow");
      clearInner();
    },
  };
}

/* ── M2 · 开关物理弹簧与按压拉伸（ToggleSwitch） ─────────────────────────────── */

export interface SwitchMotionHandle {
  setChecked: (checked: boolean, instant?: boolean) => void;
  destroy: () => void;
}

export function attachSwitchMotion(
  rootEl: HTMLElement,
  thumbEl: HTMLElement,
): SwitchMotionHandle {
  const pos: Spring = { x: 0, v: 0 };
  const press: Spring = { x: 0, v: 0 };
  let target = 0;
  let pressed = false;
  let cancelDrive: (() => void) | null = null;
  let destroyed = false;
  const ac = new AbortController();

  const measureTravel = () => {
    const rw = rootEl.clientWidth;
    const tw = thumbEl.offsetWidth;
    if (!(rw > 0 && tw > 0)) return 0;
    const cs = getComputedStyle(rootEl);
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    return Math.max(0, rw - pad - tw);
  };

  const clearMotion = () => {
    rootEl.removeAttribute("data-mw-switch-motion");
    thumbEl.style.removeProperty("transform");
  };

  const render = () => {
    const travel = measureTravel();
    if (!(travel > 0)) {
      clearMotion();
      return;
    }
    const p = clamp(press.x, 0, 1.2);
    const sx = 1 + p * 0.16;
    const sy = 1 - p * 0.06;
    const x = pos.x * travel;
    rootEl.setAttribute("data-mw-switch-motion", "1");
    thumbEl.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
  };

  const kick = () => {
    if (
      destroyed ||
      prefersReducedMotion() ||
      rootEl.hasAttribute("data-mw-lens-ready") ||
      !(measureTravel() > 0)
    ) {
      pos.x = target;
      pos.v = 0;
      press.x = 0;
      press.v = 0;
      clearMotion();
      return;
    }
    if (cancelDrive) return;
    cancelDrive = driveMotion((dt) => {
      if (destroyed || !rootEl.isConnected) {
        cancelDrive = null;
        return false;
      }
      if (prefersReducedMotion()) {
        pos.x = target;
        pos.v = 0;
        press.x = 0;
        press.v = 0;
        cancelDrive = null;
        clearMotion();
        return false;
      }
      const quick = getFrostConfig().tempo === "quick";
      const posCfg = quick ? MOTION_SPRINGS.slideQuick : { omega: 16, zeta: 0.72 };
      const travelling = Math.abs(pos.x - target) > 0.08;
      const m1 = stepSpring(pos, target, posCfg, dt);
      const m2 = stepSpring(press, pressed || travelling ? 1 : 0, { omega: 26, zeta: 0.8 }, dt);
      if (!m1 && !m2) {
        cancelDrive = null;
        clearMotion();
        return false;
      }
      render();
      return true;
    }, rootEl.ownerDocument);
  };

  rootEl.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || rootEl.hasAttribute("data-disabled") || rootEl.hasAttribute("data-readonly")) return;
      pressed = true;
      kick();
    },
    { passive: true, signal: ac.signal },
  );
  const release = () => {
    if (!pressed) return;
    pressed = false;
    kick();
  };
  rootEl.addEventListener("pointerup", release, { passive: true, signal: ac.signal });
  rootEl.addEventListener("pointercancel", release, { passive: true, signal: ac.signal });
  rootEl.addEventListener("pointerleave", release, { passive: true, signal: ac.signal });

  const setChecked = (checked: boolean, instant = false) => {
    target = checked ? 1 : 0;
    if (instant || prefersReducedMotion() || !(measureTravel() > 0)) {
      pos.x = target;
      pos.v = 0;
      clearMotion();
      return;
    }
    kick();
  };

  return {
    setChecked,
    destroy: () => {
      destroyed = true;
      ac.abort();
      cancelDrive?.();
      cancelDrive = null;
      clearMotion();
    },
  };
}

/* ── M2 · 滑块物理按压微胀与速率形变（Slider） ─────────────────────────────── */

export function attachSliderMotion(rootEl: HTMLElement): () => void {
  const swell: Spring = { x: 0, v: 0 };
  const vel: Spring = { x: 0, v: 0 };
  let pressed = false;
  let lastClient = 0;
  let lastTime = 0;
  let cancelDrive: (() => void) | null = null;
  let destroyed = false;
  const ac = new AbortController();

  const apply = () => {
    const s = 1 + clamp(swell.x, -0.05, 0.14) * 0.65;
    const stretch = clamp(Math.abs(vel.x), 0, 0.06);
    const vertical = rootEl.classList.contains("mw-slider--vertical");
    const sx = vertical ? s - stretch * 0.5 : s + stretch;
    const sy = vertical ? s + stretch : s - stretch * 0.5;
    rootEl.style.setProperty("--mw-slider-thumb-sx", sx.toFixed(4));
    rootEl.style.setProperty("--mw-slider-thumb-sy", sy.toFixed(4));
  };

  const clear = () => {
    rootEl.style.removeProperty("--mw-slider-thumb-sx");
    rootEl.style.removeProperty("--mw-slider-thumb-sy");
  };

  const kick = () => {
    if (destroyed || prefersReducedMotion() || rootEl.hasAttribute("data-mw-lens-ready")) {
      clear();
      return;
    }
    if (cancelDrive) return;
    cancelDrive = driveMotion((dt) => {
      if (destroyed || !rootEl.isConnected) {
        cancelDrive = null;
        return false;
      }
      if (prefersReducedMotion() || rootEl.hasAttribute("data-mw-lens-ready")) {
        cancelDrive = null;
        clear();
        return false;
      }
      const m1 = stepSpring(swell, pressed ? 0.12 : 0, MOTION_SPRINGS.press, dt);
      const m2 = stepSpring(vel, 0, { omega: 24, zeta: 0.85 }, dt);
      if (!m1 && !m2) {
        cancelDrive = null;
        clear();
        return false;
      }
      apply();
      return true;
    }, rootEl.ownerDocument);
  };

  rootEl.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || rootEl.hasAttribute("data-disabled") || rootEl.hasAttribute("data-readonly")) return;
      pressed = true;
      lastClient = rootEl.classList.contains("mw-slider--vertical") ? e.clientY : e.clientX;
      lastTime = e.timeStamp;
      kick();
    },
    { passive: true, signal: ac.signal },
  );

  rootEl.addEventListener(
    "pointermove",
    (e) => {
      if (!pressed) return;
      const cur = rootEl.classList.contains("mw-slider--vertical") ? e.clientY : e.clientX;
      const dtMs = Math.max(4, e.timeStamp - lastTime);
      const speed = (cur - lastClient) / dtMs;
      vel.x = clamp(vel.x * 0.5 + speed * 0.035, -0.06, 0.06);
      lastClient = cur;
      lastTime = e.timeStamp;
      kick();
    },
    { passive: true, signal: ac.signal },
  );

  const release = () => {
    if (!pressed) return;
    pressed = false;
    kick();
  };
  rootEl.addEventListener("pointerup", release, { passive: true, signal: ac.signal });
  rootEl.addEventListener("pointercancel", release, { passive: true, signal: ac.signal });

  return () => {
    destroyed = true;
    ac.abort();
    cancelDrive?.();
    cancelDrive = null;
    clear();
  };
}

/* ── M1 · 按钮触觉按压光 + 可选实验性果冻拖拽（Button PULL） ──────────────────── */

export function attachButtonMotion(btnEl: HTMLElement): () => void {
  const pullX: Spring = { x: 0, v: 0 };
  const pullY: Spring = { x: 0, v: 0 };
  let targetX = 0;
  let targetY = 0;
  let startX = 0;
  let startY = 0;
  let pulling = false;
  let cancelDrive: (() => void) | null = null;
  let destroyed = false;
  const ac = new AbortController();

  const clearPull = () => {
    btnEl.style.removeProperty("translate");
    btnEl.style.removeProperty("scale");
  };

  const kick = () => {
    if (destroyed || prefersReducedMotion()) {
      clearPull();
      return;
    }
    if (cancelDrive) return;
    cancelDrive = driveMotion((dt) => {
      if (destroyed || !btnEl.isConnected) {
        cancelDrive = null;
        return false;
      }
      const cfg = pulling ? MOTION_SPRINGS.drag : MOTION_SPRINGS.press;
      const m1 = stepSpring(pullX, targetX, cfg, dt);
      const m2 = stepSpring(pullY, targetY, cfg, dt);
      if (!m1 && !m2 && !pulling) {
        cancelDrive = null;
        clearPull();
        return false;
      }
      const stretchX = 1 + Math.abs(pullX.x) * 0.004 - Math.abs(pullY.x) * 0.002;
      const stretchY = 1 + Math.abs(pullY.x) * 0.004 - Math.abs(pullX.x) * 0.002;
      btnEl.style.translate = `${pullX.x.toFixed(2)}px ${pullY.x.toFixed(2)}px`;
      btnEl.style.scale = `${stretchX.toFixed(4)} ${stretchY.toFixed(4)}`;
      return m1 || m2 || pulling;
    }, btnEl.ownerDocument);
  };

  const updatePointerGlow = (e: PointerEvent) => {
    const rect = btnEl.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return;
    const rx = clamp((e.clientX - rect.left) / rect.width) * 100;
    const ry = clamp((e.clientY - rect.top) / rect.height) * 100;
    btnEl.style.setProperty("--mw-press-x", `${rx.toFixed(1)}%`);
    btnEl.style.setProperty("--mw-press-y", `${ry.toFixed(1)}%`);
  };

  btnEl.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || btnEl.hasAttribute("data-disabled") || btnEl.hasAttribute("disabled")) return;
      updatePointerGlow(e);
      btnEl.setAttribute("data-mw-pressed", "1");
      if (getFrostConfig().experimental.pull) {
        pulling = true;
        startX = e.clientX;
        startY = e.clientY;
        targetX = 0;
        targetY = 0;
        kick();
      }
    },
    { passive: true, signal: ac.signal },
  );

  btnEl.addEventListener(
    "pointermove",
    (e) => {
      if (!pulling) return;
      updatePointerGlow(e);
      targetX = rubberBand(e.clientX - startX, 10, 0.5);
      targetY = rubberBand(e.clientY - startY, 6, 0.5);
      kick();
    },
    { passive: true, signal: ac.signal },
  );

  const release = () => {
    btnEl.removeAttribute("data-mw-pressed");
    if (!pulling) return;
    pulling = false;
    targetX = 0;
    targetY = 0;
    kick();
  };
  btnEl.addEventListener("pointerup", release, { passive: true, signal: ac.signal });
  btnEl.addEventListener("pointercancel", release, { passive: true, signal: ac.signal });
  btnEl.addEventListener("pointerleave", release, { passive: true, signal: ac.signal });

  return () => {
    destroyed = true;
    ac.abort();
    cancelDrive?.();
    cancelDrive = null;
    btnEl.removeAttribute("data-mw-pressed");
    btnEl.style.removeProperty("--mw-press-x");
    btnEl.style.removeProperty("--mw-press-y");
    clearPull();
  };
}

/* ── M1 · 原语：MwReveal 测宽推开 & MwSwap 柔焦显影 ─────────────────────────── */

export interface RevealMotionHandle {
  setOpen: (open: boolean, instant?: boolean) => void;
  destroy: () => void;
}

export function attachRevealMotion(
  wrapEl: HTMLElement,
  innerEl: HTMLElement,
  axis: "width" | "height" = "width",
): RevealMotionHandle {
  const sizeSpring: Spring = { x: 0, v: 0 };
  let cancelDrive: (() => void) | null = null;
  let currentOpen = false;
  let destroyed = false;

  const prop = axis === "height" ? "height" : "width";
  const measure = () => (axis === "height" ? innerEl.scrollHeight : innerEl.scrollWidth);

  const applyStatic = (open: boolean) => {
    cancelDrive?.();
    cancelDrive = null;
    currentOpen = open;
    wrapEl.style.overflow = open ? "" : "hidden";
    wrapEl.style[prop] = open ? "" : "0px";
    innerEl.style.opacity = open ? "1" : "0";
    innerEl.style.removeProperty("translate");
    innerEl.style.removeProperty("filter");
    sizeSpring.v = 0;
    sizeSpring.x = open ? measure() : 0;
  };

  const setOpen = (open: boolean, instant = false) => {
    if (destroyed) return;
    if (instant || prefersReducedMotion()) {
      applyStatic(open);
      return;
    }
    const full = measure();
    if (!(full > 0)) {
      applyStatic(open);
      return;
    }
    const start = wrapEl.getBoundingClientRect()[prop];
    currentOpen = open;
    if (!cancelDrive) {
      sizeSpring.x = start;
      sizeSpring.v = 0;
    }
    const target = open ? full : 0;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    wrapEl.style.overflow = "hidden";
    wrapEl.style[prop] = `${Math.max(0, sizeSpring.x).toFixed(2)}px`;

    cancelDrive?.();
    cancelDrive = driveMotion((dt) => {
      if (destroyed || !wrapEl.isConnected) return false;
      if (prefersReducedMotion()) {
        applyStatic(currentOpen);
        return false;
      }
      const cfg =
        getFrostConfig().tempo === "quick" ? MOTION_REVEAL.openQuick : MOTION_REVEAL.open;
      const moving = stepSpring(sizeSpring, target, cfg, dt);
      const cur = Math.max(0, sizeSpring.x);
      const ratio = clamp(cur / Math.max(full, 1));
      wrapEl.style[prop] = `${cur.toFixed(2)}px`;
      innerEl.style.opacity = clamp(smoothstep(0.15, 0.9, ratio)).toFixed(3);
      const shift = (1 - ratio) * -4;
      innerEl.style.translate =
        axis === "height" ? `0px ${shift.toFixed(2)}px` : `${shift.toFixed(2)}px 0px`;
      const soft = formatSafeBlur(MOTION_REVEAL.contentBlurPx * (1 - ratio), dpr);
      if (soft) innerEl.style.filter = soft;
      else innerEl.style.removeProperty("filter");

      if (!moving) {
        cancelDrive = null;
        applyStatic(currentOpen);
        return false;
      }
      return true;
    }, wrapEl.ownerDocument);
  };

  return {
    setOpen,
    destroy: () => {
      destroyed = true;
      cancelDrive?.();
      cancelDrive = null;
      wrapEl.style.removeProperty("overflow");
      wrapEl.style.removeProperty(prop);
      innerEl.style.removeProperty("opacity");
      innerEl.style.removeProperty("translate");
      innerEl.style.removeProperty("filter");
    },
  };
}

export function playSwapMotion(
  el: HTMLElement,
  mode: "blur" | "fade" | "slide" = "blur",
): () => void {
  if (prefersReducedMotion()) return () => {};
  const spring: Spring = { x: 0, v: 0 };
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const startedAt = performance.now();

  const clear = () => {
    el.style.removeProperty("opacity");
    el.style.removeProperty("translate");
    el.style.removeProperty("filter");
  };

  const apply = (p: number) => {
    const t = clamp(p);
    el.style.opacity = clamp(smoothstep(0, 0.7, t)).toFixed(3);
    if (mode === "slide" || mode === "blur") {
      el.style.translate = `0px ${((1 - t) * 4).toFixed(2)}px`;
    }
    if (mode === "blur") {
      const soft = formatSafeBlur(3.2 * (1 - t), dpr);
      if (soft) el.style.filter = soft;
      else el.style.removeProperty("filter");
    }
  };

  apply(0);
  const cancel = driveMotion((dt, now) => {
    if (!el.isConnected) return false;
    const quick = getFrostConfig().tempo === "quick";
    const deadline = quick ? 200 : 340;
    if (prefersReducedMotion() || now - startedAt >= deadline) {
      clear();
      return false;
    }
    const cfg = quick ? { omega: 28, zeta: 0.94 } : { omega: 18, zeta: 0.92 };
    const moving = stepSpring(spring, 1, cfg, dt);
    if (!moving) {
      clear();
      return false;
    }
    apply(spring.x);
    return true;
  }, el.ownerDocument);

  return () => {
    cancel();
    clear();
  };
}

/* ── Batch B · Toast 侧滑关闭 & InputText 校验轻抖 ─────────────────────────────── */

const TOAST_SWIPE_THRESHOLD_PX = 72;
const TOAST_SWIPE_FLICK_SPEED = 0.35;

export function attachToastSwipe(
  cardEl: HTMLElement,
  options: { onDismiss: () => void; isEnabled?: () => boolean },
): () => void {
  const ac = new AbortController();
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let startT = 0;
  let dx = 0;
  let swiping = false;
  let dismissTimer: ReturnType<typeof setTimeout> | null = null;

  const resetVisual = () => {
    delete cardEl.dataset.mwSwiping;
    cardEl.style.removeProperty("translate");
    cardEl.style.removeProperty("opacity");
    cardEl.style.removeProperty("transition");
  };

  cardEl.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || pointerId !== null || options.isEnabled?.() === false) return;
      const target = e.target as Element | null;
      if (target?.closest("button, a, input, select, textarea")) return;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startT = e.timeStamp;
      dx = 0;
      swiping = false;
    },
    { signal: ac.signal },
  );

  cardEl.addEventListener(
    "pointermove",
    (e) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      const nextDx = e.clientX - startX;
      const nextDy = e.clientY - startY;
      if (!swiping) {
        if (Math.abs(nextDx) < 6) return;
        if (Math.abs(nextDy) > Math.abs(nextDx)) {
          pointerId = null;
          return;
        }
        swiping = true;
        cardEl.dataset.mwSwiping = "1";
        cardEl.style.transition = "none";
        try {
          cardEl.setPointerCapture(e.pointerId);
        } catch {
          // 测试 DOM 降级
        }
      }
      dx = nextDx;
      cardEl.style.translate = `${dx.toFixed(1)}px 0px`;
      cardEl.style.opacity = clamp(1 - Math.abs(dx) / 220, 0.15, 1).toFixed(3);
    },
    { signal: ac.signal },
  );

  const finish = (e: PointerEvent) => {
    if (pointerId === null || e.pointerId !== pointerId) return;
    const wasSwiping = swiping;
    const finalDx = dx;
    const dtMs = Math.max(1, e.timeStamp - startT);
    const speed = Math.abs(finalDx) / dtMs;
    pointerId = null;
    swiping = false;
    dx = 0;

    if (cardEl.hasPointerCapture?.(e.pointerId)) {
      try {
        cardEl.releasePointerCapture(e.pointerId);
      } catch {
        // 忽略
      }
    }
    if (!wasSwiping) return;

    const shouldDismiss =
      e.type !== "pointercancel" &&
      (Math.abs(finalDx) >= TOAST_SWIPE_THRESHOLD_PX ||
        (Math.abs(finalDx) >= 28 && speed >= TOAST_SWIPE_FLICK_SPEED));

    if (shouldDismiss) {
      const sign = finalDx >= 0 ? 1 : -1;
      cardEl.style.transition = "translate 130ms ease-out, opacity 130ms ease-out";
      cardEl.style.translate = `${sign * 260}px 0px`;
      cardEl.style.opacity = "0";
      dismissTimer = setTimeout(() => {
        dismissTimer = null;
        options.onDismiss();
      }, 130);
      return;
    }

    cardEl.style.transition = "translate 180ms cubic-bezier(0.236, 0.618, 0.382, 1), opacity 180ms ease";
    cardEl.style.translate = "0px 0px";
    cardEl.style.opacity = "1";
    dismissTimer = setTimeout(() => {
      dismissTimer = null;
      resetVisual();
    }, 190);
  };

  const win = cardEl.ownerDocument.defaultView;
  const abortGesture = () => {
    if (pointerId === null) return;
    const wasSwiping = swiping;
    pointerId = null;
    swiping = false;
    dx = 0;
    if (wasSwiping) resetVisual();
  };

  cardEl.addEventListener("pointerup", finish, { signal: ac.signal });
  cardEl.addEventListener("pointercancel", finish, { signal: ac.signal });
  cardEl.addEventListener("lostpointercapture", abortGesture, { signal: ac.signal });
  win?.addEventListener("pointerup", finish, { signal: ac.signal });
  win?.addEventListener("pointercancel", finish, { signal: ac.signal });
  win?.addEventListener("blur", abortGesture, { signal: ac.signal });

  return () => {
    if (dismissTimer) {
      clearTimeout(dismissTimer);
      dismissTimer = null;
    }
    ac.abort();
    resetVisual();
  };
}

/** 输入框校验失败时的克制横向微抖（200ms，reduced-motion 下跳过）。 */
export function triggerInputShake(el: HTMLElement): void {
  if (prefersReducedMotion() || typeof el.animate !== "function") return;
  el.animate(
    [
      { transform: "translateX(0px)" },
      { transform: "translateX(-2.5px)" },
      { transform: "translateX(2.5px)" },
      { transform: "translateX(-2px)" },
      { transform: "translateX(2px)" },
      { transform: "translateX(0px)" },
    ],
    { duration: 200, easing: "ease-in" },
  );
}
