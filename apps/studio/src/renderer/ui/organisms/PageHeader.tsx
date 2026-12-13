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
    <header className="flex flex-none flex-wrap items-center gap-x-5 gap-y-2 px-5 pt-4 pb-3">
      <div className="flex min-w-0 flex-[1_1_15rem] items-center gap-3">
        <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-accent-soft text-accent-medium">
          <Icon path={icon} size={18} />
        </span>
        <div className="flex min-w-0 flex-col">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="m-0 truncate text-[clamp(20px,1.6vw,25px)]/tight font-bold tracking-[-0.045em] text-main-50">
              {title}
            </h1>
            {meta}
          </div>
          {subtitle ? (
            <span
              className="truncate text-[12.5px]/5 text-main-400"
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
