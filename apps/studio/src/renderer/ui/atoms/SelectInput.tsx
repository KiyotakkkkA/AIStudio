import { Select, type PositionAnchor, type SelectOption } from "@kiyotakkkka/zvs-uikit-lib";

export const SEARCH_PLACEHOLDER = "Поиск";
export const EMPTY_MESSAGE = "Ничего не найдено";

export interface SelectInputProps {
  readonly value: string;
  readonly options: readonly SelectOption[];
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly placeholder?: string;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly menuPlacement?: PositionAnchor;
  readonly searchable?: boolean;
}

export default function SelectInput({
  value,
  options,
  onChange,
  label,
  placeholder,
  invalid = false,
  disabled = false,
  menuPlacement = "bottom-left",
  searchable = false,
}: SelectInputProps) {
  const trigger = [
    "zvs-select-trigger h-9 w-full gap-2 rounded-control bg-main-900 px-3 py-0 text-[13px] text-main-100",
    invalid
      ? "border-err"
      : "border-line hover:border-line-strong focus:border-accent-line aria-expanded:border-accent-line",
  ].join(" ");

  return (
    <Select
      value={value}
      options={[...options]}
      onChange={onChange}
      placeholder={placeholder ?? "Выберите значение"}
      searchable={searchable}
      classNames={{
        search: "rounded-md focus-within:inset-ring focus-within:inset-ring-accent-line",
      }}
      searchPlaceholder={SEARCH_PLACEHOLDER}
      emptyMessage={EMPTY_MESSAGE}
      disabled={disabled}
      className="w-full"
      menuPlacement={menuPlacement}
    >
      <Select.Trigger className={trigger} rounded="" />
      <Select.Menu
        label={label}
        rounded=""
        className="zvs-blur-surface rounded-[14px] border-line bg-main-900 p-1.5 shadow-pop"
      >
        <Select.Options rounded="rounded-lg" className="text-[13px] leading-5" />
      </Select.Menu>
    </Select>
  );
}
