import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { mdiClose } from "@mdi/js";
import IconButton from "../atoms/buttons/IconButton";
import { useFx, useTransition } from "../motion/fx";

export default function PreviewLightbox({
  open,
  close,
  closeLabel,
  label,
  children,
}: {
  open: boolean;
  close: () => void;
  closeLabel: string;
  label: string;
  children: ReactNode;
}) {
  const { motion: level } = useFx();
  const transition = useTransition("reveal");
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={transition}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          className="zvs-blur-backdrop fixed inset-0 z-50 flex items-center justify-center bg-main-950/85 p-10"
          onClick={close}
        >
          <motion.div
            initial={{ opacity: 0, scale: level === "full" ? 0.85 : 1 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: level === "full" ? 0.85 : 1 }}
            transition={transition}
            className="relative flex max-h-full max-w-full flex-col items-center gap-2"
            onClick={(event) => event.stopPropagation()}
          >
            {children}
            <span className="absolute -top-2.5 -right-2.5">
              <IconButton
                size="sm"
                tooltip="top-right"
                path={mdiClose}
                label={closeLabel}
                onClick={close}
              />
            </span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
