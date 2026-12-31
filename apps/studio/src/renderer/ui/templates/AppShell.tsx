import { useContext, type ReactNode } from "react";
import { HolidayContext } from "../holiday/HolidayScene";

export interface AppShellProps {
  readonly header: ReactNode;
  readonly rail: ReactNode;
  readonly children: ReactNode;
}

export default function AppShell({ header, rail, children }: AppShellProps) {
  return (
    <div
      data-holiday={useContext(HolidayContext) ?? undefined}
      className="flex size-full min-h-0 flex-col overflow-hidden bg-window-canvas"
    >
      {header}
      <div className="flex min-h-0 flex-1">
        {rail}
        <main className="studio-workspace mr-2 mb-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-frame bg-window-workspace shadow-frame">
          {children}
        </main>
      </div>
    </div>
  );
}
