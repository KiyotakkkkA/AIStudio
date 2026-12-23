import { mdiCheck, mdiClose } from "@mdi/js";
import { motion, useIsPresent } from "motion/react";
import { useEffect, useRef, useState } from "react";
import Icon from "../atoms/Icon";
import IconButton from "../atoms/buttons/IconButton";
import { useFx, useTransition } from "../motion/fx";
import type { ToastNotice } from "./toast";

export default function ToastItem({
  item,
  dismiss,
}: {
  item: ToastNotice & { id: number };
  dismiss: (id: number) => void;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const remaining = useRef(6000);
  const present = useIsPresent();
  const { motion: level } = useFx();
  const transition = useTransition("reveal");
  useEffect(() => {
    if (hover || focus || !present) return;
    const start = performance.now();
    const timer = window.setTimeout(() => dismiss(item.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - start));
    };
  }, [hover, focus, item.id, dismiss, present]);
  const hidden = { opacity: 0, y: level === "full" ? 10 : 0 };
  return (
    <motion.div
      layout={level === "full" ? "position" : false}
      initial={hidden}
      animate={{ opacity: 1, y: 0 }}
      exit={hidden}
      transition={transition}
      inert={!present}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          dismiss(item.id);
        }
      }}
      className="pointer-events-auto flex w-full items-center gap-3 rounded-card border border-line-strong bg-main-900 py-3 pr-2 pl-4 shadow-pop"
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ok-soft text-ok">
        <Icon path={mdiCheck} size={16} />
      </span>
      <div className="min-w-0 flex-1" role="status">
        <div className="text-ui font-medium wrap-anywhere text-main-50">{item.message}</div>
        {item.detail && <div className="truncate text-caption text-main-400">{item.detail}</div>}
      </div>
      {item.action && (
        <button
          type="button"
          className="zvs-press shrink-0 rounded-control px-2 py-1.5 text-caption font-semibold text-accent-light hover:bg-accent-soft"
          onClick={() => {
            dismiss(item.id);
            item.action?.run();
          }}
        >
          {item.action.label}
        </button>
      )}
      <IconButton
        label="Скрыть уведомление"
        tooltip="top-right"
        path={mdiClose}
        onClick={() => dismiss(item.id)}
      />
    </motion.div>
  );
}
