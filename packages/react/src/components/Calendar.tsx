import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import { areaDurationMs } from "../lib/area-transition";
import {
  buildCalendarWeeks,
  getWeekdayLabels,
  isSameCalendarDay,
  parseDateValue as parseCoreDateValue,
  type CalendarCell,
} from "@mango-write/ui-core/headless/calendar-grid";
import { uiMessages, useUiLocale, type UiLocaleSource } from "../locale";
import InputNumber from "./InputNumber";
import Popover from "./Popover";
import type {
  CalendarFirstDayOfWeek,
  CalendarHandle,
  CalendarModelValue,
  CalendarMonthContext,
  CalendarNavigationContext,
  CalendarOutputValue,
  CalendarProps,
  CalendarSelectionMode,
  CalendarTitleContext,
  CalendarVariant,
  CalendarViewRange,
} from "./calendar-defs";

export type {
  CalendarCell,
  CalendarFirstDayOfWeek,
  CalendarHandle,
  CalendarModelValue,
  CalendarMonthContext,
  CalendarNavigationContext,
  CalendarOutputValue,
  CalendarProps,
  CalendarSelectionMode,
  CalendarTitleContext,
  CalendarVariant,
  CalendarViewRange,
};

function setMergedRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(value);
  } else {
    (ref as { current: T | null }).current = value;
  }
}

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function resolvePrimaryDate(
  modelValue: CalendarModelValue | undefined,
  selected: string | null | undefined,
  hours: number,
  minutes: number,
): Date | null {
  if (selected) {
    const fromSelected = parseCoreDateValue(selected, hours, minutes);
    if (fromSelected) return fromSelected;
  }
  if (Array.isArray(modelValue)) {
    return (
      parseCoreDateValue(modelValue[0], hours, minutes) ??
      parseCoreDateValue(modelValue[1], hours, minutes)
    );
  }
  return parseCoreDateValue(modelValue, hours, minutes);
}

