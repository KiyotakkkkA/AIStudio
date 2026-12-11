import type { ReactNode } from "react";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import PageHeader from "../organisms/PageHeader";

export interface PageShellProps {
  readonly icon: string;
  readonly title: string;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly toolbar?: ReactNode;
  readonly bleed?: boolean;
  readonly children: ReactNode;
}

export default function PageShell({
  icon,
  title,
  subtitle,
  actions,
  toolbar,
  bleed = false,
  children,
}: PageShellProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader icon={icon} title={title} subtitle={subtitle} actions={actions} />
      {toolbar ? (
        <div className="flex h-12 flex-none items-center gap-2 border-b border-line bg-window-section px-6">
          {toolbar}
        </div>
      ) : null}
      {bleed ? (
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      ) : (
        <ScrollArea className="flex min-h-0 flex-1 flex-col gap-5 px-6 py-5">{children}</ScrollArea>
      )}
    </div>
  );
}
