import { mdiDockLeft, mdiDockRight } from "@mdi/js";
import { useId, type ReactNode } from "react";
import IconButton from "../atoms/buttons/IconButton";

export const DETAIL_PANEL_WIDTH = "clamp(17.5rem, 25.5vw, 23.625rem)";

type Props = {
  side: "left" | "right";
  title: string;
  hideLabel: string;
  showLabel: string;
  icon: string;
  width: string;
  className?: string;
  surfaceClassName?: string;
  open: boolean;
  toggle: () => void;
  children: ReactNode;
};

export default function SidePanel({
  side,
  title,
  hideLabel,
  showLabel,
  icon,
  width,
  className = "",
  surfaceClassName,
  open,
  toggle,
  children,
}: Props) {
  const id = useId();
  const left = side === "left";
  const surface = surfaceClassName ?? (left ? "bg-window-section" : "bg-window-sidebar");
  return (
    <div
      className={`pointer-events-none relative mb-4 min-h-0 shrink-0 overflow-hidden anim-on:transition-[width] anim-on:duration-150 anim-full:duration-[220ms] ease-out ${className}`}
      style={{ width: open ? `calc(${width} + 1.5rem)` : "3rem" }}
    >
      <aside
        id={id}
        style={{ width }}
        aria-label={title}
        inert={!open}
        aria-hidden={!open}
        className={`pointer-events-auto absolute inset-y-0 flex flex-col overflow-hidden rounded-card anim-on:transition-[opacity,translate] anim-on:duration-150 anim-full:duration-[220ms] ease-out ${surface} ${left ? "right-2" : "left-2"} ${open ? "opacity-100" : left ? "-translate-x-12 opacity-0" : "translate-x-12 opacity-0"}`}
      >
        <div
          className={`flex shrink-0 items-center gap-2 px-3 pt-3 pb-1 ${left ? "flex-row-reverse" : ""}`}
        >
          <IconButton
            path={left ? mdiDockLeft : mdiDockRight}
            label={hideLabel}
            tooltip={left ? "bottom-left" : "bottom-right"}
            iconSize={17}
            aria-expanded={open}
            aria-controls={id}
            onClick={toggle}
          />
          <h2 className="min-w-0 flex-1 truncate px-1 text-ui font-semibold text-main-200">
            {title}
          </h2>
        </div>
        {children}
      </aside>
      {!open && (
        <div
          className={`pointer-events-auto absolute top-0 flex bg-main-900 p-1.5 shadow-[0_2px_10px_rgb(0_0_0/0.14)] anim-on:animate-[palette-fade_150ms_ease-out_150ms_both] ${left ? "left-0 rounded-r-card" : "right-0 rounded-l-card"}`}
        >
          <IconButton
            label={showLabel}
            tooltip={left ? "right-center" : "left-center"}
            path={icon}
            tone="primary"
            iconSize={16}
            aria-expanded={false}
            aria-controls={id}
            onClick={toggle}
          />
        </div>
      )}
    </div>
  );
}
