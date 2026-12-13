import StatusDot from "../atoms/StatusDot";
import type { StatusTone } from "../atoms/statusTone";

export interface FilterRailButtonProps {
  readonly active: boolean;
  readonly label: string;
  readonly count: number;
  readonly tone?: StatusTone;
  readonly onClick: () => void;
}

export default function FilterRailButton({
  active,
  label,
  count,
  tone,
  onClick,
}: FilterRailButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-8 shrink-0 items-center gap-2.5 rounded-control px-2.5 text-[13px] ${
        active
          ? "bg-accent-dark font-semibold text-on-accent"
          : "text-main-300 hover:bg-main-700 hover:text-main-100"
      }`}
    >
      {tone === undefined ? null : <StatusDot tone={tone} />}
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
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
