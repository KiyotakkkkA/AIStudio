import { useEffect, type KeyboardEvent } from "react";
import { observer } from "mobx-react-lite";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiCollapseAllOutline,
  mdiFolderAlertOutline,
  mdiFolderOutline,
  mdiNotificationClearAll,
} from "@mdi/js";
import Button from "../../../ui/atoms/buttons/Button";
import { TreeGuides, TreeLabel, treeRow, treeViewport } from "../FileTreeRow";
import IconButton from "../../../ui/atoms/buttons/IconButton";
import EmptyState from "../../../ui/molecules/EmptyState";
import SidePanelFrame from "../SidePanelFrame";
import type ExplorerStore from "./ExplorerStore";
import { useStore } from "../../../stores/useStore";
import { openEntry, viewedPath } from "./openEntry";
import { RESTORE_FOLDER_ACCESS, folderName } from "../workingFolderCopy";
import type { ExplorerRow } from "./ExplorerStore";
import type { ConversationId } from "@zvs/shared";

interface ExplorerHost {
  readonly explorer: ExplorerStore;
  readonly explorerOwner: ConversationId | null;
  readonly workingFolder: string | null;
  readonly workingFolderAccess?: unknown;
  readonly canChangeFolder?: boolean;
  restoreFolderAccess?(): Promise<void>;
}
import {
  ACCESS_MISSING,
  ACCESS_MISSING_HINT,
  CLEAR_MARKS,
  COLLAPSE_ALL,
  EMPTY_FOLDER,
  EMPTY_FOLDER_HINT,
  FILES_PANEL,
  FOLDER_GONE,
  FOLDER_GONE_HINT,
  IGNORED_HINT,
  LIST_TRUNCATED,
  LOADING,
  MARK_CREATED,
  MARK_INSIDE,
  MARK_MODIFIED,
  TREE_LABEL,
} from "./explorerCopy";
import Alert from "../../../ui/molecules/Alert";
import Skeleton from "../../../ui/atoms/Skeleton";
import { InlineSkeleton, LoadingStatus } from "../../../ui/molecules/LoadingSkeleton";

const MARK_STYLES = {
  created: { className: "bg-ok", label: MARK_CREATED },
  modified: { className: "bg-accent-medium", label: MARK_MODIFIED },
  inside: { className: "bg-main-400", label: MARK_INSIDE },
} as const;

function rowId(path: string): string {
  return `explorer-row-${encodeURIComponent(path)}`;
}

const ExplorerRowView = observer(function ExplorerRowView({
  store,
  row,
}: {
  readonly store: ExplorerHost;
  readonly row: ExplorerRow;
}) {
  const explorer = store.explorer;
  const { viewer, chat } = useStore();
  const { entry, depth, expanded, loading } = row;
  const folder = entry.kind === "folder";
  const mark = explorer.markOf(entry);
  const focused = explorer.focused === entry.path;
  const open =
    explorer.openPath === entry.path || viewedPath(viewer, store.workingFolder) === entry.path;
  const markStyle = mark === null ? null : MARK_STYLES[mark];
  return (
    <div
      id={rowId(entry.path)}
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={folder ? expanded : undefined}
      aria-selected={open}
      title={entry.ignored ? `${entry.name} · ${IGNORED_HINT}` : entry.name}
      onClick={() => {
        if (!folder) chat.openPanel("files");
        void openEntry(explorer, viewer, store.workingFolder, entry);
      }}
      className={`${treeRow(open)} ${focused ? "group-focus-visible/tree:bg-main-750 group-focus-visible/tree:font-medium" : ""} ${entry.ignored ? "opacity-55" : ""}`}
      style={{ marginLeft: depth * 16, width: "auto" }}
    >
      <TreeGuides depth={depth} />
      <TreeLabel name={entry.name} folder={folder} />
      {loading ? <InlineSkeleton label={LOADING} className="w-10" /> : null}
      {markStyle === null ? null : (
        <span
          role="img"
          aria-label={markStyle.label}
          title={markStyle.label}
          className={`size-1.5 flex-none rounded-full ${markStyle.className}`}
        />
      )}
    </div>
  );
});

