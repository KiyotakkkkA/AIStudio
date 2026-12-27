import { useEffect, useState } from "react";
import { observer } from "mobx-react-lite";
import {
  mdiBriefcaseOutline,
  mdiDeleteOutline,
  mdiForumOutline,
  mdiNoteAlertOutline,
  mdiNoteTextOutline,
} from "@mdi/js";
import type { NoteSummaryDto } from "@zvs/shared";
import Chip from "../../../ui/atoms/Chip";
import Icon from "../../../ui/atoms/Icon";
import SegmentedControl from "../../../ui/atoms/SegmentedControl";
import Button from "../../../ui/atoms/buttons/Button";
import IconButton from "../../../ui/atoms/buttons/IconButton";
import Alert from "../../../ui/molecules/Alert";
import EmptyPane from "../../../ui/molecules/EmptyPane";
import ListRowSkeleton from "../../../ui/molecules/ListRowSkeleton";
import { LoadingStatus } from "../../../ui/molecules/LoadingSkeleton";
import { useStore } from "../../../stores/useStore";
import SettingsSubPage from "../../preferences/SettingsSubPage";
import NoteContent, { NoteRemoveDialog } from "./NoteContent";
import type { NoteGroup } from "./NotesLibraryStore";
import {
  NOTE_DELETE,
  NOTE_INVALID,
  NOTE_VIEW_LABEL,
  NOTES_DIALOGS_EMPTY,
  NOTES_DIALOGS_EMPTY_HINT,
  NOTES_DIALOGS_TAB,
  NOTES_LOADING,
  NOTES_PROJECTS_EMPTY,
  NOTES_PROJECTS_EMPTY_HINT,
  NOTES_PROJECTS_TAB,
  NOTES_RETRY,
  NOTES_ROW,
  NOTES_TABS_LABEL,
  noteDate,
  notesLabel,
} from "./notesCopy";

type Scope = "project" | "dialog";

const EMPTY = {
  project: {
    icon: mdiBriefcaseOutline,
    title: NOTES_PROJECTS_EMPTY,
    description: NOTES_PROJECTS_EMPTY_HINT,
  },
  dialog: {
    icon: mdiForumOutline,
    title: NOTES_DIALOGS_EMPTY,
    description: NOTES_DIALOGS_EMPTY_HINT,
  },
} as const;

function total(groups: readonly NoteGroup[]): string {
  return groups.reduce((sum, group) => sum + group.notes.length, 0).toLocaleString("ru-RU");
}

function NoteRow({
  note,
  disabled,
  onOpen,
  onRemove,
}: {
  readonly note: NoteSummaryDto;
  readonly disabled: boolean;
  readonly onOpen: () => void;
  readonly onRemove: () => void;
}) {
  const invalid = note.error !== null;
  return (
    <li className="group flex items-center gap-1 pr-2 transition-colors hover:bg-main-850">
      <button
        type="button"
        title={note.path}
        onClick={onOpen}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 pl-4 text-left"
      >
        <Icon
          path={invalid ? mdiNoteAlertOutline : mdiNoteTextOutline}
          size={16}
          className={`flex-none ${invalid ? "text-err" : "text-main-400"}`}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[13px] text-main-100">{note.title ?? note.name}</span>
          <span className="truncate text-[11.5px] text-main-500">
            {invalid ? `${NOTE_INVALID} · ${note.name}` : (noteDate(note.updatedAt) ?? note.name)}
          </span>
        </span>
      </button>
      <span className="flex flex-none opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <IconButton
          path={mdiDeleteOutline}
          label={NOTE_DELETE}
          disabled={disabled}
          onClick={onRemove}
        />
      </span>
    </li>
  );
}

const Groups = observer(function Groups({ scope }: { readonly scope: Scope }) {
  const { notesLibrary: library } = useStore();
  const groups = scope === "project" ? library.projects : library.dialogs;
  if (groups.length === 0) return <EmptyPane {...EMPTY[scope]} />;
  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => (
        <section
          key={group.key}
          aria-label={group.title}
          className="overflow-hidden rounded-card border border-line"
        >
          <header className="flex items-center gap-2.5 border-b border-line bg-main-850 px-4 py-2.5">
            <Icon path={EMPTY[scope].icon} size={15} className="flex-none text-main-400" />
            <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-main-100">
              {group.title}
            </span>
            <Chip>{notesLabel(group.notes.length)}</Chip>
          </header>
          <ul className="m-0 list-none divide-y divide-line p-0">
            {group.notes.map((note) => (
              <NoteRow
                key={note.path}
                note={note}
                disabled={library.reader.busy}
                onOpen={() => void library.open(group, note.path)}
                onRemove={() => library.requestRemove(group, note.path)}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
});

export default observer(function NotesLibrary({ onBack }: { readonly onBack: () => void }) {
  const { notesLibrary: library } = useStore();
  const { reader } = library;
  const [scope, setScope] = useState<Scope>("dialog");
  useEffect(() => {
    void library.load();
    return library.leave;
  }, [library]);
  if (reader.viewOpen)
    return (
      <SettingsSubPage
        title={NOTE_VIEW_LABEL}
        hint={library.opened?.title ?? NOTES_ROW.label}
        backDisabled={reader.busy}
        onBack={reader.close}
      >
        <div className="flex h-[68vh] min-h-80 flex-col overflow-hidden rounded-card border border-line bg-main-900">
          <NoteContent notes={reader} />
        </div>
        <NoteRemoveDialog notes={reader} />
      </SettingsSubPage>
    );
  return (
    <SettingsSubPage title={NOTES_ROW.label} hint={NOTES_ROW.hint} onBack={onBack}>
      {library.error === null ? null : (
        <Alert
          action={
            <Button size="sm" disabled={library.loading} onClick={() => void library.load()}>
              {NOTES_RETRY}
            </Button>
          }
        >
          {library.error}
        </Alert>
      )}
      {reader.actionError === null ? null : <Alert>{reader.actionError}</Alert>}
      {library.loaded ? (
        <>
          <SegmentedControl
            label={NOTES_TABS_LABEL}
            value={scope}
            onChange={setScope}
            options={[
              {
                value: "dialog",
                icon: mdiForumOutline,
                label: `${NOTES_DIALOGS_TAB} · ${total(library.dialogs)}`,
              },
              {
                value: "project",
                icon: mdiBriefcaseOutline,
                label: `${NOTES_PROJECTS_TAB} · ${total(library.projects)}`,
              },
            ]}
          />
          <Groups scope={scope} />
        </>
      ) : library.error === null ? (
        <LoadingStatus label={NOTES_LOADING} className="flex flex-col gap-2.5">
          <ListRowSkeleton />
          <ListRowSkeleton />
          <ListRowSkeleton />
        </LoadingStatus>
      ) : null}
      <NoteRemoveDialog notes={reader} />
    </SettingsSubPage>
  );
});
