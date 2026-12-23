import type { ReactNode } from "react";
import { Modal } from "@kiyotakkkka/zvs-uikit-lib";

export default function PreviewLightbox({
  open,
  close,
  closeLabel,
  label,
  actions,
  children,
}: {
  open: boolean;
  close: () => void;
  closeLabel: string;
  label: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Modal
      open={open}
      onClose={close}
      label={label}
      overlayClassName="zvs-blur-backdrop bg-main-950/85 px-6 py-10"
      className={
        actions
          ? "h-full max-h-full max-w-full overflow-visible shadow-pop"
          : "w-fit min-w-[min(20rem,100%)] max-h-full max-w-full overflow-visible shadow-pop"
      }
    >
      <Modal.Header
        className="shrink-0 gap-1 border-0 py-2 pr-2 pl-4"
        closeButtonClassName="zvs-preview-close"
        closeButtonAriaLabel={closeLabel}
      >
        <div className="flex items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-ui font-medium text-main-200">{label}</span>
          {actions}
        </div>
      </Modal.Header>
      {children}
    </Modal>
  );
}
