import Icon from "../atoms/Icon";
import { STATUS_TONE_TEXT, type StatusTone } from "../atoms/statusTone";

export interface FilterRailButtonProps {
  readonly active: boolean;
  readonly icon: string;
  readonly label: string;
  readonly wrapLabel?: boolean;
  readonly count: number;
  readonly tone?: StatusTone;
  readonly onClick: () => void;
}

export default function FilterRailButton({
  active,
  icon,
  label,
  wrapLabel = false,
  count,
  tone,
  onClick,
}: FilterRailButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex shrink-0 items-center gap-2.5 rounded-control px-2.5 text-[13px] ${wrapLabel ? "min-h-8 py-1" : "h-8"} ${
        active
          ? "bg-accent-dark font-semibold text-on-accent"
          : "text-main-300 hover:bg-main-700 hover:text-main-100"
      }`}
    >
      <Icon path={icon} size={16} className={`flex-none ${tone ? STATUS_TONE_TEXT[tone] : ""}`} />
      <span className={`min-w-0 flex-1 text-left ${wrapLabel ? "wrap-anywhere" : "truncate"}`}>
        {label}
      </span>
      <span
        className={`flex-none rounded-full px-1.5 text-[11px] font-medium tabular-nums ${
          active ? "bg-on-accent/15 text-on-accent" : "text-main-500"
        }`}
      >
        {count.toLocaleString("ru-RU")}
      </span>
    </button>
  );
}
