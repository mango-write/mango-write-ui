import type { CSSProperties, HTMLAttributes, MouseEvent, ReactNode } from "react";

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

export interface SelectValueSlotProps<T = any> {
  value: T | T[] | null;
  option: any;
  selectedOptions?: readonly any[];
  placeholder?: string;
  label: string;
  clear?: () => void;
}

export interface SelectChipSlotProps<TOption = any> {
  option: TOption;
  label: string;
  index: number;
  remove: () => void;
}

export interface SelectOptionSlotProps<TOption = any> {
  option: TOption;
  index: number;
  selected: boolean;
  disabled: boolean;
  label: string;
}

export interface SelectProps<T = any>
  extends Omit<HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange" | "prefix"> {
  value?: T | T[] | null;
  modelValue?: T | T[] | null;
  defaultValue?: T | T[] | null;
  onValueChange?: (value: any) => void;
  onChange?: (event: SelectChangeEvent<any>) => void;
  onFilter?: (event: SelectFilterEvent) => void;
  onSearch?: (query: string) => void;
  onBeforeShow?: () => void;
  onShow?: () => void;
  onHide?: () => void;
  onClear?: () => void;
  onRemoveTag?: (value: any) => void;
  onCreate?: (value: string) => void;
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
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
  readOnly?: boolean;
  invalid?: boolean;
  required?: boolean;
  fluid?: boolean;
  size?: SelectSize;
  inputId?: string;
  id?: string;
  name?: string;
  ariaLabel?: string;
  ariaLabelledby?: string;
  ariaDescribedby?: string;
  emptyMessage?: string;
  emptyFilterMessage?: string;
  scrollHeight?: string;
  popupMatchSelectWidth?: boolean | number;
  panelClass?: string;
  overlayStyle?: CSSProperties;
  appendTo?: "body" | "self" | HTMLElement | null;
  prefix?: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  empty?: ReactNode;
  loadingNode?: ReactNode;
  renderValue?: (props: SelectValueSlotProps<T>) => ReactNode;
  renderChip?: (props: SelectChipSlotProps) => ReactNode;
  renderMaxTag?: (props: { omittedOptions: readonly any[]; count: number }) => ReactNode;
  renderOption?: (props: SelectOptionSlotProps) => ReactNode;
  renderGroupLabel?: (props: { group: any; label: string }) => ReactNode;
}
