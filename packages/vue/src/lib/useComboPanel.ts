// A lightweight dropdown-panel controller for combobox-style widgets
// (SearchableSelect / SearchableMultiSelect) and small anchored popovers
// (章节编号浮层). A focus-driven "type to filter" flow needs a panel that never
// dismisses itself mid-typing, so these widgets manage their own teleported panel:
//   • opens on focus/click, stays open while typing in the trigger's input,
//   • closes only on outside pointerdown, Escape, or an explicit call,
//   • positions with fixed coords (flips above when there's no room below) and
//     RE-ALIGNS on scroll/resize — the panel follows its anchor instead of
//     blocking the page behind a full-screen backdrop.
//
// The anchor is either a static element ref (combobox) or a rect getter
// (decoration widgets whose DOM node is rebuilt on every transaction — the
// getter re-resolves the live rect on each scroll frame).
import { onBeforeUnmount, onDeactivated, ref, type Ref } from "vue";
import { isTopOverlaySlot, resolveAnchorOverlayZ, useOverlayLayer } from "./overlay-layer.js";

export type ComboPanelAnchor = Ref<HTMLElement | null> | (() => DOMRect | null);

export type ComboPanelPlacement = "bottom" | "right";

export interface ComboPanelOptions {
  /**
   * 面板 z-index 的回落值：正常打开时由 overlay-layer.ts 统一分配动态层级，
   * 仅未分配槽位时使用。
   */
  zIndex?: number;
  /**
   * "bottom" (default) opens below the anchor and flips above when there is no
   * room. "right" opens beside the anchor's right edge — for popovers whose
   * anchor column carries MORE clickable markers below it (章节号 / 列表 marker
   * widget): opening below would cover the numbers of the following blocks and
   * make them unclickable while the panel is open.
   *
   * 传函数 = 每次定位现算：同一个面板被不同入口打开时放置方式不同（点正文里
   * 的号要向右开，点工具栏按钮要在按钮下方开）。放置方式跟着**入口**走，不跟
   * 着面板走——面板只有一个，入口有好几个。
   */
  placement?: ComboPanelPlacement | (() => ComboPanelPlacement);
  /**
   * 面板最小宽度是否跟随触发器宽度（默认 true，供 Select / Combobox 下拉列表与框等宽）。
   * 日历等固定网格浮层传 false，避免触发器 fluid 时把面板一起拉宽。
   */
  matchTriggerWidth?: boolean;
}