export const Calendar = forwardRef<HTMLDivElement, CalendarProps>(
  function MwCalendar(props, forwardedRef) {
    const {
      value: valueProp,
      modelValue,
      defaultValue,
      onValueChange,
      onChange,
      selected: selectedProp,
      defaultSelected = null,
      onSelectedChange,
      onSelect,
      onDateSelect,
      onView,
      onToday,
      viewDate,
      hideOutsideDays,
      dayLabel,
      pickerAppendTo = "self",
      renderTitle,
      renderNavigation,
      renderWeekday,
      renderDay,
      renderMonth,
      renderFooter,
      selectionMode = "single",
      minDate = null,
      maxDate = null,
      firstDayOfWeek = 1,
      days,
      counts,
      onlySelectableWithDays = false,
      showTodayShortcut = true,
      variant = "card",
      fluid = false,
      disabled = false,
      readonly: readonlyProp = false,
      readOnly = false,
      locale: localeProp,
      hours = 0,
      minutes = 0,
      id,
      ariaLabel,
      calendarRef,
      className,
      style,
      ...restAttrs
    } = props;

    const isReadonly = Boolean(readonlyProp || readOnly);
    const effectiveDays = days ?? counts;
    const { locale: contextLocale, messages: contextMessages, t } = useUiLocale();

    const isValueControlled =
      valueProp !== undefined || modelValue !== undefined;
    const controlledValue = valueProp !== undefined ? valueProp : modelValue;
    const [uncontrolledValue, setUncontrolledValue] =
      useState<CalendarModelValue>(() => defaultValue ?? null);
    const currentModelValue = isValueControlled
      ? controlledValue
      : uncontrolledValue;

    const isSelectedControlled = selectedProp !== undefined;
    const [uncontrolledSelected, setUncontrolledSelected] = useState<
      string | null
    >(() => defaultSelected);
    const currentSelected = isSelectedControlled
      ? selectedProp
      : uncontrolledSelected;

    const resolvedLocale = useMemo<UiLocaleSource>(() => {
      if (localeProp) {
        return localeProp.toLowerCase().startsWith("en") ? "en-US" : "zh-CN";
      }
      if (typeof document !== "undefined") {
        const htmlLang = document.documentElement.lang?.toLowerCase() ?? "";
        if (htmlLang.startsWith("en")) return "en-US";
      }
      return contextLocale;
    }, [localeProp, contextLocale]);

    const copy = useMemo(() => {
    if (localeProp) {
      return uiMessages[resolvedLocale].common.calendar;
    }
    return {
      chooseDate: t("common.calendar.chooseDate", undefined, contextMessages.common.calendar.chooseDate),
      prevMonth: t("common.calendar.prevMonth", undefined, contextMessages.common.calendar.prevMonth),
      nextMonth: t("common.calendar.nextMonth", undefined, contextMessages.common.calendar.nextMonth),
      prevYear: t("common.calendar.prevYear", undefined, contextMessages.common.calendar.prevYear),
      chooseMonth: t("common.calendar.chooseMonth", undefined, contextMessages.common.calendar.chooseMonth),
      year: t("common.calendar.year", undefined, contextMessages.common.calendar.year),
      nextYear: t("common.calendar.nextYear", undefined, contextMessages.common.calendar.nextYear),
      today: t("common.calendar.today", undefined, contextMessages.common.calendar.today),
      backToToday: t("common.calendar.backToToday", undefined, contextMessages.common.calendar.backToToday),
      clear: t("common.calendar.clear", undefined, contextMessages.common.calendar.clear),
    };
  }, [localeProp, resolvedLocale, t, contextMessages]);

    const nowRef = useRef<Date | null>(null);
    if (!nowRef.current) {
      nowRef.current = new Date();
    }
    const todayYear = nowRef.current.getFullYear();
    const todayMonth = nowRef.current.getMonth();
    const todayDate = nowRef.current.getDate();

    const initialPrimary = parseCoreDateValue(viewDate) ?? resolvePrimaryDate(
      currentModelValue,
      currentSelected,
      hours,
      minutes,
    );

    const [viewYear, setViewYear] = useState<number>(
      () => initialPrimary?.getFullYear() ?? todayYear,
    );
    const [viewMonth, setViewMonth] = useState<number>(
      () => initialPrimary?.getMonth() ?? todayMonth,
    );
    const [pickerYear, setPickerYear] = useState<number | null>(
      () => initialPrimary?.getFullYear() ?? todayYear,
    );
    const [switcherOpen, setSwitcherOpen] = useState<boolean>(false);
    const effectivePickerYear = Math.max(100, Math.min(9999, pickerYear ?? viewYear));

    useEffect(() => {
      const primary = parseCoreDateValue(viewDate) ?? resolvePrimaryDate(
        currentModelValue,
        currentSelected,
        hours,
        minutes,
      );
      if (primary) {
        setViewYear(primary.getFullYear());
        setViewMonth(primary.getMonth());
        setPickerYear(primary.getFullYear());
      }
    }, [viewDate, currentModelValue, currentSelected, hours, minutes]);

    const effectiveAriaLabel = ariaLabel ?? restAttrs["aria-label"];

    const isCurrentMonth = viewYear === todayYear && viewMonth === todayMonth;

    const calendarDate = useMemo(() => new Date(viewYear, viewMonth, 1), [viewYear, viewMonth]);
    const monthLabel = useMemo(() => {
      return new Intl.DateTimeFormat(resolvedLocale, {
        year: "numeric",
        month: "long",
      }).format(calendarDate);
    }, [calendarDate, resolvedLocale]);
    const titleContext = { date: calendarDate, label: monthLabel };
    const showToday = showTodayShortcut === "always" || (showTodayShortcut && !isCurrentMonth);

    const monthNames = useMemo(
      () =>
        Array.from({ length: 12 }, (_, i) =>
          new Intl.DateTimeFormat(resolvedLocale, { month: "short" }).format(
            new Date(2000, i, 1),
          ),
        ),
      [resolvedLocale],
    );

    const weekdayLabels = useMemo(
      () => getWeekdayLabels(resolvedLocale, firstDayOfWeek),
      [resolvedLocale, firstDayOfWeek],
    );

    const calendarWeeks = useMemo<CalendarCell[][]>(
      () =>
        buildCalendarWeeks({
          year: viewYear,
          month: viewMonth,
          today: new Date(todayYear, todayMonth, todayDate),
          firstDayOfWeek,
          selectionMode,
          modelValue: currentModelValue,
          selected: currentSelected,
          minDate,
          maxDate,
          days: effectiveDays,
          onlySelectableWithDays,
          disabled,
          readonly: isReadonly,
          hours,
          minutes,
        }),
      [
        viewYear,
        viewMonth,
        todayYear,
        todayMonth,
        todayDate,
        firstDayOfWeek,
        selectionMode,
        currentModelValue,
        currentSelected,
        minDate,
        maxDate,
        effectiveDays,
        onlySelectableWithDays,
        disabled,
        isReadonly,
        hours,
        minutes,
      ],
    );

    const emitViewRange = useCallback(
      (nextYear: number, nextMonthZero: number) => {
        const from = new Date(nextYear, nextMonthZero, 1);
        const until = new Date(nextYear, nextMonthZero + 1, 1);
        onView?.({
          from: from.toISOString(),
          until: until.toISOString(),
          year: nextYear,
          month: nextMonthZero + 1,
        });
      },
      [onView],
    );

    const prevMonth = useCallback(() => {
      if (disabled) return;
      const nextYear = viewMonth === 0 ? viewYear - 1 : viewYear;
      const nextMonth = viewMonth === 0 ? 11 : viewMonth - 1;
      setViewYear(nextYear);
      setViewMonth(nextMonth);
      setPickerYear(nextYear);
      emitViewRange(nextYear, nextMonth);
    }, [disabled, viewMonth, viewYear, emitViewRange]);

    const nextMonth = useCallback(() => {
      if (disabled) return;
      const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
      const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
      setViewYear(nextY);
      setViewMonth(nextM);
      setPickerYear(nextY);
      emitViewRange(nextY, nextM);
    }, [disabled, viewMonth, viewYear, emitViewRange]);

    const backToToday = useCallback(() => {
      if (disabled) return;
      setViewYear(todayYear);
      setViewMonth(todayMonth);
      setPickerYear(todayYear);
      setSwitcherOpen(false);
      emitViewRange(todayYear, todayMonth);
      onToday?.(new Date());
    }, [disabled, todayYear, todayMonth, emitViewRange, onToday]);

    const setView = useCallback((year: number, monthZeroBased: number) => {
      setViewYear(year);
      setViewMonth(monthZeroBased);
      setPickerYear(year);
    }, []);

    useImperativeHandle(
      calendarRef,
      () => ({
        setView,
        backToToday,
      }),
      [setView, backToToday],
    );

    const changeSwitcherOpen = (open: boolean) => {
      if (open) setPickerYear(viewYear);
      setSwitcherOpen(open);
    };

    const pickMonth = (monthIndexZeroBased: number) => {
      if (disabled) return;
      setViewYear(effectivePickerYear);
      setViewMonth(monthIndexZeroBased);
      setSwitcherOpen(false);
      emitViewRange(effectivePickerYear, monthIndexZeroBased);
    };

    const commitModelOutput = (nextVal: CalendarOutputValue) => {
      if (!isValueControlled) {
        setUncontrolledValue(nextVal);
      }
      onValueChange?.(nextVal);
      onChange?.(nextVal);
    };

    const handleSelectDay = (cell: CalendarCell) => {
      if (cell.disabled || disabled || isReadonly) return;
      const chosen = new Date(
        cell.date.getFullYear(),
        cell.date.getMonth(),
        cell.date.getDate(),
        hours,
        minutes,
        0,
        0,
      );

      if (cell.otherMonth) {
        const y = chosen.getFullYear();
        const m = chosen.getMonth();
        setViewYear(y);
        setViewMonth(m);
        setPickerYear(y);
        emitViewRange(y, m);
      }

      if (!isSelectedControlled) {
        setUncontrolledSelected(cell.isoDate);
      }
      onSelectedChange?.(cell.isoDate);
      onSelect?.(cell.isoDate);

      if (selectionMode === "range") {
        const current = Array.isArray(currentModelValue)
          ? currentModelValue
          : [];
        const start = parseCoreDateValue(current[0], hours, minutes);
        const end = parseCoreDateValue(current[1], hours, minutes);

        let nextRange: Array<Date | null>;
        if (!start || (start && end)) {
          nextRange = [chosen, null];
        } else if (chosen.getTime() < start.getTime()) {
          nextRange = [chosen, start];
        } else {
          nextRange = [start, chosen];
        }
        commitModelOutput(nextRange);
        onDateSelect?.(chosen);
        return;
      }

      if (selectionMode === "multiple") {
        const current = Array.isArray(currentModelValue)
          ? currentModelValue
              .map((d) => parseCoreDateValue(d, hours, minutes))
              .filter((d): d is Date => d !== null)
          : [];
        const existsIndex = current.findIndex((d) =>
          isSameCalendarDay(d, chosen),
        );
        const nextList =
          existsIndex >= 0
            ? current.filter((_, idx) => idx !== existsIndex)
            : [...current, chosen];
        commitModelOutput(nextList);
        onDateSelect?.(chosen);
        return;
      }

      commitModelOutput(chosen);
      onDateSelect?.(chosen);
    };

    const viewKey = `${viewYear}-${viewMonth}`;
    const calendarGridSnapshot = useMemo(
      () => ({
        viewKey,
        monthLabel,
        weeks: calendarWeeks,
      }),
      [viewKey, monthLabel, calendarWeeks],
    );
    const prevSnapshotRef = useRef(calendarGridSnapshot);
    const isInitialGridMountRef = useRef(true);
    const [gridTransition, setGridTransition] = useState<{
      entering: boolean;
      enterFrom: boolean;
      leaving: {
        viewKey: string;
        monthLabel: string;
        weeks: CalendarCell[][];
      } | null;
      leaveTo: boolean;
    }>({
      entering: false,
      enterFrom: false,
      leaving: null,
      leaveTo: false,
    });

    useIsomorphicLayoutEffect(() => {
      if (isInitialGridMountRef.current) {
        isInitialGridMountRef.current = false;
        prevSnapshotRef.current = calendarGridSnapshot;
        return;
      }
      const prev = prevSnapshotRef.current;
      prevSnapshotRef.current = calendarGridSnapshot;
      if (prev.viewKey === calendarGridSnapshot.viewKey) return;

      const dur = areaDurationMs();
      if (dur <= 0) {
        setGridTransition({
          entering: false,
          enterFrom: false,
          leaving: null,
          leaveTo: false,
        });
        return;
      }

      setGridTransition({
        entering: true,
        enterFrom: true,
        leaving: prev,
        leaveTo: false,
      });

      let cancelled = false;
      let raf1: number | null = null;
      let raf2: number | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const startEnd = () => {
        if (cancelled) return;
        setGridTransition((curr) => ({
          ...curr,
          enterFrom: false,
          leaveTo: true,
        }));
        timer = setTimeout(() => {
          if (cancelled) return;
          setGridTransition({
            entering: false,
            enterFrom: false,
            leaving: null,
            leaveTo: false,
          });
        }, dur);
      };

      if (typeof requestAnimationFrame === "function") {
        raf1 = requestAnimationFrame(() => {
          raf1 = null;
          if (cancelled) return;
          raf2 = requestAnimationFrame(() => {
            raf2 = null;
            startEnd();
          });
        });
      } else {
        startEnd();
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
      };
    }, [calendarGridSnapshot]);

    const enterGridClass = gridTransition.entering
      ? cx(
          "mw-calendar-fade-enter-active",
          gridTransition.enterFrom && "mw-calendar-fade-enter-from",
        )
      : undefined;
    const leaveGridClass = gridTransition.leaving
      ? cx(
          "mw-calendar-fade-leave-active",
          gridTransition.leaveTo && "mw-calendar-fade-leave-to",
        )
      : undefined;

    return (
      <div
        {...restAttrs}
        ref={(node) => setMergedRef(forwardedRef, node)}
        id={id}
        className={cx(
          "mw-calendar",
          `mw-calendar--${variant}`,
          fluid && "mw-calendar--fluid",
          disabled && "mw-calendar--disabled",
          Boolean(effectiveDays) && "mw-calendar--has-days",
          className,
        )}
        style={style}
        data-disabled={disabled ? "" : undefined}
        aria-label={effectiveAriaLabel}
      >
        <div className="mw-calendar__header">
          <div className="mw-calendar__header-start">
            <Popover
              open={switcherOpen}
              onOpenChange={changeSwitcherOpen}
              appendTo={pickerAppendTo}
              className="mw-calendar__switcher"
              ariaLabel={copy.chooseMonth}
              trigger={
                <button type="button" className="mw-calendar__switcher-btn" disabled={disabled}>
                  <span className="mw-calendar__month-label">{renderTitle ? renderTitle(titleContext) : monthLabel}</span>
                  <ChevronDown size={12} className={cx("mw-calendar__switcher-chevron", switcherOpen && "mw-calendar__switcher-chevron--open")} aria-hidden="true" />
                </button>
              }
            >
              <div className="mw-calendar__switcher-head">
                <button type="button" className="mw-calendar__nav-btn" aria-label={copy.prevYear} disabled={disabled || effectivePickerYear <= 100}
                  onClick={() => setPickerYear(effectivePickerYear - 1)}><ChevronLeft size={14} aria-hidden="true" /></button>
                <InputNumber value={pickerYear} onValueChange={setPickerYear} className="mw-calendar__switcher-year"
                  min={100} max={9999} useGrouping={false} maxFractionDigits={0} disabled={disabled} ariaLabel={copy.year} />
                <button type="button" className="mw-calendar__nav-btn" aria-label={copy.nextYear} disabled={disabled || effectivePickerYear >= 9999}
                  onClick={() => setPickerYear(effectivePickerYear + 1)}><ChevronRight size={14} aria-hidden="true" /></button>
              </div>
              <div className="mw-calendar__month-grid">
                {monthNames.map((label, idx) => {
                  const selected = idx === viewMonth && effectivePickerYear === viewYear;
                  const viewKey = `${viewYear}-${viewMonth}`;
    const calendarGridSnapshot = useMemo(
      () => ({
        viewKey,
        monthLabel,
        weeks: calendarWeeks,
      }),
      [viewKey, monthLabel, calendarWeeks],
    );
    const prevSnapshotRef = useRef(calendarGridSnapshot);
    const isInitialGridMountRef = useRef(true);
    const [gridTransition, setGridTransition] = useState<{
      entering: boolean;
      enterFrom: boolean;
      leaving: {
        viewKey: string;
        monthLabel: string;
        weeks: CalendarCell[][];
      } | null;
      leaveTo: boolean;
    }>({
      entering: false,
      enterFrom: false,
      leaving: null,
      leaveTo: false,
    });

    useIsomorphicLayoutEffect(() => {
      if (isInitialGridMountRef.current) {
        isInitialGridMountRef.current = false;
        prevSnapshotRef.current = calendarGridSnapshot;
        return;
      }
      const prev = prevSnapshotRef.current;
      prevSnapshotRef.current = calendarGridSnapshot;
      if (prev.viewKey === calendarGridSnapshot.viewKey) return;

      const dur = areaDurationMs();
      if (dur <= 0) {
        setGridTransition({
          entering: false,
          enterFrom: false,
          leaving: null,
          leaveTo: false,
        });
        return;
      }

      setGridTransition({
        entering: true,
        enterFrom: true,
        leaving: prev,
        leaveTo: false,
      });

      let cancelled = false;
      let raf1: number | null = null;
      let raf2: number | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const startEnd = () => {
        if (cancelled) return;
        setGridTransition((curr) => ({
          ...curr,
          enterFrom: false,
          leaveTo: true,
        }));
        timer = setTimeout(() => {
          if (cancelled) return;
          setGridTransition({
            entering: false,
            enterFrom: false,
            leaving: null,
            leaveTo: false,
          });
        }, dur);
      };

      if (typeof requestAnimationFrame === "function") {
        raf1 = requestAnimationFrame(() => {
          raf1 = null;
          if (cancelled) return;
          raf2 = requestAnimationFrame(() => {
            raf2 = null;
            startEnd();
          });
        });
      } else {
        startEnd();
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
      };
    }, [calendarGridSnapshot]);

    const enterGridClass = gridTransition.entering
      ? cx(
          "mw-calendar-fade-enter-active",
          gridTransition.enterFrom && "mw-calendar-fade-enter-from",
        )
      : undefined;
    const leaveGridClass = gridTransition.leaving
      ? cx(
          "mw-calendar-fade-leave-active",
          gridTransition.leaveTo && "mw-calendar-fade-leave-to",
        )
      : undefined;

    return (
                    <button key={idx} type="button" className="mw-calendar__month-option" aria-pressed={selected} disabled={disabled} onClick={() => pickMonth(idx)}>
                      {renderMonth ? renderMonth({ label, month: idx + 1, year: effectivePickerYear, selected }) : label}
                    </button>
                  );
                })}
              </div>
            </Popover>
          </div>
          <div className="mw-calendar__nav">
            {renderNavigation ? renderNavigation({ ...titleContext, disabled, showToday, previous: prevMonth, next: nextMonth, today: backToToday }) : (
              <>
                {showToday && <button type="button" className="mw-calendar__today-shortcut" disabled={disabled} onClick={backToToday}>{copy.backToToday}</button>}
                <button type="button" className="mw-calendar__nav-btn" disabled={disabled} aria-label={copy.prevMonth} onClick={prevMonth}>
                  <ChevronLeft size={14} aria-hidden="true" />
                </button>
                <button type="button" className="mw-calendar__nav-btn" disabled={disabled} aria-label={copy.nextMonth} onClick={nextMonth}>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="mw-calendar__weekdays" role="row">
          {weekdayLabels.map((weekday, index) => (
            <span
              key={weekday}
              role="columnheader"
              className="mw-calendar__weekday"
            >
              {renderWeekday ? renderWeekday({ label: weekday, index }) : weekday}
            </span>
          ))}
        </div>

        <div className="mw-calendar__body">
          <div
            key={viewKey}
            className={cx("mw-calendar__grid", enterGridClass)}
            role="grid"
            aria-label={monthLabel}
          >
            {calendarWeeks.flatMap((week) =>
              week.map((cell) => hideOutsideDays && cell.otherMonth ? (
                <span key={cell.isoDate} aria-hidden="true" />
              ) : (
                <button
                  key={cell.isoDate}
                  type="button"
                  className={cx(
                    "mw-calendar__day",
                    "mw-date-picker__day",
                    "mw-tabular",
                    cell.otherMonth && "mw-calendar__day--other-month",
                    cell.today && "mw-calendar__day--today",
                    cell.selected && "mw-calendar__day--selected",
                    cell.inRange && "mw-calendar__day--in-range",
                    cell.heat === 1 &&
                      !cell.selected &&
                      "mw-calendar__day--heat-1",
                    cell.heat === 2 &&
                      !cell.selected &&
                      "mw-calendar__day--heat-2",
                    cell.disabled && "mw-calendar__day--disabled",
                    !cell.otherMonth &&
                      Boolean(effectiveDays) &&
                      cell.count === 0 &&
                      "mw-calendar__day--muted",
                  )}
                  data-date={cell.isoDate}
                  data-count={
                    !cell.otherMonth && cell.count > 0 ? cell.count : undefined
                  }
                  data-heat={
                    !cell.otherMonth && cell.heat > 0 ? cell.heat : undefined
                  }
                  data-selected={cell.selected ? "" : undefined}
                  data-today={cell.today ? "" : undefined}
                  data-state={cell.selected ? "checked" : "unchecked"}
                  data-disabled={cell.disabled ? "" : undefined}
                  disabled={cell.disabled}
                  aria-label={dayLabel?.(cell)}
                  aria-current={cell.today ? "date" : undefined}
                  aria-selected={cell.selected}
                  aria-disabled={cell.disabled || undefined}
                  onClick={() => handleSelectDay(cell)}
                >
                  {renderDay ? renderDay({ cell }) : cell.day}
                </button>
              )),
            )}
          </div>
          {gridTransition.leaving ? (
            <div
              key={`leave-${gridTransition.leaving.viewKey}`}
              className={cx("mw-calendar__grid", leaveGridClass)}
              aria-hidden="true"
              inert={true}
            >
              {gridTransition.leaving.weeks.flatMap((week) =>
                week.map((cell) => hideOutsideDays && cell.otherMonth ? (
                  <span key={cell.isoDate} aria-hidden="true" />
                ) : (
                  <button
                    key={cell.isoDate}
                    type="button"
                    tabIndex={-1}
                    className={cx(
                      "mw-calendar__day",
                      "mw-date-picker__day",
                      "mw-tabular",
                      cell.otherMonth && "mw-calendar__day--other-month",
                      cell.today && "mw-calendar__day--today",
                      cell.selected && "mw-calendar__day--selected",
                      cell.inRange && "mw-calendar__day--in-range",
                      cell.heat === 1 &&
                        !cell.selected &&
                        "mw-calendar__day--heat-1",
                      cell.heat === 2 &&
                        !cell.selected &&
                        "mw-calendar__day--heat-2",
                      cell.disabled && "mw-calendar__day--disabled",
                      !cell.otherMonth &&
                        Boolean(effectiveDays) &&
                        cell.count === 0 &&
                        "mw-calendar__day--muted",
                    )}
                    disabled={cell.disabled}
                  >
                    {renderDay ? renderDay({ cell }) : cell.day}
                  </button>
                )),
              )}
            </div>
          ) : null}
        </div>
        {renderFooter?.(titleContext)}
      </div>
    );
  },
);

Calendar.displayName = "MwCalendar";

export default Calendar;
