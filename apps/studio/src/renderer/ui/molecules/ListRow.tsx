import type { ReactNode } from "react";

export interface ListRowProps {
  readonly leading?: ReactNode;
  readonly trailing?: ReactNode;
  readonly disabled?: boolean;
  readonly selected?: boolean;
  readonly dashed?: boolean;
  readonly onClick?: () => void;
  readonly children: ReactNode;
}

export default function ListRow({
  leading,
  trailing,
  disabled = false,
  selected = false,
  dashed = false,
  onClick,
  children,
}: ListRowProps) {
  const tone = dashed
    ? "border border-dashed border-line-strong bg-transparent text-main-400 hover:border-accent-line hover:bg-accent-soft hover:text-accent-medium"
    : selected
      ? "bg-accent-soft text-main-50"
      : "bg-transparent hover:bg-main-800";

  return (
    <button
      type="button"
      disabled={disabled}
      aria-current={selected ? "true" : undefined}
      onClick={onClick}
      className={`flex w-full gap-2.5 rounded-xl px-3 py-2 text-left ${tone} disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {leading}
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 self-stretch">
        {children}
      </div>
      {trailing}
    </button>
  );
}
