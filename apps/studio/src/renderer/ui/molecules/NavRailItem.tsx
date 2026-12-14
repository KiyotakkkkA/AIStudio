import { mdiOpenInNew } from "@mdi/js";
import Icon from "../atoms/Icon";
import IconButton from "../atoms/buttons/IconButton";
import ActivePill from "../motion/ActivePill";
import type { NavItemModel, NavStatus } from "../organisms/NavRailTypes";

const STATUS_COLOR: Record<NavStatus, string> = {
  accent: "bg-accent-dark",
  ok: "bg-ok",
  warn: "bg-warn",
  err: "bg-err",
};

export interface NavRailItemProps {
  readonly item: NavItemModel;
  readonly active: boolean;
  readonly collapsed: boolean;
  readonly onSelect: (item: NavItemModel) => void;
}

export default function NavRailItem({ item, active, collapsed, onSelect }: NavRailItemProps) {
  if (collapsed) {
    return (
      <div className="relative size-8 flex-none self-center">
        {active ? (
          <ActivePill layoutId="nav-rail-active" className="rounded-control bg-accent-soft" />
        ) : null}
        <IconButton
          path={item.icon}
          label={item.label}
          tooltip="right-center"
          size="md"
          iconSize={17}
          aria-current={active ? "page" : undefined}
          onClick={() => onSelect(item)}
          toneClassName={
            active ? "text-main-50" : "text-main-400 hover:bg-main-900/70 hover:text-main-200"
          }
          className="zvs-nav relative"
          data-nav={item.id}
        />
        {item.status ? (
          <span
            className={`pointer-events-none absolute top-1.5 right-1 size-2 rounded-full ring-2 ring-main-950 ${STATUS_COLOR[item.status]}`}
          />
        ) : null}
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      data-nav={item.id}
      onClick={() => onSelect(item)}
      className={[
        "zvs-nav group relative flex h-[clamp(1.875rem,3.7vh,2.25rem)] w-full flex-none items-center gap-2.5 rounded-control text-[13px]",
        "px-2.5",
        active
          ? "font-semibold text-main-50"
          : "text-main-300 hover:bg-main-900/70 hover:text-main-50",
      ].join(" ")}
    >
      {active ? (
        <ActivePill layoutId="nav-rail-active" className="rounded-control bg-accent-soft" />
      ) : null}
      <span className="relative flex flex-none items-center justify-center">
        <Icon
          path={item.icon}
          size={17}
          className={active ? "text-main-50" : "text-main-400 group-hover:text-main-200"}
        />
      </span>
      <span className="relative flex-1 truncate text-left">{item.label}</span>
      {item.badge === undefined ? null : (
        <span
          className={`relative inline-flex h-4.5 min-w-4.5 flex-none items-center justify-center rounded-full px-1.5 text-[10.5px] font-semibold tabular-nums ${
            active ? "bg-main-900/20 text-main-50" : "bg-main-700 text-main-300"
          }`}
        >
          {item.badge}
        </span>
      )}
      {item.status ? (
        <span className={`relative size-2 flex-none rounded-full ${STATUS_COLOR[item.status]}`} />
      ) : null}
      {item.external ? (
        <Icon path={mdiOpenInNew} size={12} className="relative flex-none opacity-55" />
      ) : null}
    </button>
  );
}
