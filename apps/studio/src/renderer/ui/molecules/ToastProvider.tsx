import { useCallback, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "motion/react";
import { ToastContext, type ToastNotice } from "./toast";
import ToastItem from "./ToastItem";

export default function ToastProvider({ children }: { children: ReactNode }) {
  const next = useRef(0);
  const [items, setItems] = useState<(ToastNotice & { id: number })[]>([]);
  const notify = useCallback((notice: ToastNotice) => {
    const item = { ...notice, id: ++next.current };
    setItems((current) =>
      [...current.filter((t) => !notice.group || t.group !== notice.group), item].slice(-3),
    );
  }, []);
  const dismiss = useCallback(
    (id: number) => setItems((current) => current.filter((item) => item.id !== id)),
    [],
  );
  return (
    <ToastContext value={notify}>
      {children}
      {createPortal(
        <div
          role="region"
          aria-label="Уведомления"
          className="pointer-events-none fixed right-5 bottom-5 z-40 flex w-[min(23rem,calc(100vw-2.5rem))] flex-col items-end gap-2"
        >
          <AnimatePresence initial={false}>
            {items.map((item) => (
              <ToastItem key={item.id} item={item} dismiss={dismiss} />
            ))}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </ToastContext>
  );
}
