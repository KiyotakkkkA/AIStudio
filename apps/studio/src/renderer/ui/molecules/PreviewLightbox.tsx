import type { ReactNode } from "react";
import { Modal } from "@kiyotakkkka/zvs-uikit-lib";
import { mdiClose } from "@mdi/js";
import IconButton from "../atoms/buttons/IconButton";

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
  return (
    <Modal
      open={open}
      onClose={close}
      label={label}
      overlayClassName="zvs-blur-backdrop bg-main-950/85 p-10"
      className="relative w-fit max-w-full max-h-full items-center gap-2 overflow-visible border-0 bg-transparent shadow-none"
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
    </Modal>
  );
}
