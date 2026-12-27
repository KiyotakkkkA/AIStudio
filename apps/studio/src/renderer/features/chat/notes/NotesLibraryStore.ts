import { makeAutoObservable, runInAction } from "mobx";
import type { IpcClient } from "@zvs/ipc";
import type { Contract, NoteShelfDto, NoteSummaryDto } from "@zvs/shared";
import NotesStore, { type NoteOwners } from "./NotesStore";
import { NOTES_LOAD_ERROR } from "./notesCopy";

export interface NoteGroup {
  readonly key: string;
  readonly title: string;
  readonly owners: NoteOwners;
  readonly notes: readonly NoteSummaryDto[];
}

function grouped(
  items: readonly { readonly title: string; readonly owners: NoteOwners }[],
  shelves: readonly NoteShelfDto[],
): NoteGroup[] {
  const notes = new Map(
    shelves.map((shelf) => [shelf.projectId ?? shelf.conversationId, shelf.notes] as const),
  );
  return items.flatMap(({ title, owners }) => {
    const id = owners.projectId ?? owners.conversationId;
    const found = id === null ? undefined : notes.get(id);
    return id === null || found === undefined ? [] : [{ key: id, title, owners, notes: found }];
  });
}

export default class NotesLibraryStore {
  projects: NoteGroup[] = [];
  dialogs: NoteGroup[] = [];
  loading = false;
  loaded = false;
  error: string | null = null;
  readonly reader: NotesStore;
  private revision = 0;

  constructor(
    private readonly ipc: IpcClient<Contract>,
    onChanged: () => void = () => undefined,
  ) {
    this.reader = new NotesStore(ipc, () => {
      void this.load();
      onChanged();
    });
    makeAutoObservable<NotesLibraryStore, "ipc" | "revision">(
      this,
      { ipc: false, reader: false, revision: false },
      { autoBind: true },
    );
  }

  get opened(): NoteGroup | null {
    const owners = this.reader.owners;
    if (owners === null) return null;
    return (
      [...this.projects, ...this.dialogs].find(
        (group) =>
          group.owners.projectId === owners.projectId &&
          group.owners.conversationId === owners.conversationId,
      ) ?? null
    );
  }

  async load() {
    const revision = ++this.revision;
    this.loading = true;
    try {
      const [shelves, conversations, projects] = await Promise.all([
        this.ipc.call("notes.listAll", undefined),
        this.ipc.call("chat.conversations.list", undefined),
        this.ipc.call("projects.list", undefined),
      ]);
      runInAction(() => {
        if (revision !== this.revision) return;
        this.projects = grouped(
          projects.map(({ id, name }) => ({
            title: name,
            owners: { conversationId: null, projectId: id },
          })),
          shelves,
        );
        this.dialogs = grouped(
          conversations.map(({ id, title }) => ({
            title,
            owners: { conversationId: id, projectId: null },
          })),
          shelves,
        );
        this.loaded = true;
        this.error = null;
      });
    } catch {
      runInAction(() => {
        if (revision === this.revision) this.error = NOTES_LOAD_ERROR;
      });
    } finally {
      runInAction(() => {
        if (revision === this.revision) this.loading = false;
      });
    }
  }

  async open(group: NoteGroup, path: string) {
    void this.reader.show(group.owners);
    await this.reader.open(path);
  }

  requestRemove(group: NoteGroup, path: string) {
    void this.reader.show(group.owners);
    this.reader.requestRemove(path);
  }

  leave() {
    this.reader.hide();
  }

  dispose() {
    ++this.revision;
    this.reader.dispose();
  }
}