export function useComboPanel(
  anchor: ComboPanelAnchor,
  panel: Ref<HTMLElement | null>,
  options: ComboPanelOptions = {},
) {
  const open = ref(false);
  const layer = useOverlayLayer(() => open.value);
  const panelStyle = ref<Record<string, string>>({});
  // 面板相对锚点的实际落位，给进入动效定方向（data-side）。
  const side = ref<"top" | "bottom" | "right">("bottom");
  let restoreFocusEl: HTMLElement | null = null;

  function anchorRect(): DOMRect | null {
    return typeof anchor === "function" ? anchor() : (anchor.value?.getBoundingClientRect() ?? null);
  }

  function panelZIndex(): string | undefined {
    const anchorEl = typeof anchor === "function" ? null : anchor.value;
    const fallback = options.zIndex !== undefined ? String(options.zIndex) : layer.layerZ.value;
    return resolveAnchorOverlayZ(anchorEl, layer.slot.value, fallback);
  }

  function captureTrigger() {
    if (typeof document === "undefined") {
      restoreFocusEl = null;
      return;
    }
    const active = document.activeElement;
    const activeEl = active instanceof HTMLElement && active !== document.body ? active : null;
    if (typeof anchor !== "function" && anchor.value) {
      const primary = anchor.value.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])',
      );
      if (activeEl && anchor.value.contains(activeEl)) {
        restoreFocusEl =
          activeEl.getAttribute("tabindex") === "-1" ? (primary ?? activeEl) : activeEl;
        return;
      }
      restoreFocusEl = primary ?? (anchor.value.tabIndex >= 0 ? anchor.value : activeEl);
      return;
    }
    restoreFocusEl = activeEl;
  }

  function reposition() {
    const r = anchorRect();
    if (!r) return;
    const panelH = panel.value?.offsetHeight ?? 0;
    const panelW = panel.value?.offsetWidth ?? 0;
    const placement =
      typeof options.placement === "function" ? options.placement() : options.placement;
    const zIndex = panelZIndex();
    if (placement === "right") {
      side.value = "right";
      // 夹进视口：右侧放不下时往左收（极窄视口下可能回盖锚点列，可接受兜底）。
      const left =
        panelW > 0
          ? Math.max(8, Math.min(r.right + 8, window.innerWidth - panelW - 8))
          : r.right + 8;
      const top =
        panelH > 0
          ? Math.max(8, Math.min(r.top - 4, window.innerHeight - panelH - 8))
          : r.top - 4;
      panelStyle.value = {
        position: "fixed",
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
        ...(zIndex ? { zIndex } : {}),
        pointerEvents: "auto",
      };
      return;
    }
    const below = window.innerHeight - r.bottom;
    const flip = below < Math.min(panelH || 240, 240) && r.top > below;
    // 夹进视口：锚点贴右边缘时面板不能溢出去。
    const left = panelW > 0 ? Math.max(8, Math.min(r.left, window.innerWidth - panelW - 8)) : r.left;
    side.value = flip ? "top" : "bottom";
    panelStyle.value = {
      position: "fixed",
      left: `${Math.round(left)}px`,
      maxWidth: "calc(100vw - 16px)",
      pointerEvents: "auto",
      ...(options.matchTriggerWidth === false
        ? {}
        : { minWidth: `min(${Math.round(r.width)}px, calc(100vw - 16px))` }),
      ...(zIndex ? { zIndex } : {}),
      ...(flip
        ? { bottom: `${Math.round(window.innerHeight - r.top + 2)}px` }
        : { top: `${Math.round(r.bottom + 2)}px` }),
    };
  }

  function onDocPointerDown(e: PointerEvent) {
    const t = e.target as Node;
    if (typeof anchor !== "function" && anchor.value?.contains(t)) return;
    if (panel.value?.contains(t)) return;
    closePanel();
  }
  function onDocKeydown(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (layer.slot.value > 0 && !isTopOverlaySlot(layer.slot.value)) return;
    // Let an open nested popover handle Escape itself.
    if (panel.value?.querySelector('[role="dialog"][data-state="open"]')) return;
    if (e.isComposing || e.keyCode === 229) {
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation?.();
    closePanel(true);
  }
  function onScroll() {
    if (open.value) reposition();
  }

  function bind() {
    document.addEventListener("pointerdown", onDocPointerDown, true);
    // window 捕获早于同阶后挂到 document 的祖先浮层监听器（如 Reka Dialog），防止 Escape 穿透。
    window.addEventListener("keydown", onDocKeydown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll, true);
  }
  function unbind() {
    document.removeEventListener("pointerdown", onDocPointerDown, true);
    window.removeEventListener("keydown", onDocKeydown, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("resize", onScroll, true);
  }

  function openPanel() {
    if (open.value) return;
    captureTrigger();
    open.value = true;
    bind();
    reposition(); // provisional (below) placement so the panel renders in place…
    requestAnimationFrame(reposition); // …then refine once its height is known (flip).
  }
  function closePanel(restoreFocus = false) {
    if (!open.value) return;
    open.value = false;
    unbind();
    const target = restoreFocusEl;
    restoreFocusEl = null;
    if (
      restoreFocus &&
      target &&
      typeof document !== "undefined" &&
      document.contains(target) &&
      typeof target.focus === "function"
    ) {
      target.focus();
    }
  }

  onDeactivated(() => closePanel(false));
  onBeforeUnmount(() => {
    unbind();
    restoreFocusEl = null;
  });

  return { open, panelStyle, side, openPanel, closePanel, reposition };
}
