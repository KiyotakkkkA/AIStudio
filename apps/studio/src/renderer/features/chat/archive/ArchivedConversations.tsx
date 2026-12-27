import { useEffect, useState } from "react";
import { observer } from "mobx-react-lite";
import { mdiArchiveOutline, mdiChatOutline, mdiDeleteOutline, mdiRestore } from "@mdi/js";
import type { ConversationDto } from "@zvs/shared";
import Chip from "../../../ui/atoms/Chip";
import Icon from "../../../ui/atoms/Icon";
import Button from "../../../ui/atoms/buttons/Button";
import Alert from "../../../ui/molecules/Alert";
import ConfirmModal from "../../../ui/molecules/ConfirmModal";
import EmptyPane from "../../../ui/molecules/EmptyPane";
import ListRowSkeleton from "../../../ui/molecules/ListRowSkeleton";
import { LoadingStatus } from "../../../ui/molecules/LoadingSkeleton";
import { useToast } from "../../../ui/molecules/toast";
import { useStore } from "../../../stores/useStore";
import SettingsSubPage from "../../preferences/SettingsSubPage";
import { REMOVE_CONVERSATION_TITLE, removeConversationBody } from "../conversationListCopy";
import {
  ARCHIVE_EMPTY,
  ARCHIVE_EMPTY_HINT,
  ARCHIVE_LOADING,
  ARCHIVE_REMOVE,
  ARCHIVE_RESTORE,
  ARCHIVE_RESTORED,
  ARCHIVE_RETRY,
  ARCHIVE_ROW,
  archivedCount,
  archivedDetail,
} from "./archiveCopy";

export default observer(function ArchivedConversations({
  onBack,
}: {
  readonly onBack: () => void;
}) {
  const { archive, projects } = useStore();
  const notify = useToast();
  const [removing, setRemoving] = useState<ConversationDto | null>(null);
  useEffect(() => {
    void archive.load();
    void projects.load();
  }, [archive, projects]);
  return (
    <SettingsSubPage title={ARCHIVE_ROW.label} hint={ARCHIVE_ROW.hint} onBack={onBack}>
      {archive.error === null ? null : (
        <Alert
          action={
            <Button size="sm" disabled={archive.loading} onClick={() => void archive.load()}>
              {ARCHIVE_RETRY}
            </Button>
          }
        >
          {archive.error}
        </Alert>
      )}
      {!archive.loaded ? (
        archive.error === null ? (
          <LoadingStatus label={ARCHIVE_LOADING} className="flex flex-col gap-2.5">
            <ListRowSkeleton />
            <ListRowSkeleton />
            <ListRowSkeleton />
          </LoadingStatus>
        ) : null
      ) : archive.items.length === 0 ? (
        <EmptyPane
          icon={mdiArchiveOutline}
          title={ARCHIVE_EMPTY}
          description={ARCHIVE_EMPTY_HINT}
        />
      ) : (
        <div className="overflow-hidden rounded-card border border-line">
          <header className="flex items-center gap-2.5 border-b border-line bg-main-850 px-4 py-2.5">
            <Icon path={mdiArchiveOutline} size={15} className="flex-none text-main-400" />
            <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-main-100">
              {ARCHIVE_ROW.label}
            </span>
            <Chip>{archivedCount(archive.items.length)}</Chip>
          </header>
          <ul className="m-0 list-none divide-y divide-line p-0">
            {archive.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 pr-3 pl-4"
              >
                <Icon path={mdiChatOutline} size={16} className="flex-none text-main-400" />
                <span className="flex min-w-40 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[13px] text-main-100" title={item.title}>
                    {item.title}
                  </span>
                  <span className="truncate text-[11.5px] text-main-500">
                    {archivedDetail(
                      item.updatedAt,
                      projects.find(item.projectId ?? null)?.name ?? null,
                    )}
                  </span>
                </span>
                <span className="flex flex-none items-center gap-2">
                  <Button
                    size="sm"
                    tone="secondary"
                    disabled={archive.busy.has(item.id)}
                    onClick={() =>
                      void archive.restore(item.id).then((ok) => {
                        if (ok) notify({ message: ARCHIVE_RESTORED, detail: item.title });
                      })
                    }
                  >
                    <Icon path={mdiRestore} />
                    {ARCHIVE_RESTORE}
                  </Button>
                  <Button
                    size="sm"
                    tone="danger-soft"
                    disabled={archive.busy.has(item.id)}
                    onClick={() => setRemoving(item)}
                  >
                    <Icon path={mdiDeleteOutline} />
                    {ARCHIVE_REMOVE}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ConfirmModal
        open={removing !== null}
        title={REMOVE_CONVERSATION_TITLE}
        content={removing === null ? null : removeConversationBody(removing.title)}
        confirmLabel={ARCHIVE_REMOVE}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing === null) return;
          setRemoving(null);
          void archive.remove(removing.id);
        }}
      />
    </SettingsSubPage>
  );
});
