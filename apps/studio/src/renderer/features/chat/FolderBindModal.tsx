import { observer } from "mobx-react-lite";
import ConfirmModal from "../../ui/molecules/ConfirmModal";
import type ChatStore from "./ChatStore";
import {
  ALLOW_ALWAYS,
  ALLOW_CONVERSATION,
  BIND_TITLE,
  CANCEL,
  SUBFOLDERS_NOTE,
} from "./workingFolderCopy";

export default observer(function FolderBindModal({ store }: { readonly store: ChatStore }) {
  return (
    <ConfirmModal
      open={store.folderPrompt !== null}
      title={BIND_TITLE}
      tone="primary"
      cancelLabel={CANCEL}
      disabled={store.folderBusy}
      content={
        <div className="space-y-2">
          <p className="font-mono text-[12.5px] break-all text-main-100">
            {store.folderPrompt?.path}
          </p>
          <p>{SUBFOLDERS_NOTE}</p>
        </div>
      }
      actions={[
        {
          label: ALLOW_CONVERSATION,
          tone: "secondary",
          onSelect: () => void store.confirmFolder("conversation"),
        },
        { label: ALLOW_ALWAYS, onSelect: () => void store.confirmFolder("always") },
      ]}
      onCancel={store.cancelFolderPrompt}
    />
  );
});
