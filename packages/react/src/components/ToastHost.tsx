import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import {
  useNotify,
  useNotifyMessages,
  type NotifyStore,
  type ToastMessage,
  type ToastSeverity,
} from "../lib/notify";
import { useUiLocale } from "../locale";
import { useFrostSurfaceRef } from "../lib/frost";
import { useToastSwipe } from "../lib/motion";

export type ToastPosition =
  | "top-right"
  | "top-left"
  | "bottom-right"
  | "bottom-left"
  | "top-center"
  | "bottom-center";

export interface ToastHostMessageRenderProps {
  message: ToastMessage;
  close: () => void;
}

export interface ToastHostProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  group?: string;
  position?: ToastPosition;
  store?: NotifyStore;
  /** 多条通知是否默认叠放成卡堆（悬停/点击展开，默认 true） */
  stackable?: boolean;
  renderMessage?: (props: ToastHostMessageRenderProps) => ReactNode;
  message?: (props: ToastHostMessageRenderProps) => ReactNode;
}

interface TimerState {
  timer: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
  paused: boolean;
  updatedAt: number;
}

const SEVERITY_ICON_MAP: Record<ToastSeverity, typeof Info> = {
  success: CheckCircle2,
  info: Info,
  warn: AlertTriangle,
  error: AlertCircle,
};

function FrostToastCard({
  side,
  onSwipeDismiss,
  swipeEnabled = true,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  side: "top" | "bottom";
  onSwipeDismiss: () => void;
  swipeEnabled?: boolean;
  children: ReactNode;
}) {
  const [cardNode, setCardNode] = useState<HTMLDivElement | null>(null);
  const frostRef = useFrostSurfaceRef<HTMLDivElement>(
    {
      variant: "regular",
      choices: false,
      motion: "arrive",
      open: true,
      side,
    },
    setCardNode,
  );
  useToastSwipe(cardNode, onSwipeDismiss, swipeEnabled);
  return (
    <div {...rest} ref={frostRef}>
      {children}
    </div>
  );
}

