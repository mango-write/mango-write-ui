import type { CSSProperties } from "vue";

export type SelectSize = "xs" | "sm" | "md" | "lg" | "small" | "large";

export type SelectDisplay = "chip" | "comma";

export type SelectFilterMode = "panel" | "inline";

export type SelectOptionAccessor<T = any, R = any> = string | ((option: T) => R);

export interface SelectChangeEvent<T = any> {
  value: T;
  originalEvent?: Event;
}

export interface SelectFilterEvent {
  value: string;
  originalEvent?: Event;
}

export interface SelectProps<T = any> {
  modelValue?: T | T[] | null;
  options?: readonly any[];
  optionLabel?: SelectOptionAccessor<any, string>;
  optionValue?: SelectOptionAccessor<any, any>;
  optionDisabled?: SelectOptionAccessor<any, boolean>;
  optionGroupLabel?: SelectOptionAccessor<any, string>;
  optionGroupChildren?: SelectOptionAccessor<any, readonly any[]>;
  multiple?: boolean;
  closeOnSelect?: boolean;
  display?: SelectDisplay;
  maxTagCount?: number | "responsive";
  maxSelectedLabels?: number;
  selectedItemsLabel?: string;
  placeholder?: string;
  filter?: boolean;
  filterMode?: SelectFilterMode;
  filterPlaceholder?: string;
  optionFilter?: (option: any, query: string) => boolean;
  remote?: boolean;
  debounceMs?: number;
  allowCreate?: boolean;
  fallbackOption?: any | readonly any[];
  showClear?: boolean;
  allowEmpty?: boolean;
  showCheck?: boolean;
  showCheckbox?: boolean;
  showSelectAll?: boolean;
  hideList?: boolean;
  editable?: boolean;
  loading?: boolean;
  loadingMessage?: string;
  disabled?: boolean;
  readonly?: boolean;
  invalid?: boolean;
  required?: boolean;
  fluid?: boolean;
  size?: SelectSize;
  inputId?: string;
  id?: string;
  ariaLabel?: string;
  ariaLabelledby?: string;
  ariaDescribedby?: string;
  emptyMessage?: string;
  emptyFilterMessage?: string;
  scrollHeight?: string;
  popupMatchSelectWidth?: boolean | number;
  panelClass?: string | Record<string, boolean> | Array<string | Record<string, boolean> | undefined>;
  overlayStyle?: string | CSSProperties | Record<string, any>;
  appendTo?: string | HTMLElement;
  open?: boolean;
}