export default observer(function ChatExplorer({ store }: { readonly store: ExplorerHost }) {
  const explorer = store.explorer;
  const { viewer, chat } = useStore();
  const conversationId = store.explorerOwner;
  const folder = store.workingFolder;
  const access = store.workingFolderAccess;

  useEffect(() => {
    if (conversationId === null || folder === null) return;
    void explorer.show(conversationId);
    return () => explorer.hide();
  }, [explorer, conversationId, folder, access]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const handled = ["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Enter", " "];
    if (!handled.includes(event.key)) return;
    event.preventDefault();
    if (event.key === "ArrowDown") explorer.moveFocus(1);
    else if (event.key === "ArrowUp") explorer.moveFocus(-1);
    else if (event.key === "ArrowRight") void explorer.expandFocused();
    else if (event.key === "ArrowLeft") explorer.collapseFocused();
    else {
      const row = explorer.rows.find((candidate) => candidate.entry.path === explorer.focused);
      if (row !== undefined) {
        if (row.entry.kind !== "folder") chat.openPanel("files");
        void openEntry(explorer, viewer, folder, row.entry);
      }
    }
  };

  const rootFolder = explorer.folders.get("");
  const rows = explorer.rows;

  return (
    <SidePanelFrame
      title={folder === null ? FILES_PANEL : folderName(folder)}
      titleHint={folder ?? undefined}
      actions={
        <>
          <IconButton
            label={CLEAR_MARKS}
            tooltip="bottom-right"
            path={mdiNotificationClearAll}
            disabled={!explorer.hasMarks}
            onClick={explorer.clearMarks}
          />
          <IconButton
            label={COLLAPSE_ALL}
            tooltip="bottom-right"
            path={mdiCollapseAllOutline}
            disabled={explorer.expanded.size === 0}
            onClick={explorer.collapseAll}
          />
        </>
      }
    >
      {explorer.root === "missing" ? (
        <div className="flex flex-1 items-center justify-center px-4 pb-10">
          <EmptyState
            icon={mdiFolderAlertOutline}
            title={ACCESS_MISSING}
            description={ACCESS_MISSING_HINT}
            action={
              store.restoreFolderAccess === undefined ? undefined : (
                <Button
                  disabled={store.canChangeFolder === false}
                  onClick={() => void store.restoreFolderAccess?.()}
                >
                  {RESTORE_FOLDER_ACCESS}
                </Button>
              )
            }
          />
        </div>
      ) : explorer.root === "gone" ? (
        <div className="flex flex-1 items-center justify-center px-4 pb-10">
          <EmptyState
            icon={mdiFolderAlertOutline}
            title={FOLDER_GONE}
            description={FOLDER_GONE_HINT}
          />
        </div>
      ) : !explorer.rootLoaded ? (
        <LoadingStatus label={LOADING} className="flex flex-col gap-2.5 px-4 pt-1">
          {["w-[58%]", "w-[44%]", "w-[66%]", "w-[38%]", "w-[52%]"].map((width, index) => (
            <div key={width} className={`flex items-center gap-2 ${index % 2 === 1 ? "pl-4" : ""}`}>
              <Skeleton rounded="sm" className="size-3.5 flex-none" />
              <Skeleton rounded="sm" className={`h-2.5 ${width}`} />
            </div>
          ))}
        </LoadingStatus>
      ) : rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-4 pb-10">
          <EmptyState
            icon={mdiFolderOutline}
            title={EMPTY_FOLDER}
            description={EMPTY_FOLDER_HINT}
          />
        </div>
      ) : (
        <ScrollArea className={treeViewport}>
          <div
            role="tree"
            aria-label={TREE_LABEL}
            tabIndex={0}
            aria-activedescendant={explorer.focused === null ? undefined : rowId(explorer.focused)}
            onKeyDown={onKeyDown}
            onFocus={() => {
              if (explorer.focused === null) explorer.moveFocus(1);
            }}
            className="group/tree flex flex-col rounded-control focus-visible:outline-none"
          >
            {rows.map((row) => (
              <ExplorerRowView key={row.entry.path} store={store} row={row} />
            ))}
          </div>
          {rootFolder?.truncated === true ? (
            <p className="px-2 pt-2 text-[11.5px] text-main-500">{LIST_TRUNCATED}</p>
          ) : null}
        </ScrollArea>
      )}
      {explorer.error === null ? null : <Alert className="mx-4 mb-3">{explorer.error}</Alert>}
    </SidePanelFrame>
  );
});
