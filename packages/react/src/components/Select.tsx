import * as PopoverPrimitive from "@radix-ui/react-popover";
import { useFrostSurfaceRef } from "../lib/frost";
import { Check, ChevronDown, LoaderCircle, Plus, X } from "lucide-react";
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CompositionEvent as ReactCompositionEvent,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type Ref,
} from "react";
import {
  isSameValue,
  resolveOptionDisabled,
  resolveOptionLabel as coreResolveOptionLabel,
  resolveOptionValue,
} from "@mango-write/ui-core/headless/option-accessor";
import { resolveAnchorOverlayZ, useOverlayLayer } from "../lib/overlay-layer";
import { useScrollFade } from "../lib/scroll-fade";
import { measureMaxTextWidth } from "../lib/text-fit";
import { Tooltip } from "../lib/tooltip";
import { useUiLocale } from "../locale";
import { mergeDescribedBy, useFormFieldContext } from "./form-field-context";
import type {
  SelectChangeEvent,
  SelectChipSlotProps,
  SelectDisplay,
  SelectFilterEvent,
  SelectFilterMode,
  SelectOptionAccessor,
  SelectOptionSlotProps,
  SelectProps,
  SelectSize,
  SelectValueSlotProps,
} from "./select-defs";

export type {
  SelectChangeEvent,
  SelectChipSlotProps,
  SelectDisplay,
  SelectFilterEvent,
  SelectFilterMode,
  SelectOptionAccessor,
  SelectOptionSlotProps,
  SelectProps,
  SelectSize,
  SelectValueSlotProps,
};

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const SelectPanelAncestorsContext = createContext<readonly string[]>([]);

const PLUS_RESERVE = 42;
const INPUT_MIN = 24;

function isNullishValue(val: unknown): boolean {
  return val === null || val === undefined;
}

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

function resolveSelectOptionLabel(
  option: any,
  optionLabel?: SelectOptionAccessor<any, string>,
): string {
  if (option === null || option === undefined) return "";
  if (typeof optionLabel === "function") {
    return String(optionLabel(option) ?? "");
  }
  if (typeof optionLabel === "string" && typeof option === "object") {
    return String((option as Record<string, unknown>)[optionLabel] ?? "");
  }
  if (typeof option === "object" && "label" in option) {
    return String((option as Record<string, unknown>).label ?? "");
  }
  return coreResolveOptionLabel(option, optionLabel);
}

type RenderEntry =
  | { kind: "group"; key: string; label: string; group: any }
  | { kind: "option"; key: string; option: any; flatIndex: number }
  | { kind: "create"; key: string; text: string; flatIndex: number };