export const ToastHost = forwardRef<HTMLDivElement, ToastHostProps>(function MwToastHost(
  {
    group,
    position = "top-right",
    store,
    stackable = true,
    renderMessage,
    message: messageSlot,
    className,
    ...rest
  },
  forwardedRef,
) {
  const { messages: localeMessages, t } = useUiLocale();
  const closeLabel = t(
    "common.action.close",
    undefined,
    localeMessages.common.action.close,
  );
  const clearLabel = t(
    "common.action.clear",
    undefined,
    localeMessages.common.action.clear,
  );
  const collapseLabel = t(
    "common.action.collapse",
    undefined,
    localeMessages.common.action.collapse,
  );
  const expandLabel = t(
    "common.action.expand",
    undefined,
    localeMessages.common.action.expand,
  );

  const [expanded, setExpanded] = useState(false);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const collapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelCollapse = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, []);
  const notifyStore = useNotify(store);
  const groupMessages = useNotifyMessages(store, group);
  const groupMessagesRef = useRef(groupMessages);
  groupMessagesRef.current = groupMessages;
  const isStacked = stackable && groupMessages.length > 1 && !expanded;
  const showStackBar = stackable && groupMessages.length > 1 && expanded;

  const notifyStoreRef = useRef(notifyStore);
  notifyStoreRef.current = notifyStore;
  const stackableRef = useRef(stackable);
  stackableRef.current = stackable;
  const timersRef = useRef<Map<string, TimerState>>(new Map());
  const hoveredIdsRef = useRef<Set<string>>(new Set());
  const focusedIdsRef = useRef<Set<string>>(new Set());

  const shouldPause = useCallback((id: string) => {
    const stackPaused =
      stackableRef.current && groupMessagesRef.current.length > 1 && expandedRef.current;
    return stackPaused || hoveredIdsRef.current.has(id) || focusedIdsRef.current.has(id);
  }, []);

  const clearTimer = useCallback((id: string) => {
    const state = timersRef.current.get(id);
    if (!state) return;
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    timersRef.current.delete(id);
  }, []);

  const pauseTimer = useCallback((id: string) => {
    const state = timersRef.current.get(id);
    if (!state || state.paused) return;
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    const elapsed = Math.max(0, Date.now() - state.startedAt);
    state.remaining = Math.max(0, state.remaining - elapsed);
    state.paused = true;
  }, []);

  const resumeTimer = useCallback((id: string) => {
    const state = timersRef.current.get(id);
    if (!state || !state.paused) return;
    state.paused = false;
    state.startedAt = Date.now();
    if (state.remaining <= 0) {
      timersRef.current.delete(id);
      notifyStoreRef.current.remove(id);
      return;
    }
    state.timer = setTimeout(() => {
      timersRef.current.delete(id);
      notifyStoreRef.current.remove(id);
    }, state.remaining);
  }, []);

  const syncPauseState = useCallback(
    (id: string) => {
      if (shouldPause(id)) pauseTimer(id);
      else resumeTimer(id);
    },
    [pauseTimer, resumeTimer, shouldPause],
  );

  const syncAllPauseStates = useCallback(() => {
    for (const msg of groupMessagesRef.current) {
      syncPauseState(msg.id);
    }
  }, [syncPauseState]);

  useEffect(() => {
    if ((groupMessages.length <= 1 || !stackable) && expandedRef.current) {
      cancelCollapse();
      expandedRef.current = false;
      setExpanded(false);
    }
    const timers = timersRef.current;
    const activeIds = new Set(groupMessages.map((m) => m.id));
    for (const id of [...timers.keys()]) {
      if (!activeIds.has(id)) {
        clearTimer(id);
      }
    }
    for (const id of [...hoveredIdsRef.current]) {
      if (!activeIds.has(id)) hoveredIdsRef.current.delete(id);
    }
    for (const id of [...focusedIdsRef.current]) {
      if (!activeIds.has(id)) focusedIdsRef.current.delete(id);
    }

    for (const msg of groupMessages) {
      if (!msg.life || msg.life <= 0) {
        clearTimer(msg.id);
        continue;
      }

      const existing = timers.get(msg.id);
      if (existing && existing.updatedAt === msg.updatedAt) {
        continue;
      }

      const paused = shouldPause(msg.id);
      if (existing?.timer !== null && existing?.timer !== undefined) {
        clearTimeout(existing.timer);
      }

      const nextState: TimerState = {
        timer: null,
        remaining: msg.life,
        startedAt: Date.now(),
        paused,
        updatedAt: msg.updatedAt,
      };

      if (!paused) {
        nextState.timer = setTimeout(() => {
          timers.delete(msg.id);
          notifyStoreRef.current.remove(msg.id);
        }, nextState.remaining);
      }

      timers.set(msg.id, nextState);
    }
    syncAllPauseStates();
  }, [groupMessages, stackable, cancelCollapse, clearTimer, shouldPause, syncAllPauseStates]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      cancelCollapse();
      for (const state of timers.values()) {
        if (state.timer !== null) {
          clearTimeout(state.timer);
        }
      }
      timers.clear();
    };
  }, [cancelCollapse]);

  const closeToast = useCallback(
    (id: string) => {
      hoveredIdsRef.current.delete(id);
      focusedIdsRef.current.delete(id);
      clearTimer(id);
      notifyStoreRef.current.remove(id);
    },
    [clearTimer],
  );

  const clearAllToasts = useCallback(() => {
    cancelCollapse();
    hoveredIdsRef.current.clear();
    focusedIdsRef.current.clear();
    for (const msg of groupMessagesRef.current) {
      clearTimer(msg.id);
      notifyStoreRef.current.remove(msg.id);
    }
    expandedRef.current = false;
    setExpanded(false);
  }, [cancelCollapse, clearTimer]);

  const expandNow = () => {
    if (!stackable || groupMessages.length <= 1) return;
    cancelCollapse();
    expandedRef.current = true;
    setExpanded(true);
    syncAllPauseStates();
  };

  const collapseNow = () => {
    cancelCollapse();
    expandedRef.current = false;
    setExpanded(false);
    syncAllPauseStates();
  };

  const handleHostMouseEnter = () => {
    cancelCollapse();
    if (stackable && groupMessages.length > 1) {
      expandedRef.current = true;
      setExpanded(true);
      syncAllPauseStates();
    }
  };

  const handleHostMouseLeave = () => {
    cancelCollapse();
    if (!expandedRef.current) return;
    collapseTimerRef.current = setTimeout(() => {
      collapseTimerRef.current = null;
      expandedRef.current = false;
      setExpanded(false);
      syncAllPauseStates();
    }, 120);
  };

  const handleCardMouseEnter = (id: string) => {
    hoveredIdsRef.current.add(id);
    syncPauseState(id);
  };

  const handleCardMouseLeave = (id: string) => {
    hoveredIdsRef.current.delete(id);
    syncPauseState(id);
  };

  const handleCardFocus = (id: string) => {
    focusedIdsRef.current.add(id);
    syncPauseState(id);
  };

  const handleCardClick = () => {
    if (isStacked) {
      expandNow();
    }
  };

  const handleFocusOut = (id: string, event: FocusEvent<HTMLDivElement>) => {
    const current = event.currentTarget;
    const related = event.relatedTarget as Node | null;
    if (related && current.contains(related)) {
      return;
    }
    focusedIdsRef.current.delete(id);
    syncPauseState(id);
  };

  const customRenderer = renderMessage ?? messageSlot;
  const hostClassName = ["mw-toast-host", `mw-toast-host--${position}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      {...rest}
      ref={forwardedRef}
      className={hostClassName}
      data-position={position}
      data-group={group}
      data-has-toasts={groupMessages.length > 0 ? "" : undefined}
      data-stacked={isStacked ? "" : undefined}
      data-expanded={showStackBar ? "" : undefined}
      onMouseEnter={handleHostMouseEnter}
      onMouseLeave={handleHostMouseLeave}
    >
      <div className="mw-toast-host__list">
        {groupMessages.map((msg, idx) => {
          const SeverityIcon = SEVERITY_ICON_MAP[msg.severity];
          const depth = groupMessages.length - 1 - idx;
          return (
            <FrostToastCard
              key={msg.announceKey}
              side={position.startsWith("bottom") ? "bottom" : "top"}
              onSwipeDismiss={() => closeToast(msg.id)}
              swipeEnabled={!isStacked || depth === 0}
              className={`mw-toast mw-frost mw-toast--${msg.severity}`}
              style={{ "--mw-toast-depth": depth } as CSSProperties}
              data-stack-front={depth === 0 ? "" : undefined}
              data-stack-hidden={depth >= 3 ? "" : undefined}
              inert={(isStacked && depth > 0) || undefined}
              aria-hidden={isStacked && depth > 0 ? "true" : undefined}
              data-toast-id={msg.id}
              data-announce-key={msg.announceKey}
              data-severity={msg.severity}
              role={msg.severity === "error" ? "alert" : "status"}
              aria-live={msg.severity === "error" ? "assertive" : "polite"}
              aria-atomic="true"
              onClick={handleCardClick}
              onMouseEnter={() => handleCardMouseEnter(msg.id)}
              onMouseLeave={() => handleCardMouseLeave(msg.id)}
              onFocus={() => handleCardFocus(msg.id)}
              onBlur={(e) => handleFocusOut(msg.id, e)}
            >
              {customRenderer ? (
                customRenderer({ message: msg, close: () => closeToast(msg.id) })
              ) : (
                <>
                  <span className="mw-toast__icon" aria-hidden="true">
                    <SeverityIcon size={16} />
                  </span>
                  <div className="mw-toast__body">
                    {msg.summary ? (
                      <div className="mw-toast__summary">{msg.summary}</div>
                    ) : null}
                    {msg.detail ? (
                      <div className="mw-toast__detail">{msg.detail}</div>
                    ) : null}
                    {msg.action ? (
                      <div className="mw-toast__actions">
                        <button
                          type="button"
                          className="mw-toast__action-btn"
                          onClick={() => msg.action?.onClick()}
                        >
                          {msg.action.label}
                        </button>
                      </div>
                    ) : null}
                  </div>
                  {msg.closable ? (
                    <button
                      type="button"
                      className="mw-toast__close"
                      aria-label={closeLabel}
                      onClick={(e) => {
                        e.stopPropagation();
                        closeToast(msg.id);
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  ) : null}
                </>
              )}
            </FrostToastCard>
          );
        })}
      </div>
      {isStacked ? (
        <button
          type="button"
          className="mw-toast-host__bar-btn mw-toast-host__expand-btn mw-frost"
          aria-expanded="false"
          onClick={expandNow}
        >
          {expandLabel} ({groupMessages.length})
        </button>
      ) : null}
      {showStackBar ? (
        <div className="mw-toast-host__bar">
          <button
            type="button"
            className="mw-toast-host__bar-btn mw-frost"
            aria-expanded="true"
            onClick={collapseNow}
          >
            {collapseLabel}
          </button>
          <button
            type="button"
            className="mw-toast-host__bar-btn mw-frost"
            onClick={clearAllToasts}
          >
            {clearLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
});

ToastHost.displayName = "MwToastHost";

export default ToastHost;
