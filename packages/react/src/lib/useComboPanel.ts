import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { resolveAnchorOverlayZ, useOverlayZIndex } from "./overlay-layer";

export type ComboPanelAnchor =
  | RefObject<HTMLElement | null>
  | (() => DOMRect | null);

export type ComboPanelPlacement = "bottom" | "right";
export type ComboPanelSide = "top" | "bottom" | "right";
export type ComboPanelCloseReason = "escape" | "outside" | "programmatic";

export interface ComboPanelOptions {
  zIndex?: number;
  placement?: ComboPanelPlacement | (() => ComboPanelPlacement);
  matchTriggerWidth?: boolean;
  restoreFocusEl?: RefObject<HTMLElement | null>;
  onRestoreFocus?: () => void;
  onClose?: (reason?: ComboPanelCloseReason) => void;
}

export interface ComboPanelReturn {
  open: boolean;
  panelStyle: CSSProperties;
  side: ComboPanelSide;
  slot: number;
  layerZ: string | undefined;
  openPanel: () => void;
  closePanel: (reason?: ComboPanelCloseReason) => void;
  reposition: () => void;
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function hasHigherOverlayInDom(mySlot: number): boolean {
  if (typeof document === "undefined" || mySlot <= 0) return false;
  const nodes = document.querySelectorAll<HTMLElement>('[style*="--z-overlay"]');
  for (const el of nodes) {
    const m = el.style.zIndex.match(/\+\s*(\d+)\)/);
    if (m && Number(m[1]) > mySlot) return true;
  }
  return false;
}

function focusAnchorTrigger(
  anchor: ComboPanelAnchor,
  restoreFocusEl?: RefObject<HTMLElement | null>,
): void {
  if (typeof document === "undefined") return;
  const explicit = restoreFocusEl?.current;
  if (explicit && document.contains(explicit)) {
    if (document.activeElement !== explicit) {
      explicit.focus();
    }
    return;
  }
  if (typeof anchor === "function" || !anchor.current) return;
  const root = anchor.current;
  if (!document.contains(root)) return;
  const target = root.matches(
    'input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
  )
    ? root
    : root.querySelector<HTMLElement>(
        'input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
  if (target && document.activeElement !== target) {
    target.focus();
  }
}

export function useComboPanel(
  anchor: ComboPanelAnchor,
  panel: RefObject<HTMLElement | null>,
  options: ComboPanelOptions = {},
): ComboPanelReturn {
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({});
  const [side, setSide] = useState<ComboPanelSide>("bottom");

  const { slot, layerZ } = useOverlayZIndex(open);
  const slotRef = useRef(slot);
  slotRef.current = slot;
  const layerZRef = useRef(layerZ);
  layerZRef.current = layerZ;

  const openRef = useRef(open);
  openRef.current = open;
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  const panelRefHolder = useRef(panel);
  panelRefHolder.current = panel;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const computeAndApplyPosition = useCallback(() => {
    if (typeof window === "undefined") return;
    const currentAnchor = anchorRef.current;
    const r =
      typeof currentAnchor === "function"
        ? currentAnchor()
        : (currentAnchor.current?.getBoundingClientRect() ?? null);
    if (!r) return;

    const panelEl = panelRefHolder.current.current;
    const panelH = panelEl?.offsetHeight ?? 0;
    const panelW = panelEl?.offsetWidth ?? 0;
    const opts = optionsRef.current;

    const anchorEl = typeof currentAnchor === "function" ? null : currentAnchor.current;
    const fallbackZ = opts.zIndex !== undefined ? String(opts.zIndex) : layerZRef.current;
    const zIndex = resolveAnchorOverlayZ(anchorEl, slotRef.current, fallbackZ);

    const placement =
      typeof opts.placement === "function" ? opts.placement() : opts.placement;

    if (placement === "right") {
      setSide("right");
      const left =
        panelW > 0
          ? Math.max(8, Math.min(r.right + 8, window.innerWidth - panelW - 8))
          : r.right + 8;
      const top =
        panelH > 0
          ? Math.max(8, Math.min(r.top - 4, window.innerHeight - panelH - 8))
          : r.top - 4;
      setPanelStyle({
        position: "fixed",
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
        ...(zIndex ? { zIndex } : {}),
        pointerEvents: "auto",
      });
      return;
    }

    const below = window.innerHeight - r.bottom;
    const flip = below < Math.min(panelH || 240, 240) && r.top > below;
    const left =
      panelW > 0
        ? Math.max(8, Math.min(r.left, window.innerWidth - panelW - 8))
        : r.left;

    setSide(flip ? "top" : "bottom");
    setPanelStyle({
      position: "fixed",
      left: `${Math.round(left)}px`,
      maxWidth: "calc(100vw - 16px)",
      pointerEvents: "auto",
      ...(opts.matchTriggerWidth === false
        ? {}
        : { minWidth: `min(${Math.round(r.width)}px, calc(100vw - 16px))` }),
      ...(zIndex ? { zIndex } : {}),
      ...(flip
        ? { bottom: `${Math.round(window.innerHeight - r.top + 2)}px` }
        : { top: `${Math.round(r.bottom + 2)}px` }),
    });
  }, []);

  const closePanel = useCallback((reason: ComboPanelCloseReason = "programmatic") => {
    if (!openRef.current) return;
    openRef.current = false;
    setOpen(false);
    const opts = optionsRef.current;
    opts.onClose?.(reason);
    if (reason === "escape") {
      opts.onRestoreFocus?.();
      focusAnchorTrigger(anchorRef.current, opts.restoreFocusEl);
    }
  }, []);

  const openPanel = useCallback(() => {
    if (openRef.current) return;
    openRef.current = true;
    computeAndApplyPosition();
    setOpen(true);
  }, [computeAndApplyPosition]);

  useIsomorphicLayoutEffect(() => {
    if (!open || typeof document === "undefined" || typeof window === "undefined") {
      return;
    }

    computeAndApplyPosition();
    let rafId: number | null = null;
    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (openRef.current) computeAndApplyPosition();
      });
    }

    const onDocPointerDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (!t) return;
      const currentAnchor = anchorRef.current;
      if (typeof currentAnchor !== "function" && currentAnchor.current?.contains(t)) {
        return;
      }
      if (panelRefHolder.current.current?.contains(t)) {
        return;
      }
      closePanel("outside");
    };

    const onDocKeydown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (e.isComposing || e.keyCode === 229) return;
      if (hasHigherOverlayInDom(slotRef.current)) return;
      if (panelRefHolder.current.current?.querySelector('[role="dialog"][data-state="open"]')) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      closePanel("escape");
    };

    const onScrollOrResize = () => {
      if (openRef.current) computeAndApplyPosition();
    };

    document.addEventListener("pointerdown", onDocPointerDown, true);
    window.addEventListener("keydown", onDocKeydown, true);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize, true);

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafId);
      }
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      window.removeEventListener("keydown", onDocKeydown, true);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize, true);
    };
  }, [open, slot, layerZ, computeAndApplyPosition, closePanel]);

  return {
    open,
    panelStyle,
    side,
    slot,
    layerZ,
    openPanel,
    closePanel,
    reposition: computeAndApplyPosition,
  };
}
