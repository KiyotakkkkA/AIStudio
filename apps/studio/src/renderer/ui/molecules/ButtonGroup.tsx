import type { ReactNode } from "react";

export default function ButtonGroup({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-none items-center gap-0.5 rounded-[10px] border border-line bg-main-850 p-0.5"
    >
      {children}
    </div>
  );
}
