import type { ReactNode } from "react";
import Icon from "../atoms/Icon";

export interface PageHeaderProps {
  readonly icon: string;
  readonly title: string;
  readonly subtitle?: ReactNode;
  readonly meta?: ReactNode;
  readonly actions?: ReactNode;
}

export default function PageHeader({ icon, title, subtitle, meta, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-none flex-wrap items-center gap-x-6 gap-y-2 px-6 pt-5 pb-4">
      <div className="flex min-w-0 flex-[1_1_15rem] items-center gap-3">
        <span className="flex size-6 flex-none items-center justify-center text-main-300">
          <Icon path={icon} size={22} />
        </span>
        <div className="flex min-w-0 flex-col">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="m-0 truncate text-page/tight font-semibold tracking-[-0.025em] text-main-50">
              {title}
            </h1>
            {meta}
          </div>
          {subtitle ? (
            <span
              className="truncate text-caption/5 text-main-400"
              title={typeof subtitle === "string" ? subtitle : undefined}
            >
              {subtitle}
            </span>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