const SelectBase = forwardRef<HTMLDivElement, SelectProps<any>>(function MwSelect(
  props,
  forwardedRef,
) {
  const {
    value: valueProp,
    modelValue,
    defaultValue,
    onValueChange,
    onChange,
    onFilter,
    onBeforeShow,
    onShow,
    onHide,
    onSearch,
    onClear,
    onRemoveTag,
    onCreate,
    onClick,
    open: openProp,
    defaultOpen = false,
    onOpenChange,
    options = [],
    optionLabel,
    optionValue,
    optionDisabled,
    optionGroupLabel,
    optionGroupChildren,
    multiple = false,
    closeOnSelect,
    display = "chip",
    maxTagCount = "responsive",
    maxSelectedLabels = 3,
    selectedItemsLabel = "{0} items selected",
    placeholder,
    filter = false,
    filterMode = "panel",
    filterPlaceholder,
    optionFilter,
    remote = false,
    debounceMs = 0,
    allowCreate = false,
    fallbackOption,
    showClear = false,
    allowEmpty = true,
    showCheck = true,
    showCheckbox = false,
    showSelectAll = false,
    hideList = false,
    editable = false,
    loading = false,
    loadingMessage,
    disabled: disabledProp,
    readonly: readonlyProp = false,
    readOnly = false,
    invalid: invalidProp,
    required: requiredProp,
    fluid = false,
    size,
    inputId,
    id,
    name,
    ariaLabel,
    ariaLabelledby,
    ariaDescribedby,
    emptyMessage,
    emptyFilterMessage,
    scrollHeight = "16rem",
    popupMatchSelectWidth = true,
    panelClass,
    overlayStyle,
    appendTo = "body",
    prefix,
    header,
    footer,
    empty,
    loadingNode,
    renderValue,
    renderChip,
    renderMaxTag,
    renderOption,
    renderGroupLabel,
    className,
    style,
    onKeyDown,
    ...restAttrs
  } = props;

  const formField = useFormFieldContext();
  const disabled = Boolean(disabledProp ?? formField.disabled ?? false);
  const invalid = Boolean(invalidProp ?? formField.invalid ?? false);
  const required = Boolean(requiredProp ?? formField.required ?? false);
  const resolvedInputId = inputId ?? formField.inputId;
  const isReadonly = Boolean(readonlyProp || readOnly);
  const { t } = useUiLocale();

  const isControlled = valueProp !== undefined || modelValue !== undefined;
  const controlledValue = valueProp !== undefined ? valueProp : modelValue;
  const [uncontrolledValue, setUncontrolledValue] = useState<any>(() =>
    defaultValue !== undefined ? defaultValue : multiple ? [] : null,
  );
  const currentValue = isControlled
    ? (controlledValue ?? (multiple ? [] : null))
    : uncontrolledValue;

  const isOpenControlled = openProp !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState<boolean>(defaultOpen);
  const isOpen = isOpenControlled ? Boolean(openProp) : uncontrolledOpen;
  const layer = useOverlayLayer(isOpen);

  const [filterQuery, setFilterQuery] = useState("");
  const [inlineTyping, setInlineTyping] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [fitTextWidth, setFitTextWidth] = useState(0);
  const [responsiveVisibleCount, setResponsiveVisibleCount] = useState(0);

  const triggerRef = useRef<HTMLDivElement | null>(null);
  const tagsRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const moreMeasureRef = useRef<HTMLSpanElement | null>(null);
  const editableInputRef = useRef<HTMLInputElement | null>(null);
  const filterInputRef = useRef<HTMLInputElement | null>(null);
  const listWrapNodeRef = useRef<HTMLDivElement | null>(null);
  const listboxNodeRef = useRef<HTMLUListElement | null>(null);
  const listWrapScrollRef = useScrollFade<HTMLDivElement>(
    { size: "sm" },
    listWrapNodeRef,
  );

  const isComposingRef = useRef(false);
  const suppressFocusOpenRef = useRef(false);
  const searchDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenOptionsRef = useRef<any[]>([]);
  const activeOptionIdentityRef = useRef<
    { kind: "option"; value: any } | { kind: "create" } | null
  >(null);
  const prevOpenRef = useRef(isOpen);

  const isInlineFilterRequested = filter && filterMode === "inline";
  const rendersInlineInput =
    (!multiple && (editable || isInlineFilterRequested)) ||
    (multiple && isInlineFilterRequested && display === "chip" && !renderValue);
  const isInlineFilter = isInlineFilterRequested && rendersInlineInput;
  const showPanelFilter = filter && (filterMode === "panel" || !rendersInlineInput);
  const shouldCloseOnSelect = closeOnSelect !== undefined ? closeOnSelect : !multiple;

  const generatedId = useId();
  const baseId = resolvedInputId ?? id ?? `mw-select-${generatedId}`;
  const selfPanelId = `${baseId}-panel`;
  const parentPanelIds = useContext(SelectPanelAncestorsContext);
  const descendantPanelIds = useMemo(
    () => [...parentPanelIds, selfPanelId],
    [parentPanelIds, selfPanelId],
  );
  const triggerId = rendersInlineInput ? (id ?? `mw-select-${generatedId}`) : baseId;
  const editableInputId = resolvedInputId ?? `${triggerId}-input`;
  const listboxId = `${baseId}-listbox`;
  const optionId = (index: number) => `${listboxId}-option-${index}`;

  const effectiveAriaLabel = ariaLabel ?? restAttrs["aria-label"];
  const effectiveAriaLabelledby = ariaLabelledby ?? restAttrs["aria-labelledby"];
  const effectiveAriaDescribedby = mergeDescribedBy(
    formField.describedBy,
    ariaDescribedby,
    restAttrs["aria-describedby"],
  );

  const resolvedSize = useMemo(() => {
    if (size === "sm" || size === "small") return "sm";
    if (size === "lg" || size === "large") return "lg";
    if (size === "xs" || size === "md") return size;
    return undefined;
  }, [size]);

  const getOptionLabel = useCallback(
    (opt: any) => resolveSelectOptionLabel(opt, optionLabel),
    [optionLabel],
  );
  const getOptionValue = useCallback(
    (opt: any) => resolveOptionValue(opt, optionValue),
    [optionValue],
  );
  const isOptionDisabled = useCallback(
    (opt: any) => resolveOptionDisabled(opt, optionDisabled),
    [optionDisabled],
  );

  const resolveGroupChildren = useCallback(
    (item: any): readonly any[] | null => {
      if (!item || typeof item !== "object") return null;
      if (typeof optionGroupChildren === "function") {
        const ch = optionGroupChildren(item);
        return Array.isArray(ch) ? ch : null;
      }
      if (typeof optionGroupChildren === "string") {
        const ch = (item as Record<string, unknown>)[optionGroupChildren];
        return Array.isArray(ch) ? ch : null;
      }
      if (
        "options" in item &&
        Array.isArray((item as Record<string, unknown>).options) &&
        typeof (item as Record<string, unknown>).label === "string" &&
        !("value" in item) &&
        !(typeof optionValue === "string" && optionValue in item)
      ) {
        return (item as Record<string, unknown>).options as readonly any[];
      }
      return null;
    },
    [optionGroupChildren, optionValue],
  );

  const resolveGroupLabel = useCallback(
    (group: any): string => {
      if (!group || typeof group !== "object") return "";
      if (typeof optionGroupLabel === "function") {
        return String(optionGroupLabel(group) ?? "");
      }
      if (typeof optionGroupLabel === "string") {
        return String((group as Record<string, unknown>)[optionGroupLabel] ?? "");
      }
      return String((group as Record<string, unknown>).label ?? "");
    },
    [optionGroupLabel],
  );

  const flatOptions = useMemo<any[]>(() => {
    const out: any[] = [];
    for (const item of options) {
      const children = resolveGroupChildren(item);
      if (children) {
        for (const ch of children) out.push(ch);
      } else {
        out.push(item);
      }
    }
    return out;
  }, [options, resolveGroupChildren]);

  // 更新历史可见选项缓存（支持异步切换候选或 fallbackOption 时的回显）
  useMemo(() => {
    const incoming: any[] = [...flatOptions];
    if (Array.isArray(fallbackOption)) incoming.push(...fallbackOption);
    else if (fallbackOption !== undefined && fallbackOption !== null) {
      incoming.push(fallbackOption);
    }
    if (!incoming.length) return;
    const next = [...seenOptionsRef.current];
    for (const opt of incoming) {
      const val = getOptionValue(opt);
      const idx = next.findIndex((existing) =>
        isSameValue(getOptionValue(existing), val),
      );
      if (idx >= 0) next[idx] = opt;
      else next.push(opt);
    }
    seenOptionsRef.current = next;
  }, [flatOptions, fallbackOption, getOptionValue]);

  const findKnownOption = useCallback(
    (val: any): any | undefined => {
      const fromCurrent = flatOptions.find((opt) =>
        isSameValue(getOptionValue(opt), val),
      );
      if (fromCurrent !== undefined) return fromCurrent;
      if (Array.isArray(fallbackOption)) {
        const fromFb = fallbackOption.find((opt) =>
          isSameValue(getOptionValue(opt), val),
        );
        if (fromFb !== undefined) return fromFb;
      } else if (
        fallbackOption !== undefined &&
        fallbackOption !== null &&
        isSameValue(getOptionValue(fallbackOption), val)
      ) {
        return fallbackOption;
      }
      return seenOptionsRef.current.find((opt) =>
        isSameValue(getOptionValue(opt), val),
      );
    },
    [flatOptions, fallbackOption, getOptionValue],
  );

  const currentValues = useMemo<any[]>(() => {
    if (!multiple) return [];
    return Array.isArray(currentValue) ? currentValue : [];
  }, [multiple, currentValue]);

  const isValueSelected = useCallback(
    (val: any): boolean => {
      if (multiple) {
        return currentValues.some((v) => isSameValue(v, val));
      }
      if (isNullishValue(currentValue)) return false;
      return isSameValue(val, currentValue);
    },
    [multiple, currentValues, currentValue],
  );

  const isOptionSelected = useCallback(
    (opt: any) => isValueSelected(getOptionValue(opt)),
    [isValueSelected, getOptionValue],
  );

  const selectedOption = useMemo(() => {
    if (multiple || isNullishValue(currentValue)) return undefined;
    return findKnownOption(currentValue);
  }, [multiple, currentValue, findKnownOption]);

  const selectedItems = useMemo(
    () =>
      currentValues.map((val) => {
        const matched = findKnownOption(val);
        return {
          value: val,
          option: matched ?? val,
          label: matched !== undefined ? getOptionLabel(matched) : String(val ?? ""),
        };
      }),
    [currentValues, findKnownOption, getOptionLabel],
  );

  const selectedOptions = useMemo(
    () =>
      multiple
        ? selectedItems.map((item) => item.option)
        : selectedOption !== undefined
          ? [selectedOption]
          : [],
    [multiple, selectedItems, selectedOption],
  );

  const hasValue = multiple ? currentValues.length > 0 : !isNullishValue(currentValue);
  const hasSelectedDisplay = useMemo(() => {
    if (!hasValue) return false;
    if (multiple) return true;
    if (selectedOption !== undefined) return true;
    return currentValue !== "";
  }, [hasValue, multiple, selectedOption, currentValue]);

  const displayLabel = useMemo(() => {
    if (multiple) {
      if (!currentValues.length) return "";
      if (
        maxSelectedLabels !== undefined &&
        maxSelectedLabels >= 0 &&
        currentValues.length > maxSelectedLabels
      ) {
        const count = String(currentValues.length);
        return (selectedItemsLabel || "{0} items selected")
          .replace(/\{0\}/g, count)
          .replace(/\{count\}/g, count);
      }
      return selectedItems.map((item) => item.label).join(", ");
    }
    if (selectedOption !== undefined) {
      return getOptionLabel(selectedOption);
    }
    if (isNullishValue(currentValue)) {
      return "";
    }
    return String(currentValue);
  }, [
    multiple,
    currentValues.length,
    maxSelectedLabels,
    selectedItemsLabel,
    selectedItems,
    selectedOption,
    currentValue,
    getOptionLabel,
  ]);

  const singleInlineInputValue = inlineTyping ? filterQuery : displayLabel;

  const hasClearableQuery =
    remote && isInlineFilter && !hasValue && filterQuery.length > 0;

  const showClearButton =
    showClear &&
    allowEmpty !== false &&
    (hasValue || hasClearableQuery) &&
    !disabled &&
    !isReadonly &&
    (!loading || remote);

  const measureFitWidth = useCallback(() => {
    const texts = flatOptions
      .filter((opt) => !isOptionDisabled(opt))
      .map((opt) => getOptionLabel(opt));
    if (placeholder) texts.push(placeholder);
    const measured = measureMaxTextWidth(triggerRef.current, texts);
    setFitTextWidth((prev) => (prev === measured ? prev : measured));
  }, [flatOptions, isOptionDisabled, getOptionLabel, placeholder]);

  useIsomorphicLayoutEffect(() => {
    measureFitWidth();
  }, [measureFitWidth]);

  useEffect(() => {
    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready
        .then(() => {
          if (!cancelled) measureFitWidth();
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [measureFitWidth]);

  const recalcChips = useCallback(() => {
    const total = selectedItems.length;
    if (!multiple || display !== "chip" || maxTagCount !== "responsive" || total === 0) {
      setResponsiveVisibleCount(total);
      return;
    }
    const container = tagsRef.current;
    const measure = measureRef.current;
    if (!container || !measure) {
      setResponsiveVisibleCount(total);
      return;
    }
    const cs = getComputedStyle(container);
    const gap = parseFloat(cs.columnGap || cs.gap || "0") || 0;
    const avail = container.getBoundingClientRect().width;
    if (avail <= 0) {
      setResponsiveVisibleCount(total);
      return;
    }
    const widths = Array.from(measure.children)
      .filter((el) => el !== moreMeasureRef.current)
      .map((el) => (el as HTMLElement).getBoundingClientRect().width);
    const measuredMore = moreMeasureRef.current?.getBoundingClientRect().width ?? 0;
    const plusReserve = measuredMore > 0 ? measuredMore : PLUS_RESERVE;
    const inputReserve = isInlineFilter ? gap + INPUT_MIN : 0;
    const totalWidth = widths.reduce((a, w) => a + w, 0) + gap * Math.max(total - 1, 0);
    if (totalWidth + inputReserve <= avail + 1) {
      setResponsiveVisibleCount(total);
      return;
    }
    let used = 0;
    let count = 0;
    for (let i = 0; i < total; i += 1) {
      const add = (count > 0 ? gap : 0) + (widths[i] ?? 0);
      if (used + add + gap + plusReserve + inputReserve <= avail) {
        used += add;
        count += 1;
      } else {
        break;
      }
    }
    setResponsiveVisibleCount(
      count === 0 && (total > 1 || isInlineFilter) ? 0 : Math.max(count, 1),
    );
  }, [selectedItems.length, multiple, display, maxTagCount, isInlineFilter]);

  useIsomorphicLayoutEffect(() => {
    recalcChips();
  }, [recalcChips, selectedItems]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => recalcChips());
    if (triggerRef.current) ro.observe(triggerRef.current);
    if (tagsRef.current) ro.observe(tagsRef.current);
    return () => ro.disconnect();
  }, [recalcChips, multiple, display, renderValue]);

  const visibleChipCount =
    typeof maxTagCount === "number"
      ? Math.min(selectedItems.length, Math.max(0, maxTagCount))
      : Math.min(selectedItems.length, responsiveVisibleCount);

  const visibleSelectedItems = selectedItems.slice(0, visibleChipCount);
  const omittedSelectedItems = selectedItems.slice(visibleChipCount);
  const overflowCount = omittedSelectedItems.length;

  const clearSearchDebounce = useCallback(() => {
    if (searchDebounceTimerRef.current !== null) {
      clearTimeout(searchDebounceTimerRef.current);
      searchDebounceTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearSearchDebounce(), [clearSearchDebounce]);

  const optionKey = useCallback(
    (option: any, index: number): string => {
      const val = getOptionValue(option);
      if (val !== null && typeof val === "object") {
        return `obj-${index}`;
      }
      return `${typeof val}:${String(val)}-${index}`;
    },
    [getOptionValue],
  );

  const matchesFilter = useCallback(
    (opt: any, q: string): boolean => {
      if (!q) return true;
      if (optionFilter) return optionFilter(opt, q);
      return getOptionLabel(opt).toLowerCase().includes(q);
    },
    [optionFilter, getOptionLabel],
  );

  const filteredEntries = useMemo<{
    rows: RenderEntry[];
    selectable: any[];
    createText: string | null;
  }>(() => {
    const q = filter && !remote ? filterQuery.trim().toLowerCase() : "";
    const rows: RenderEntry[] = [];
    const selectable: any[] = [];

    for (let gIdx = 0; gIdx < options.length; gIdx += 1) {
      const item = options[gIdx];
      const children = resolveGroupChildren(item);
      if (children) {
        const matchedChildren = q
          ? children.filter((ch) => matchesFilter(ch, q))
          : children;
        if (!matchedChildren.length) continue;
        rows.push({
          kind: "group",
          key: `group-${gIdx}-${resolveGroupLabel(item)}`,
          label: resolveGroupLabel(item),
          group: item,
        });
        for (const ch of matchedChildren) {
          const flatIndex = selectable.length;
          selectable.push(ch);
          rows.push({
            kind: "option",
            key: optionKey(ch, flatIndex),
            option: ch,
            flatIndex,
          });
        }
      } else if (!q || matchesFilter(item, q)) {
        const flatIndex = selectable.length;
        selectable.push(item);
        rows.push({
          kind: "option",
          key: optionKey(item, flatIndex),
          option: item,
          flatIndex,
        });
      }
    }

    let createText: string | null = null;
    const trimmed = filterQuery.trim();
    if (allowCreate && trimmed) {
      const needle = trimmed.toLowerCase();
      const existsInOptions = flatOptions.some(
        (opt) =>
          getOptionLabel(opt).trim().toLowerCase() === needle ||
          String(getOptionValue(opt) ?? "").trim().toLowerCase() === needle,
      );
      const existsInSelected = multiple
        ? selectedItems.some(
            (item) =>
              item.label.trim().toLowerCase() === needle ||
              String(item.value ?? "").trim().toLowerCase() === needle,
          )
        : !isNullishValue(currentValue) &&
          (displayLabel.trim().toLowerCase() === needle ||
            String(currentValue ?? "").trim().toLowerCase() === needle);
      if (!existsInOptions && !existsInSelected) {
        createText = trimmed;
        const flatIndex = selectable.length;
        rows.push({
          kind: "create",
          key: `create-${trimmed}`,
          text: trimmed,
          flatIndex,
        });
      }
    }

    return { rows, selectable, createText };
  }, [
    options,
    filter,
    remote,
    filterQuery,
    resolveGroupChildren,
    resolveGroupLabel,
    matchesFilter,
    optionKey,
    allowCreate,
    flatOptions,
    getOptionLabel,
    getOptionValue,
    multiple,
    selectedItems,
    currentValue,
    displayLabel,
  ]);

  const filteredOptions = filteredEntries.selectable;
  const totalNavigableCount =
    filteredOptions.length + (filteredEntries.createText ? 1 : 0);

  const enabledFilteredOptions = useMemo(
    () => filteredOptions.filter((opt) => !isOptionDisabled(opt)),
    [filteredOptions, isOptionDisabled],
  );

  const allFilteredSelected =
    multiple &&
    enabledFilteredOptions.length > 0 &&
    enabledFilteredOptions.every((opt) => isOptionSelected(opt));

  const emptyText = useMemo(() => {
    if (loading) return loadingMessage ?? t("common.select.searching");
    if (filterQuery.trim()) {
      return emptyFilterMessage ?? emptyMessage ?? t("common.select.noMatch");
    }
    return emptyMessage ?? t("common.select.empty");
  }, [loading, loadingMessage, filterQuery, emptyFilterMessage, emptyMessage, t]);

  const isNavigableIndexDisabled = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= totalNavigableCount) return true;
      if (idx === filteredOptions.length && filteredEntries.createText) return false;
      return isOptionDisabled(filteredOptions[idx]);
    },
    [totalNavigableCount, filteredOptions, filteredEntries.createText, isOptionDisabled],
  );

  const findInitialActiveIndex = useCallback(() => {
    if (hideList) return -1;
    if (!filteredOptions.length) return filteredEntries.createText ? 0 : -1;
    const selectedIdx = filteredOptions.findIndex(
      (opt) => isOptionSelected(opt) && !isOptionDisabled(opt),
    );
    if (selectedIdx >= 0) return selectedIdx;
    return filteredOptions.findIndex((opt) => !isOptionDisabled(opt));
  }, [hideList, filteredOptions, filteredEntries.createText, isOptionSelected, isOptionDisabled]);

  const findEdgeEnabledIndex = useCallback(
    (edge: "first" | "last") => {
      if (hideList || !totalNavigableCount) return -1;
      if (edge === "first") {
        for (let i = 0; i < totalNavigableCount; i += 1) {
          if (!isNavigableIndexDisabled(i)) return i;
        }
        return -1;
      }
      for (let i = totalNavigableCount - 1; i >= 0; i -= 1) {
        if (!isNavigableIndexDisabled(i)) return i;
      }
      return -1;
    },
    [hideList, totalNavigableCount, isNavigableIndexDisabled],
  );

  const findNextEnabledIndex = useCallback(
    (current: number, step: 1 | -1) => {
      if (hideList || !totalNavigableCount) return -1;
      let idx = current;
      for (let count = 0; count < totalNavigableCount; count += 1) {
        idx += step;
        if (idx < 0 || idx >= totalNavigableCount) return current;
        if (!isNavigableIndexDisabled(idx)) return idx;
      }
      return current;
    },
    [hideList, totalNavigableCount, isNavigableIndexDisabled],
  );

  useEffect(() => {
    if (hideList || activeIndex < 0) {
      activeOptionIdentityRef.current = null;
    } else if (activeIndex === filteredOptions.length && filteredEntries.createText) {
      activeOptionIdentityRef.current = { kind: "create" };
    } else if (activeIndex < filteredOptions.length) {
      activeOptionIdentityRef.current = {
        kind: "option",
        value: getOptionValue(filteredOptions[activeIndex]),
      };
    } else {
      activeOptionIdentityRef.current = null;
    }

    if (!isOpen || activeIndex < 0) return;
    const item =
      listboxNodeRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[
        activeIndex
      ];
    item?.scrollIntoView?.({ block: "nearest" });
  }, [isOpen, hideList, activeIndex, filteredOptions, filteredEntries.createText, getOptionValue]);

  useEffect(() => {
    const prev = prevOpenRef.current;
    prevOpenRef.current = isOpen;
    if (isOpen && !prev) {
      if (!isInlineFilter) {
        setFilterQuery("");
      }
      setActiveIndex(findInitialActiveIndex());
      onShow?.();
    } else if (!isOpen && prev) {
      setFilterQuery("");
      setInlineTyping(false);
      setActiveIndex(-1);
      clearSearchDebounce();
      onHide?.();
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return;
    if (hideList) {
      setActiveIndex(-1);
      return;
    }
    const idObj = activeOptionIdentityRef.current;
    if (idObj?.kind === "create" && filteredEntries.createText) {
      setActiveIndex(filteredOptions.length);
      return;
    }
    if (idObj?.kind === "option") {
      const preserved = filteredOptions.findIndex(
        (opt) => !isOptionDisabled(opt) && isSameValue(getOptionValue(opt), idObj.value),
      );
      if (preserved >= 0) {
        setActiveIndex(preserved);
        return;
      }
    }
    if (isNavigableIndexDisabled(activeIndex)) {
      setActiveIndex(findInitialActiveIndex());
    }
  }, [
    isOpen,
    hideList,
    filteredEntries,
    filteredOptions,
    activeIndex,
    isOptionDisabled,
    getOptionValue,
    isNavigableIndexDisabled,
    findInitialActiveIndex,
  ]);

  const setOpenState = useCallback(
    (next: boolean) => {
      if (!isOpenControlled) {
        setUncontrolledOpen(next);
      }
      onOpenChange?.(next);
    },
    [isOpenControlled, onOpenChange],
  );

  const openPanel = useCallback(() => {
    if (disabled || isReadonly || (loading && !remote)) return;
    if (isOpen) return;
    onBeforeShow?.();
    setOpenState(true);
  }, [disabled, isReadonly, loading, remote, isOpen, onBeforeShow, setOpenState]);

  const closePanel = useCallback(
    (restoreFocus = false) => {
      if (!isOpen) return;
      setOpenState(false);
      if (restoreFocus) {
        queueMicrotask(() => {
          if (rendersInlineInput) {
            const input = editableInputRef.current;
            if (input && document.activeElement !== input) {
              if (isInlineFilter) {
                suppressFocusOpenRef.current = true;
                input.focus();
                queueMicrotask(() => {
                  suppressFocusOpenRef.current = false;
                });
              } else {
                input.focus();
              }
            }
          } else {
            triggerRef.current?.focus();
          }
        });
      }
    },
    [isOpen, setOpenState, rendersInlineInput, isInlineFilter],
  );

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        openPanel();
      } else {
        closePanel(false);
      }
    },
    [openPanel, closePanel],
  );

  const commitValue = useCallback(
    (nextVal: any, originalEvent?: Event) => {
      if (!isControlled) {
        setUncontrolledValue(nextVal);
      }
      onValueChange?.(nextVal);
      onChange?.({ value: nextVal, originalEvent });
    },
    [isControlled, onValueChange, onChange],
  );

  const selectOption = useCallback(
    (option: any, originalEvent?: Event) => {
      if (disabled || isReadonly || isOptionDisabled(option)) return;
      const nextVal = getOptionValue(option);
      if (multiple) {
        const exists = isValueSelected(nextVal);
        const next = exists
          ? currentValues.filter((v) => !isSameValue(v, nextVal))
          : [...currentValues, nextVal];
        commitValue(next, originalEvent);
        if (isInlineFilter) {
          setFilterQuery("");
          queueMicrotask(() => editableInputRef.current?.focus());
        }
        if (shouldCloseOnSelect) {
          closePanel(true);
        }
        return;
      }
      commitValue(nextVal, originalEvent);
      setInlineTyping(false);
      setFilterQuery("");
      if (shouldCloseOnSelect) {
        closePanel(true);
      }
    },
    [
      disabled,
      isReadonly,
      isOptionDisabled,
      getOptionValue,
      multiple,
      isValueSelected,
      currentValues,
      commitValue,
      isInlineFilter,
      shouldCloseOnSelect,
      closePanel,
    ],
  );

  const selectCreateOption = useCallback(
    (text: string, originalEvent?: Event) => {
      if (disabled || isReadonly) return;
      const trimmed = text.trim();
      if (!trimmed) return;
      const needle = trimmed.toLowerCase();
      const alreadySelected = multiple
        ? selectedItems.some(
            (item) =>
              item.label.trim().toLowerCase() === needle ||
              String(item.value ?? "").trim().toLowerCase() === needle,
          )
        : isValueSelected(trimmed);
      if (!alreadySelected) {
        onCreate?.(trimmed);
      }
      if (multiple) {
        if (!alreadySelected) {
          commitValue([...currentValues, trimmed], originalEvent);
        }
        setFilterQuery("");
        if (isInlineFilter) {
          queueMicrotask(() => editableInputRef.current?.focus());
        }
        if (shouldCloseOnSelect) closePanel(true);
      } else {
        if (!alreadySelected) {
          commitValue(trimmed, originalEvent);
        }
        setFilterQuery("");
        setInlineTyping(false);
        if (shouldCloseOnSelect) closePanel(true);
      }
    },
    [
      disabled,
      isReadonly,
      multiple,
      selectedItems,
      isValueSelected,
      onCreate,
      commitValue,
      currentValues,
      isInlineFilter,
      shouldCloseOnSelect,
      closePanel,
    ],
  );

  const removeValue = useCallback(
    (val: any, originalEvent?: Event) => {
      if (disabled || isReadonly || !multiple) return;
      const next = currentValues.filter((v) => !isSameValue(v, val));
      onRemoveTag?.(val);
      commitValue(next, originalEvent);
    },
    [disabled, isReadonly, multiple, currentValues, onRemoveTag, commitValue],
  );

  const toggleSelectAll = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (disabled || isReadonly || !multiple) return;
      const enabledVals = enabledFilteredOptions.map((opt) => getOptionValue(opt));
      if (allFilteredSelected) {
        const next = currentValues.filter(
          (v) => !enabledVals.some((ev) => isSameValue(ev, v)),
        );
        commitValue(next, event.nativeEvent);
      } else {
        const next = [...currentValues];
        for (const ev of enabledVals) {
          if (!next.some((v) => isSameValue(v, ev))) next.push(ev);
        }
        commitValue(next, event.nativeEvent);
      }
    },
    [
      disabled,
      isReadonly,
      multiple,
      enabledFilteredOptions,
      getOptionValue,
      allFilteredSelected,
      currentValues,
      commitValue,
    ],
  );

  const emitQueryChange = useCallback(
    (nextQuery: string, originalEvent?: Event) => {
      setFilterQuery(nextQuery);
      onFilter?.({ value: nextQuery, originalEvent });
      clearSearchDebounce();
      if (debounceMs > 0) {
        searchDebounceTimerRef.current = setTimeout(() => {
          searchDebounceTimerRef.current = null;
          onSearch?.(nextQuery);
        }, debounceMs);
      } else {
        onSearch?.(nextQuery);
      }
    },
    [onFilter, clearSearchDebounce, debounceMs, onSearch],
  );

  const handleClear = useCallback(
    (event?: ReactMouseEvent<HTMLButtonElement>) => {
      event?.stopPropagation();
      if (disabled || isReadonly || allowEmpty === false) return;
      if (!hasValue && hasClearableQuery) {
        setInlineTyping(false);
        emitQueryChange("", event?.nativeEvent);
        return;
      }
      onClear?.();
      if (multiple) {
        commitValue([], event?.nativeEvent);
      } else {
        commitValue(null, event?.nativeEvent);
      }
      setFilterQuery("");
      setInlineTyping(false);
      if (!multiple) {
        closePanel(true);
      }
    },
    [
      disabled,
      isReadonly,
      allowEmpty,
      hasValue,
      hasClearableQuery,
      emitQueryChange,
      onClear,
      multiple,
      commitValue,
      closePanel,
    ],
  );

  const isImeEvent = (event: {
    nativeEvent?: Event;
    isComposing?: boolean;
    keyCode?: number;
  }): boolean =>
    isComposingRef.current ||
    Boolean((event.nativeEvent as InputEvent | KeyboardEvent | undefined)?.isComposing) ||
    Boolean(event.isComposing) ||
    event.keyCode === 229;

  const handleCompositionStart = () => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = (
    event: ReactCompositionEvent<HTMLInputElement>,
    source: "editable" | "filter",
  ) => {
    isComposingRef.current = false;
    const nextVal = event.currentTarget.value;
    if (source === "editable") {
      if (isInlineFilter) {
        setInlineTyping(true);
        if (!isOpen && !remote) openPanel();
        emitQueryChange(nextVal, event.nativeEvent);
      } else {
        commitValue(nextVal, event.nativeEvent);
      }
    } else {
      emitQueryChange(nextVal, event.nativeEvent);
    }
  };

  const handleEditableChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (disabled || isReadonly) return;
    const nextVal = event.target.value;
    if (isImeEvent(event)) {
      if (isInlineFilter) {
        setInlineTyping(true);
        setFilterQuery(nextVal);
      }
      return;
    }
    if (isInlineFilter) {
      if (remote && !multiple && nextVal === "") {
        setInlineTyping(false);
        emitQueryChange("", event.nativeEvent);
        return;
      }
      setInlineTyping(true);
      if (!isOpen && !remote) openPanel();
      emitQueryChange(nextVal, event.nativeEvent);
      return;
    }
    commitValue(nextVal, event.nativeEvent);
  };

  const handleInlineFocus = () => {
    if (disabled || isReadonly || !isInlineFilter) return;
    if (suppressFocusOpenRef.current) {
      suppressFocusOpenRef.current = false;
      return;
    }
    if (!isOpen) openPanel();
    if (!multiple) {
      queueMicrotask(() => editableInputRef.current?.select());
    }
  };

  const handleInlineBlur = () => {
    if (!isInlineFilter) return;
    if (!isOpen) {
      setFilterQuery("");
      setInlineTyping(false);
    }
  };

  const handleFilterChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextQuery = event.target.value;
    if (isImeEvent(event)) {
      setFilterQuery(nextQuery);
      return;
    }
    emitQueryChange(nextQuery, event.nativeEvent);
  };

  const isExternalInteractiveTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    if (
      target === triggerRef.current ||
      target === editableInputRef.current ||
      target === filterInputRef.current
    ) {
      return false;
    }
    if (target.closest(".mw-select__header, .mw-select__footer")) return true;
    const interactive = target.closest(
      'button, a[href], input, textarea, select, [contenteditable="true"]',
    );
    return interactive !== null && interactive !== triggerRef.current;
  };

  const handleNavigationKeydown = (
    event: ReactKeyboardEvent<HTMLElement>,
    fromInput = false,
  ) => {
    if (disabled || isReadonly || (loading && !remote)) return;
    if (isImeEvent(event)) return;

    if (event.key === "Escape") {
      if (isOpen) {
        event.preventDefault();
        event.stopPropagation();
        closePanel(true);
      } else if (remote && (loading || filterQuery.length > 0 || inlineTyping)) {
        event.preventDefault();
        event.stopPropagation();
        clearSearchDebounce();
        setFilterQuery("");
        setInlineTyping(false);
        onOpenChange?.(false);
      }
      return;
    }

    if (
      event.key === "Backspace" &&
      fromInput &&
      multiple &&
      isInlineFilter &&
      filterQuery.length === 0 &&
      currentValues.length > 0
    ) {
      const removed = currentValues[currentValues.length - 1];
      removeValue(removed, event.nativeEvent);
      return;
    }

    if (isOpen && hideList) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) {
        openPanel();
        return;
      }
      setActiveIndex((prev) =>
        prev < 0 ? findEdgeEnabledIndex("first") : findNextEnabledIndex(prev, 1),
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        openPanel();
        return;
      }
      setActiveIndex((prev) =>
        prev < 0 ? findEdgeEnabledIndex("last") : findNextEnabledIndex(prev, -1),
      );
    } else if (event.key === "Home") {
      if (isOpen) {
        event.preventDefault();
        setActiveIndex(findEdgeEnabledIndex("first"));
      }
    } else if (event.key === "End") {
      if (isOpen) {
        event.preventDefault();
        setActiveIndex(findEdgeEnabledIndex("last"));
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!isOpen) {
        openPanel();
        return;
      }
      if (
        filteredEntries.createText &&
        (activeIndex === filteredOptions.length || filteredOptions.length === 0)
      ) {
        selectCreateOption(filteredEntries.createText, event.nativeEvent);
        return;
      }
      const option = filteredOptions[activeIndex];
      if (option !== undefined && !isOptionDisabled(option)) {
        selectOption(option, event.nativeEvent);
      }
    } else if (event.key === " " && !fromInput) {
      event.preventDefault();
      if (!isOpen) {
        openPanel();
        return;
      }
      const option = filteredOptions[activeIndex];
      if (option !== undefined && !isOptionDisabled(option)) {
        selectOption(option, event.nativeEvent);
      }
    }
  };

  const handleTriggerClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (disabled) return;
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (isReadonly || (loading && !remote)) return;
    if (isInlineFilter) {
      editableInputRef.current?.focus();
      if (!isOpen) openPanel();
      return;
    }
    if (isOpen) {
      closePanel(false);
    } else {
      openPanel();
    }
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (isExternalInteractiveTarget(event.target)) return;
    const isInputTarget =
      (event.target as HTMLElement | null)?.tagName === "INPUT";
    handleNavigationKeydown(event, isInputTarget);
  };

  const panelZIndex = isOpen
    ? resolveAnchorOverlayZ(triggerRef.current, layer.slot, layer.layerZ)
    : layer.layerZ;

  const rootClassName = cx(
    "mw-select",
    "mw-control",
    resolvedSize && `mw-select--${resolvedSize}`,
    resolvedSize && `mw-size-${resolvedSize}`,
    fluid && "mw-select--fluid",
    multiple && "mw-select--multiple",
    isInlineFilter && "mw-select--inline-filter",
    disabled && "mw-select--disabled",
    isReadonly && "mw-select--readonly",
    invalid && "mw-select--invalid",
    loading && "mw-select--loading",
    isOpen && "mw-select--open",
    editable && "mw-select--editable",
    showClear && allowEmpty !== false && "mw-select--clearable",
    className,
  );

  const rootStyle: CSSProperties = {
    ...style,
    "--mw-select-fit-text": `${fitTextWidth}px`,
  } as CSSProperties;

  const portalContainer =
    appendTo && appendTo !== "body" && appendTo !== "self"
      ? appendTo
      : undefined;

  const isTargetInOwnedChildSelectPanel = (target: Node | null): boolean => {
    if (!(target instanceof Element)) return false;
    const otherPanel = target.closest<HTMLElement>("[data-mw-select-panel]");
    if (!otherPanel) return false;
    const parents = otherPanel.dataset.parentSelectPanels?.split(",") ?? [];
    return parents.includes(selfPanelId);
  };

  const selectFrostRef = useFrostSurfaceRef<HTMLDivElement>({
    variant: "regular",
    motion: "grow",
    open: isOpen,
  });

  const panelContent = (
    <SelectPanelAncestorsContext.Provider value={descendantPanelIds}>
      <PopoverPrimitive.Content
        ref={selectFrostRef}
        data-mw-select-panel=""
        data-select-panel-id={selfPanelId}
        data-parent-select-panels={
          parentPanelIds.length ? parentPanelIds.join(",") : undefined
        }
        data-layer-slot={String(layer.slot)}
        data-layer-z={panelZIndex ?? "1300"}
        className={cx("mw-select__panel mw-frost mw-scroll-scope", panelClass)}
        style={{
          ...(typeof popupMatchSelectWidth === "number"
            ? { minWidth: `min(${popupMatchSelectWidth}px, calc(100vw - 16px))` }
            : popupMatchSelectWidth === false
              ? { minWidth: 0 }
              : undefined),
          ...(panelZIndex ? { zIndex: panelZIndex } : undefined),
          ...overlayStyle,
        }}
        sideOffset={4}
        align="start"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (showPanelFilter) {
            queueMicrotask(() => {
              filterInputRef.current?.focus();
            });
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          const target = event.target as Node | null;
          if (
            triggerRef.current?.contains(target) ||
            isTargetInOwnedChildSelectPanel(target)
          ) {
            event.preventDefault();
          }
        }}
        onInteractOutside={(event) => {
          const target = event.target as Node | null;
          if (
            triggerRef.current?.contains(target) ||
            isTargetInOwnedChildSelectPanel(target)
          ) {
            event.preventDefault();
          }
        }}
        onEscapeKeyDown={(event) => {
          event.stopPropagation();
          closePanel(true);
        }}
        onKeyDown={(event) => {
          if (event.defaultPrevented) return;
          if (isExternalInteractiveTarget(event.target)) {
            if (event.key === "Escape" && !isImeEvent(event) && isOpen) {
              event.preventDefault();
              event.stopPropagation();
              closePanel(true);
            }
            return;
          }
          const isInputTarget =
            (event.target as HTMLElement | null)?.tagName === "INPUT";
          handleNavigationKeydown(event, isInputTarget);
        }}
      >
        {header !== undefined && header !== null && (
          <div className="mw-select__header">{header}</div>
        )}

        {(showPanelFilter || (multiple && showSelectAll)) && (
          <div className="mw-select__filter-wrap">
            {multiple && showSelectAll && (
              <button
                type="button"
                role="checkbox"
                className={cx(
                  "mw-select__toggle-all",
                  allFilteredSelected && "mw-select__toggle-all--checked",
                )}
                aria-checked={allFilteredSelected ? "true" : "false"}
                disabled={
                  disabled || isReadonly || enabledFilteredOptions.length === 0
                }
                onMouseDown={(event) => event.preventDefault()}
                onClick={toggleSelectAll}
              >
                {allFilteredSelected && <Check aria-hidden="true" />}
              </button>
            )}
            {showPanelFilter && (
              <input
                ref={filterInputRef}
                type="text"
                className="mw-select__filter-input mw-control mw-input"
                value={filterQuery}
                placeholder={filterPlaceholder}
                aria-label={filterPlaceholder || effectiveAriaLabel}
                aria-controls={hideList ? undefined : listboxId}
                aria-activedescendant={
                  !hideList && activeIndex >= 0
                    ? optionId(activeIndex)
                    : undefined
                }
                autoComplete="off"
                spellCheck={false}
                onCompositionStart={handleCompositionStart}
                onCompositionEnd={(event) => handleCompositionEnd(event, "filter")}
                onChange={handleFilterChange}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  handleNavigationKeydown(event, true);
                }}
              />
            )}
          </div>
        )}

        {!hideList && (
          <div
            ref={listWrapScrollRef}
            className="mw-select__list-wrap mw-scroll"
            style={{ maxHeight: scrollHeight }}
          >
            <ul
              id={listboxId}
              ref={listboxNodeRef}
              role="listbox"
              className="mw-select__list"
              aria-multiselectable={multiple ? "true" : undefined}
              aria-label={effectiveAriaLabel}
              aria-labelledby={effectiveAriaLabelledby}
            >
              {filteredEntries.rows.map((entry) => {
                if (entry.kind === "group") {
                  return (
                    <li
                      key={entry.key}
                      role="presentation"
                      className="mw-select__group-label"
                    >
                      {renderGroupLabel
                        ? renderGroupLabel({
                            group: entry.group,
                            label: entry.label,
                          })
                        : entry.label}
                    </li>
                  );
                }

                if (entry.kind === "create") {
                  const highlighted = entry.flatIndex === activeIndex;
                  return (
                    <li
                      key={entry.key}
                      id={optionId(entry.flatIndex)}
                      role="option"
                      className={cx(
                        "mw-select__option mw-select__option--create",
                        highlighted && "mw-select__option--highlighted",
                      )}
                      aria-selected={false}
                      data-highlighted={highlighted ? "" : undefined}
                      onMouseMove={() => setActiveIndex(entry.flatIndex)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) =>
                        selectCreateOption(entry.text, event.nativeEvent)
                      }
                    >
                      <Plus className="mw-select__check" aria-hidden="true" />
                      <span className="mw-select__option-label">
                        {entry.text}
                      </span>
                    </li>
                  );
                }

                const option = entry.option;
                const selected = isOptionSelected(option);
                const optDisabled = isOptionDisabled(option);
                const highlighted = entry.flatIndex === activeIndex;
                const label = getOptionLabel(option);

                return (
                  <li
                    key={entry.key}
                    id={optionId(entry.flatIndex)}
                    role="option"
                    className={cx(
                      "mw-select__option",
                      selected && "mw-select__option--selected",
                      highlighted && "mw-select__option--highlighted",
                      optDisabled && "mw-select__option--disabled",
                    )}
                    aria-label={label}
                    aria-selected={selected}
                    aria-disabled={optDisabled || undefined}
                    data-state={selected ? "checked" : "unchecked"}
                    data-highlighted={highlighted ? "" : undefined}
                    data-disabled={optDisabled ? "" : undefined}
                    onMouseMove={() => {
                      if (!optDisabled) setActiveIndex(entry.flatIndex);
                    }}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => selectOption(option, event.nativeEvent)}
                  >
                    {multiple && showCheckbox && (
                      <span className="mw-select__checkbox" aria-hidden="true">
                        {selected && <Check aria-hidden="true" />}
                      </span>
                    )}
                    <span className="mw-select__option-label">
                      {renderOption
                        ? renderOption({
                            option,
                            index: entry.flatIndex,
                            selected,
                            disabled: optDisabled,
                            label,
                          })
                        : label}
                    </span>
                    {showCheck && !(multiple && showCheckbox) && selected && (
                      <Check className="mw-select__check" aria-hidden="true" />
                    )}
                  </li>
                );
              })}

              {filteredEntries.rows.length === 0 && (
                <li className="mw-select__empty" role="presentation">
                  {loading && loadingNode !== undefined
                    ? loadingNode
                    : empty !== undefined
                      ? empty
                      : emptyText}
                </li>
              )}
            </ul>
          </div>
        )}

        {footer !== undefined && footer !== null && (
          <div className="mw-select__footer">{footer}</div>
        )}
      </PopoverPrimitive.Content>
    </SelectPanelAncestorsContext.Provider>
  );

  return (
    <PopoverPrimitive.Root open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverPrimitive.Anchor asChild>
        <div
          {...restAttrs}
          ref={(node) => {
            triggerRef.current = node;
            setMergedRef(forwardedRef, node);
          }}
          id={triggerId}
          className={rootClassName}
          style={rootStyle}
          role={rendersInlineInput ? undefined : "combobox"}
          aria-haspopup={rendersInlineInput ? undefined : "listbox"}
          aria-expanded={rendersInlineInput ? undefined : isOpen}
          aria-controls={rendersInlineInput || hideList ? undefined : listboxId}
          aria-activedescendant={
            !rendersInlineInput && !hideList && isOpen && activeIndex >= 0
              ? optionId(activeIndex)
              : undefined
          }
          aria-label={rendersInlineInput ? undefined : effectiveAriaLabel}
          aria-labelledby={rendersInlineInput ? undefined : effectiveAriaLabelledby}
          aria-describedby={rendersInlineInput ? undefined : effectiveAriaDescribedby}
          aria-invalid={!rendersInlineInput ? (invalid || undefined) : undefined}
          aria-required={!rendersInlineInput ? (required || undefined) : undefined}
          aria-disabled={!rendersInlineInput ? (disabled || undefined) : undefined}
          aria-readonly={!rendersInlineInput ? (isReadonly || undefined) : undefined}
          tabIndex={rendersInlineInput || disabled ? -1 : 0}
          data-state={isOpen ? "open" : "closed"}
          data-has-value={hasValue ? "" : undefined}
          data-disabled={disabled ? "true" : undefined}
          data-readonly={isReadonly ? "true" : undefined}
          data-invalid={invalid ? "true" : undefined}
          data-loading={loading ? "true" : undefined}
          data-placeholder={!hasSelectedDisplay ? "" : undefined}
          data-size={resolvedSize}
          onClick={handleTriggerClick}
          onKeyDown={handleTriggerKeyDown}
        >
          {prefix !== undefined && prefix !== null && (
            <span className="mw-select__prefix" aria-hidden="true">
              {prefix}
            </span>
          )}

          {!multiple && rendersInlineInput ? (
            <input
              id={editableInputId}
              ref={editableInputRef}
              name={name}
              type="text"
              className={
                isInlineFilter ? "mw-select__inline-input" : "mw-select__input"
              }
              value={isInlineFilter ? singleInlineInputValue : displayLabel}
              placeholder={placeholder}
              disabled={disabled}
              readOnly={isReadonly}
              required={required}
              role="combobox"
              aria-haspopup="listbox"
              aria-expanded={isOpen}
              aria-controls={hideList ? undefined : listboxId}
              aria-activedescendant={
                !hideList && isOpen && activeIndex >= 0
                  ? optionId(activeIndex)
                  : undefined
              }
              aria-label={effectiveAriaLabel}
              aria-labelledby={effectiveAriaLabelledby}
              aria-describedby={effectiveAriaDescribedby}
              aria-invalid={invalid || undefined}
              aria-required={required || undefined}
              autoComplete="off"
              spellCheck={false}
              onClick={(event) => {
                event.stopPropagation();
                if (isInlineFilter && !isOpen) openPanel();
              }}
              onFocus={handleInlineFocus}
              onBlur={handleInlineBlur}
              onCompositionStart={handleCompositionStart}
              onCompositionEnd={(event) => handleCompositionEnd(event, "editable")}
              onChange={handleEditableChange}
              onKeyDown={(event) => {
                event.stopPropagation();
                handleNavigationKeydown(event, true);
              }}
            />
          ) : multiple && display === "chip" && !renderValue ? (
            <div ref={tagsRef} className="mw-select__tags">
              {visibleSelectedItems.map((item, idx) => (
                <span
                  key={`chip-${idx}-${String(item.value)}`}
                  style={{ display: "contents" }}
                >
                  {renderChip ? (
                    renderChip({
                      option: item.option,
                      label: item.label,
                      index: idx,
                      remove: () => removeValue(item.value),
                    })
                  ) : (
                    <span className="mw-select__chip">
                      <span className="mw-select__chip-label">{item.label}</span>
                      {!disabled && !isReadonly && (
                        <button
                          type="button"
                          className="mw-select__chip-remove"
                          aria-label={t("common.select.remove", {
                            label: item.label,
                          })}
                          onMouseDown={(event) => {
                            event.stopPropagation();
                            event.preventDefault();
                          }}
                          onClick={(event) => {
                            event.stopPropagation();
                            removeValue(item.value, event.nativeEvent);
                          }}
                        >
                          <X aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  )}
                </span>
              ))}

              {overflowCount > 0 &&
                (renderMaxTag ? (
                  renderMaxTag({
                    omittedOptions: omittedSelectedItems.map((i) => i.option),
                    count: overflowCount,
                  })
                ) : (
                  <Tooltip
                    content={omittedSelectedItems.map((i) => i.label).join(", ")}
                  >
                    <span
                      className="mw-select__chip mw-select__chip--more"
                      data-tooltip={omittedSelectedItems
                        .map((i) => i.label)
                        .join(", ")}
                    >
                      +{overflowCount}
                    </span>
                  </Tooltip>
                ))}

              {isInlineFilter ? (
                <input
                  id={editableInputId}
                  ref={editableInputRef}
                  type="text"
                  className="mw-select__inline-input"
                  value={filterQuery}
                  placeholder={hasValue ? "" : placeholder}
                  disabled={disabled}
                  readOnly={isReadonly}
                  required={required && !hasValue}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-haspopup="listbox"
                  aria-expanded={isOpen}
                  aria-controls={hideList ? undefined : listboxId}
                  aria-activedescendant={
                    !hideList && isOpen && activeIndex >= 0
                      ? optionId(activeIndex)
                      : undefined
                  }
                  aria-label={effectiveAriaLabel}
                  aria-labelledby={effectiveAriaLabelledby}
                  aria-describedby={effectiveAriaDescribedby}
                  aria-invalid={invalid || undefined}
                  aria-required={required || undefined}
                  autoComplete="off"
                  spellCheck={false}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!isOpen) openPanel();
                  }}
                  onFocus={handleInlineFocus}
                  onBlur={handleInlineBlur}
                  onCompositionStart={handleCompositionStart}
                  onCompositionEnd={(event) =>
                    handleCompositionEnd(event, "editable")
                  }
                  onChange={handleEditableChange}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    handleNavigationKeydown(event, true);
                  }}
                />
              ) : (
                !hasValue && (
                  <span className="mw-select__label mw-select__label--placeholder">
                    {placeholder ?? ""}
                  </span>
                )
              )}
            </div>
          ) : (
            <span
              className={cx(
                "mw-select__label",
                !hasSelectedDisplay && "mw-select__label--placeholder",
              )}
            >
              {renderValue
                ? renderValue({
                    value: currentValue,
                    option: selectedOption,
                    selectedOptions,
                    placeholder,
                    label: displayLabel,
                    clear: () => handleClear(),
                  })
                : hasSelectedDisplay
                  ? displayLabel
                  : (placeholder ?? "")}
            </span>
          )}

          {multiple && display === "chip" && maxTagCount === "responsive" && !renderValue && (
            <div ref={measureRef} className="mw-select__measure" aria-hidden="true">
              {selectedItems.map((item, idx) =>
                renderChip ? (
                  <span key={`measure-${idx}`} style={{ display: "contents" }}>
                    {renderChip({
                      option: item.option,
                      label: item.label,
                      index: idx,
                      remove: () => {},
                    })}
                  </span>
                ) : (
                  <span key={`measure-${idx}`} className="mw-select__chip">
                    <span className="mw-select__chip-label">{item.label}</span>
                    {!disabled && !isReadonly && (
                      <X className="mw-select__chip-remove" aria-hidden="true" />
                    )}
                  </span>
                ),
              )}
            </div>
          )}
          {multiple && display === "chip" && maxTagCount === "responsive" && !renderValue && (
            <span
              ref={moreMeasureRef}
              className="mw-select__measure mw-select__chip mw-select__chip--more"
              aria-hidden="true"
            >
              +{Math.max(selectedItems.length, 1)}
            </span>
          )}

          {!rendersInlineInput && name && (
            <input
              type="hidden"
              name={name}
              value={
                multiple
                  ? currentValues.map((v) => String(v ?? "")).join(",")
                  : isNullishValue(currentValue)
                    ? ""
                    : String(currentValue)
              }
              disabled={disabled}
            />
          )}

          {showClearButton && (
            <button
              type="button"
              className="mw-select__clear"
              aria-label={t("common.select.clear")}
              tabIndex={-1}
              onMouseDown={(event) => {
                event.stopPropagation();
                event.preventDefault();
              }}
              onClick={handleClear}
            >
              <X className="mw-select__clear-icon" aria-hidden="true" />
            </button>
          )}

          <span className="mw-select__dropdown" aria-hidden="true">
            {loading ? (
              <LoaderCircle className="mw-select__spinner" />
            ) : (
              <ChevronDown className="mw-select__chevron" />
            )}
          </span>
        </div>
      </PopoverPrimitive.Anchor>

      {appendTo === "self" ? (
        panelContent
      ) : (
        <PopoverPrimitive.Portal container={portalContainer}>
          {panelContent}
        </PopoverPrimitive.Portal>
      )}
    </PopoverPrimitive.Root>
  );
});

SelectBase.displayName = "MwSelect";

export type SelectComponent = (<T = any>(
  props: SelectProps<T> & { ref?: Ref<HTMLDivElement> },
) => ReactElement | null) & {
  displayName?: string;
};

export const Select = SelectBase as unknown as SelectComponent;
Select.displayName = "MwSelect";

export default Select;
