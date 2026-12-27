import { observer } from "mobx-react-lite";
import { mdiAlertOutline } from "@mdi/js";
import Icon from "../../ui/atoms/Icon";
import Button from "../../ui/atoms/buttons/Button";
import { useStore } from "../../stores/useStore";
import type ChatStore from "./ChatStore";
import FolderBindModal from "./FolderBindModal";
import {
  CHOOSE_FOLDER,
  FOLDER_UNREACHABLE,
  FOLDER_UNREACHABLE_HINT,
  PROJECT_FOLDER_UNREACHABLE_HINT,
  REMOVE_FOLDER,
} from "./workingFolderCopy";

export default observer(function ChatFolderBlock({ store }: { readonly store: ChatStore }) {
  const { projects } = useStore();
  const project = store.folderProject;
  const busy = !store.canChangeFolder || projects.reconnecting;
  const error = store.folderError ?? projects.folderError;
  return (
    <div className="mx-auto w-full max-w-4xl shrink-0 px-6 pt-3 pb-4">
      <div
        role="status"
        className="mx-auto flex w-[92%] flex-wrap items-center gap-3 rounded-2xl border border-line bg-main-850 px-4 py-4 text-ui text-main-300"
      >
        <Icon path={mdiAlertOutline} size={18} className="flex-none text-warn" />
        <span className="flex min-w-48 flex-1 flex-col gap-0.5">
          <span className="font-medium text-main-100">{FOLDER_UNREACHABLE}</span>
          <span
            className="truncate font-mono text-[12px] text-main-400"
            title={store.effectiveFolder ?? undefined}
          >
            {store.effectiveFolder}
          </span>
          <span className="text-[12px] text-main-500">
            {project === null ? FOLDER_UNREACHABLE_HINT : PROJECT_FOLDER_UNREACHABLE_HINT}
          </span>
        </span>
        <span className="flex flex-none gap-2">
          {store.workingFolder === null ? null : (
            <Button size="sm" disabled={busy} onClick={() => void store.unbindFolder()}>
              {REMOVE_FOLDER}
            </Button>
          )}
          <Button
            size="sm"
            tone="primary"
            disabled={busy}
            onClick={() =>
              void (project === null ? store.pickFolder() : projects.reconnect(project.id))
            }
          >
            {CHOOSE_FOLDER}
          </Button>
        </span>
        {error === null ? null : (
          <p role="alert" className="m-0 w-full text-[12px] text-err">
            {error}
          </p>
        )}
      </div>
      <FolderBindModal store={store} />
    </div>
  );
});
