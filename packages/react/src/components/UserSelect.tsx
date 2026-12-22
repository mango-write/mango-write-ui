import { forwardRef, useCallback } from "react";
import { X } from "lucide-react";
import { useUiLocale } from "../locale";
import SearchableMultiSelect from "./SearchableMultiSelect";
import UserChip from "./UserChip";
import type { UserSelectOption, UserSelectProps } from "./user-select";

export type { UserSelectOption, UserSelectProps };

function isUserOption(option: unknown): option is UserSelectOption {
  return (
    typeof option === "object" &&
    option !== null &&
    typeof (option as UserSelectOption).name === "string"
  );
}

function filterUserOption(option: UserSelectOption, query: string): boolean {
  if (!isUserOption(option)) {
    return String(option ?? "").toLowerCase().includes(query);
  }
  return (
    option.name.toLowerCase().includes(query) ||
    (option.email ?? "").toLowerCase().includes(query)
  );
}

export const UserSelect = forwardRef<HTMLDivElement, UserSelectProps>(
  function MwUserSelect(
    {
      value,
      modelValue,
      defaultValue,
      onValueChange,
      onChange,
      users,
      placeholder,
      disabled = false,
      readonly,
      readOnly,
      invalid,
      required,
      inputId,
      name,
      ariaLabel,
      ariaLabelledby,
      ariaDescribedby,
      fluid = true,
      size,
      emptyMessage,
      ...rest
    },
    ref,
  ) {
    const { t } = useUiLocale();

    const placeholderText = placeholder ?? t("common.userSelect.placeholder");
    const emptyMessageText = emptyMessage ?? t("common.userSelect.empty");
    const isBlocked = Boolean(disabled || readonly || readOnly);

    const renderChip = useCallback(
      ({
        option,
        label,
        remove,
      }: {
        option: UserSelectOption | unknown;
        label: string;
        remove: () => void;
      }) => {
        const displayLabel = isUserOption(option)
          ? option.name
          : label || String(option ?? "");
        return (
          <span className="mw-user-select__chip">
            {isUserOption(option) ? (
              <UserChip user={option} variant="tag" showCard={false} />
            ) : (
              <span className="mw-select__chip-label">{displayLabel}</span>
            )}
            {!isBlocked && (
              <button
                type="button"
                className="mw-user-select__remove"
                aria-label={t("common.select.remove", { label: displayLabel })}
                onMouseDown={(event) => {
                  event.stopPropagation();
                  event.preventDefault();
                }}
                onClick={(event) => {
                  event.stopPropagation();
                  remove();
                }}
              >
                <X aria-hidden="true" />
              </button>
            )}
          </span>
        );
      },
      [isBlocked, t],
    );

    const renderOption = useCallback(
      ({ option }: { option: UserSelectOption }) => (
        <span className="mw-user-select__option">
          <UserChip
            user={option}
            variant="avatar"
            showCard={false}
            className="mw-user-select__avatar"
          />
          <span className="mw-user-select__name">{option.name}</span>
          {option.email ? (
            <span className="mw-user-select__email">{option.email}</span>
          ) : null}
        </span>
      ),
      [],
    );

    return (
      <SearchableMultiSelect<string, UserSelectOption>
        {...rest}
        ref={ref}
        value={value}
        modelValue={modelValue}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        onChange={onChange}
        options={users}
        optionLabel="name"
        optionValue="id"
        optionFilter={filterUserOption}
        placeholder={placeholderText}
        disabled={disabled}
        readonly={readonly}
        readOnly={readOnly}
        invalid={invalid}
        required={required}
        fluid={fluid}
        inputId={inputId}
        name={name}
        ariaLabel={ariaLabel}
        ariaLabelledby={ariaLabelledby}
        ariaDescribedby={ariaDescribedby}
        size={size}
        emptyMessage={emptyMessageText}
        renderChip={renderChip}
        renderOption={renderOption}
      />
    );
  },
);

UserSelect.displayName = "MwUserSelect";

export default UserSelect;
