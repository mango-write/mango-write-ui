import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CompositionEvent,
  type FormEvent,
  type InputHTMLAttributes,
} from "react";
import { X } from "lucide-react";
import { triggerInputShake } from "@mango-write/ui-core/runtime/motion";
import { mergeDescribedBy, useFormFieldContext } from "./form-field-context";
import { useUiLocale } from "../locale";
import { useMergedElementRef } from "../lib/motion";
import { Reveal } from "./Reveal";

export type InputTextSize = "xs" | "sm" | "md" | "lg" | "small" | "large";

export interface InputTextProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "value" | "defaultValue"> {
  value?: string | null;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  inputId?: string;
  readonly?: boolean;
  invalid?: boolean;
  fluid?: boolean;
  size?: InputTextSize;
  maxlength?: number | string;
  autocomplete?: string;
  autofocus?: boolean;
  inputmode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  /** 有内容时平滑显露清除按钮（默认 false） */
  clearable?: boolean;
  /** 清除按钮的无障碍名称 */
  clearLabel?: string;
  onClear?: () => void;
}

export const InputText = forwardRef<HTMLInputElement, InputTextProps>(function MwInputText(
  props,
  ref,
) {
  const {
    value,
    defaultValue,
    onValueChange,
    inputId,
    id,
    name,
    type = "text",
    placeholder,
    disabled,
    readOnly,
    readonly,
    invalid,
    required,
    fluid = false,
    size,
    maxLength,
    maxlength,
    autoComplete,
    autocomplete,
    autoFocus,
    autofocus,
    inputMode,
    inputmode,
    clearable = false,
    clearLabel,
    onClear,
    className,
    style,
    "aria-describedby": ariaDescribedBy,
    onChange,
    onInvalid,
    onCompositionStart,
    onCompositionEnd,
    ...restAttrs
  } = props;

  const { messages: localeMessages, t } = useUiLocale();
  const fieldContext = useFormFieldContext();
  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<string>(defaultValue ?? "");
  const [composingValue, setComposingValue] = useState<string | null>(null);
  const isComposingRef = useRef(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const { node: inputNode, setRef: setInputRef } = useMergedElementRef<HTMLInputElement>(ref);
  const prevInvalidRef = useRef(false);

  const resolvedId = inputId ?? id ?? fieldContext.inputId;
  const resolvedDisabled = Boolean(disabled ?? fieldContext.disabled);
  const resolvedReadOnly = Boolean(readOnly ?? readonly);
  const resolvedInvalid = Boolean(invalid ?? fieldContext.invalid);
  const resolvedRequired = Boolean(required ?? fieldContext.required);
  const resolvedDescribedBy = mergeDescribedBy(ariaDescribedBy, fieldContext.describedBy);
  const resolvedMaxLength =
    maxLength ?? (maxlength !== undefined ? Number(maxlength) : undefined);

  const resolvedSize =
    size === "small" || size === "sm"
      ? "sm"
      : size === "large" || size === "lg"
        ? "lg"
        : size === "xs" || size === "md"
          ? size
          : undefined;

  const rootClass = [
    "mw-input-text",
    "mw-control",
    "mw-input",
    resolvedSize ? `mw-input-text--${resolvedSize} mw-size-${resolvedSize}` : undefined,
    fluid ? "mw-input-text--fluid" : undefined,
    clearable ? "mw-input-text--clearable" : undefined,
    !clearable ? className : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  const wrapClass = [
    "mw-input-text__wrap",
    fluid ? "mw-input-text__wrap--fluid" : undefined,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const displayedValue =
    composingValue !== null
      ? composingValue
      : isControlled
        ? (value ?? "")
        : uncontrolledValue;

  const resolvedClearLabel =
    clearLabel ?? t("common.action.clear", undefined, localeMessages.common.action.clear);
  const showClear =
    clearable && !resolvedDisabled && !resolvedReadOnly && displayedValue.length > 0;

  const shakeTarget = () => {
    const el = wrapRef.current ?? inputNode;
    if (el) triggerInputShake(el);
  };

  useEffect(() => {
    if (resolvedInvalid && !prevInvalidRef.current) {
      shakeTarget();
    }
    prevInvalidRef.current = resolvedInvalid;
  }, [resolvedInvalid]);

  function handleCompositionStart(event: CompositionEvent<HTMLInputElement>) {
    isComposingRef.current = true;
    setComposingValue(event.currentTarget.value ?? "");
    onCompositionStart?.(event);
  }

  function handleCompositionEnd(event: CompositionEvent<HTMLInputElement>) {
    onCompositionEnd?.(event);
    if (!isComposingRef.current) return;
    isComposingRef.current = false;
    const nextVal = event.currentTarget.value ?? "";
    setComposingValue(null);
    if (!isControlled) {
      setUncontrolledValue(nextVal);
    }
    onValueChange?.(nextVal);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange?.(event);
    const nextVal = event.currentTarget.value ?? "";
    const nativeComposing = Boolean((event.nativeEvent as InputEvent | undefined)?.isComposing);
    if (isComposingRef.current || nativeComposing) {
      setComposingValue(nextVal);
      return;
    }
    if (!isControlled) {
      setUncontrolledValue(nextVal);
    }
    onValueChange?.(nextVal);
  }

  function handleInvalid(event: FormEvent<HTMLInputElement>) {
    onInvalid?.(event);
    shakeTarget();
  }

  function handleClear() {
    if (resolvedDisabled || resolvedReadOnly) return;
    if (!isControlled) {
      setUncontrolledValue("");
    }
    onValueChange?.("");
    onClear?.();
    inputNode?.focus();
  }

  const inputEl = (
    <input
      {...restAttrs}
      ref={setInputRef}
      id={resolvedId}
      name={name}
      type={type}
      className={rootClass}
      style={clearable ? undefined : style}
      value={displayedValue}
      placeholder={placeholder}
      disabled={resolvedDisabled}
      readOnly={resolvedReadOnly}
      required={resolvedRequired}
      maxLength={resolvedMaxLength}
      autoComplete={autoComplete ?? autocomplete}
      autoFocus={autoFocus ?? autofocus}
      inputMode={inputMode ?? inputmode}
      aria-describedby={resolvedDescribedBy}
      aria-invalid={resolvedInvalid || undefined}
      data-invalid={resolvedInvalid ? "" : undefined}
      data-disabled={resolvedDisabled ? "" : undefined}
      data-readonly={resolvedReadOnly ? "" : undefined}
      data-size={resolvedSize}
      onInvalid={handleInvalid}
      onCompositionStart={handleCompositionStart}
      onCompositionEnd={handleCompositionEnd}
      onChange={handleChange}
    />
  );

  if (!clearable) {
    return inputEl;
  }

  return (
    <span ref={wrapRef} className={wrapClass} style={style}>
      {inputEl}
      <span className="mw-input-text__clear-slot">
        <Reveal open={showClear}>
          <button
            type="button"
            className="mw-input-text__clear"
            aria-label={resolvedClearLabel}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
          >
            <X size={13} aria-hidden="true" />
          </button>
        </Reveal>
      </span>
    </span>
  );
});

InputText.displayName = "MwInputText";

export default InputText;
