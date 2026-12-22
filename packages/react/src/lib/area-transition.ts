import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { MOTION_AREA_DURATION_MS } from "@mango-write/ui-core/headless/theme-core";

export { MOTION_AREA_DURATION_MS };

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function areaDurationMs(): number {
  if (typeof window === "undefined") return MOTION_AREA_DURATION_MS;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    ? 0
    : MOTION_AREA_DURATION_MS;
}

export function getCssTransitionMs(el: HTMLElement | null): number {
  if (!el || typeof window === "undefined") return 0;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return 0;
  const cs = getComputedStyle(el);
  const parseList = (raw: string) =>
    raw.split(",").map((part) => {
      const s = part.trim();
      if (!s) return 0;
      if (s.endsWith("ms")) return Number.parseFloat(s) || 0;
      if (s.endsWith("s")) return (Number.parseFloat(s) || 0) * 1000;
      return 0;
    });
  const durs = parseList(cs.transitionDuration ?? "");
  const delays = parseList(cs.transitionDelay ?? "");
  let maxMs = 0;
  for (let i = 0; i < durs.length; i += 1) {
    const dur = durs[i] ?? 0;
    if (dur <= 0) continue;
    const delay = delays[i % delays.length] ?? 0;
    maxMs = Math.max(maxMs, dur + Math.max(0, delay));
  }
  return maxMs;
}

export type PresencePhase = "idle" | "enter-from" | "enter-active" | "entered" | "leave-from" | "leave-active";

export function usePresenceTransition(
  open: boolean,
  elRef: RefObject<HTMLElement | null>,
  prefix: string,
): { present: boolean; transitionClass: string | undefined; isLeaving: boolean } {
  const [mounted, setMounted] = useState(open);
  const [phase, setPhase] = useState<PresencePhase>(open ? "entered" : "idle");
  const prevOpenRef = useRef(open);

  useIsomorphicLayoutEffect(() => {
    const prev = prevOpenRef.current;
    prevOpenRef.current = open;

    if (open && !prev) {
      setMounted(true);
      setPhase("enter-from");
      return;
    }

    if (!open && prev) {
      setPhase("leave-from");
    }
  }, [open]);

  useIsomorphicLayoutEffect(() => {
    if (phase !== "enter-from" && phase !== "leave-from") return;
    const el = elRef.current;
    const durationMs = getCssTransitionMs(el);
    if (durationMs <= 0) {
      if (phase === "leave-from") {
        setMounted(false);
        setPhase("idle");
      } else {
        setPhase("entered");
      }
      return;
    }

    let cancelled = false;
    let raf1: number | null = null;
    let raf2: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const isLeavingPhase = phase === "leave-from";

    const finish = () => {
      if (cancelled) return;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      el?.removeEventListener("transitionend", onEnd);
      if (isLeavingPhase) {
        setMounted(false);
        setPhase("idle");
      } else {
        setPhase("entered");
      }
    };

    const onEnd = (e: Event) => {
      if (e.target === el) {
        finish();
      }
    };

    const startTransition = () => {
      if (cancelled) return;
      setPhase(isLeavingPhase ? "leave-active" : "enter-active");
      el?.addEventListener("transitionend", onEnd);
      timer = setTimeout(finish, durationMs + 32);
    };

    if (typeof requestAnimationFrame === "function") {
      raf1 = requestAnimationFrame(() => {
        raf1 = null;
        if (cancelled) return;
        raf2 = requestAnimationFrame(() => {
          raf2 = null;
          startTransition();
        });
      });
    } else {
      startTransition();
    }

    return () => {
      cancelled = true;
      if (raf1 !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(raf1);
      }
      if (raf2 !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(raf2);
      }
      if (timer !== null) {
        clearTimeout(timer);
      }
      el?.removeEventListener("transitionend", onEnd);
    };
  }, [phase, elRef]);

  const present = open || mounted;
  const isLeaving = !open && mounted;

  const transitionClass =
    phase === "enter-from"
      ? `${prefix}-enter-active ${prefix}-enter-from`
      : phase === "enter-active"
        ? `${prefix}-enter-active`
        : phase === "leave-from"
          ? `${prefix}-leave-active`
          : phase === "leave-active"
            ? `${prefix}-leave-active ${prefix}-leave-to`
            : undefined;

  return { present, transitionClass, isLeaving };
}
