import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import PanelControls from "./PanelControls";

export default observer(function SidePanelFrame({
  title,
  titleHint,
  actions,
  children,
}: {
  readonly title: string;
  readonly titleHint?: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <aside aria-label={title} className="flex min-h-0 min-w-0 flex-1 flex-col bg-window-sidebar">
      <div
        data-panel-header
        className="flex h-10 shrink-0 items-center gap-0.5 border-b border-line pr-1.5 pl-3 select-none"
      >
        <h2
          title={titleHint}
          className="min-w-0 flex-1 truncate text-[13px] font-medium text-main-100"
        >
          {title}
        </h2>
        {actions}
        <PanelControls />
      </div>
      {children}
    </aside>
  );
});
