import type { ReactNode } from "react";
import { Modal } from "@kiyotakkkka/zvs-uikit-lib";

export default function PreviewLightbox({
  open,
  close,
  closeLabel,
  label,
  detail,
  actions,
  fill = false,
  children,
}: {
  open: boolean;
  close: () => void;
  closeLabel: string;
  label: string;
  detail?: string;
  actions?: ReactNode;
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <Modal
      open={open}
      onClose={close}
      label={label}
      overlayClassName="zvs-blur-backdrop bg-main-950/85 px-6 py-10"
      className={
        fill
          ? "h-full max-h-full max-w-full border-line-strong shadow-pop"
          : `w-fit max-h-full max-w-full border-line-strong shadow-pop ${actions ? "min-w-[min(48rem,100%)]" : "min-w-[min(20rem,100%)]"}`
      }
    >
      <Modal.Header
        className={`shrink-0 gap-1 py-2 pr-2 pl-4 ${actions ? "border-line bg-main-850" : "border-0"}`}
        closeButtonAriaLabel={closeLabel}
      >
        <div className="flex items-center gap-3">
          <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
            <span className="truncate text-ui font-medium text-main-100">{label}</span>
            {detail === undefined ? null : (
              <span className="shrink-0 text-caption text-main-400">{detail}</span>
            )}
          </div>
          {actions}
        </div>
      </Modal.Header>
      {children}
    </Modal>
  );
}
