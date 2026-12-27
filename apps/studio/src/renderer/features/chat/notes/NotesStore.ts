import { makeAutoObservable, runInAction } from "mobx";
import type { IpcClient } from "@zvs/ipc";
import {
  isNoteName,
  type Contract,
  type ConversationId,
  isProjectNotePath,
  type NoteDto,
  type NoteId,
  type NoteOwnerInput,
  type NoteSummaryDto,
  type ProjectId,
} from "@zvs/shared";
import {
  NOTE_REMOVED,
  NOTE_RENAME_INVALID,
  NOTES_LOAD_ERROR,
  isConflict,
  isMissing,
  noteActionErrorCopy,
  noteOpenErrorCopy,
  noteSaveErrorCopy,
} from "./notesCopy";

export interface NoteOwners {
  readonly conversationId: ConversationId | null;
  readonly projectId: ProjectId | null;
}

export function noteName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

export type NoteMode = "view" | "edit" | "rename";

const VIEW_WIDTH_MIN = 360;
const VIEW_WIDTH_DEFAULT = 560;

export default class NotesStore {
  owners: NoteOwners | null = null;
  notes: NoteSummaryDto[] = [];
  loading = false;
  loaded = false;
  error: string | null = null;
  openPath: string | null = null;
  note: NoteDto | null = null;
  noteLoading = false;
  noteError: string | null = null;
  removed = false;
  mode: NoteMode = "view";
  draft = "";
  renameDraft = "";
  busy = false;
  actionError: string | null = null;
  conflict = false;
  removing: string | null = null;
  viewWidth = VIEW_WIDTH_DEFAULT;
  private generation = 0;
  private noteGeneration = 0;

  constructor(
    private readonly ipc: IpcClient<Contract>,
    private readonly onChanged: () => void = () => undefined,
  ) {
    makeAutoObservable<NotesStore, "ipc" | "onChanged" | "generation" | "noteGeneration">(
      this,
      { ipc: false, onChanged: false, generation: false, noteGeneration: false },
      { autoBind: true },
    );
  }

  get viewOpen(): boolean {
    return this.openPath !== null || this.removed;
  }

  get dirty(): boolean {
    return this.mode === "edit" && this.note !== null && this.draft !== this.note.content;
  }

  get renameValid(): boolean {
    return isNoteName(this.renameDraft.trim());
  }

  get renameHint(): string | null {
    return this.renameDraft.trim().length > 0 && !this.renameValid ? NOTE_RENAME_INVALID : null;
  }

  async show(owners: NoteOwners) {
    if (this.shows(owners) && (this.loaded || this.loading)) return;
    this.reset();
    this.owners = owners;
    await this.refresh();
  }

  hide() {
    this.reset();
  }

  async refresh() {
    if (this.owners === null) return;
    const { conversationId, projectId } = this.owners;
    const generation = this.generation;
    this.loading = true;
    try {
      const inputs: NoteOwnerInput[] = [
        ...(conversationId === null ? [] : [{ conversationId }]),
        ...(projectId === null ? [] : [{ projectId }]),
      ];
      const lists = await Promise.all(inputs.map((input) => this.ipc.call("notes.list", input)));
      const notes = lists.flat();
      runInAction(() => {
        if (generation !== this.generation) return;
        this.notes = notes;
        this.loaded = true;
        this.error = null;
      });
    } catch {
      runInAction(() => {
        if (generation === this.generation) this.error = NOTES_LOAD_ERROR;
      });
    } finally {
      runInAction(() => {
        if (generation === this.generation) this.loading = false;
      });
    }
  }

  async open(path: string) {
    await this.load(path, { name: noteName(path) });
  }

  async openById(owners: NoteOwners, path: string, id: NoteId) {
    if (!this.shows(owners)) {
      this.reset();
      this.owners = owners;
      void this.refresh();
    }
    await this.load(path, { id });
  }

  close() {
    this.noteGeneration++;
    this.openPath = null;
    this.note = null;
    this.noteLoading = false;
    this.noteError = null;
    this.removed = false;
    this.leaveEditing();
  }

  edit() {
    if (this.note === null || this.busy) return;
    this.mode = "edit";
    this.draft = this.note.content;
    this.actionError = null;
    this.conflict = false;
  }

  setDraft(text: string) {
    this.draft = text;
  }

  startRename() {
    if (this.note === null || this.busy) return;
    this.mode = "rename";
    this.renameDraft = this.note.name;
    this.actionError = null;
  }

  setRenameDraft(text: string) {
    this.renameDraft = text;
  }

  cancel() {
    this.leaveEditing();
  }

  async save(): Promise<boolean> {
    const note = this.note;
    const owner = note === null ? null : this.owner(note.path);
    if (owner === null || note === null || this.busy || this.mode !== "edit") return false;
    this.busy = true;
    this.actionError = null;
    try {
      const saved = await this.ipc.call("notes.save", {
        ...owner,
        name: note.name,
        content: this.draft,
        expectedHash: note.hash,
      });
      runInAction(() => {
        this.note = saved;
        this.openPath = saved.path;
        this.leaveEditing();
      });
      this.changed();
      return true;
    } catch (error) {
      runInAction(() => this.fail(error, noteSaveErrorCopy(error)));
      return false;
    } finally {
      runInAction(() => {
        this.busy = false;
      });
    }
  }

  async reload() {
    const path = this.openPath;
    if (path === null) return;
    this.leaveEditing();
    await this.open(path);
  }

  async rename(): Promise<boolean> {
    const note = this.note;
    const owner = note === null ? null : this.owner(note.path);
    const to = this.renameDraft.trim();
    if (owner === null || note === null || this.busy || !isNoteName(to)) return false;
    if (to === note.name) {
      this.leaveEditing();
      return true;
    }
    this.busy = true;
    this.actionError = null;
    try {
      const renamed = await this.ipc.call("notes.rename", {
        ...owner,
        name: note.name,
        to,
      });
      runInAction(() => {
        this.note = renamed;
        this.openPath = renamed.path;
        this.leaveEditing();
      });
      this.changed();
      return true;
    } catch (error) {
      runInAction(() => this.fail(error, noteActionErrorCopy(error)));
      return false;
    } finally {
      runInAction(() => {
        this.busy = false;
      });
    }
  }

  requestRemove(path: string) {
    this.removing = path;
    this.actionError = null;
  }

  cancelRemove() {
    this.removing = null;
  }

  async confirmRemove(): Promise<boolean> {
    const path = this.removing;
    const owner = path === null ? null : this.owner(path);
    if (owner === null || path === null || this.busy) return false;
    this.busy = true;
    try {
      await this.ipc.call("notes.remove", { ...owner, name: noteName(path) });
      runInAction(() => {
        this.removing = null;
        if (this.openPath === path) this.close();
        this.notes = this.notes.filter((note) => note.path !== path);
      });
      this.changed();
      return true;
    } catch (error) {
      runInAction(() => {
        this.removing = null;
        this.fail(error, noteActionErrorCopy(error));
      });
      return false;
    } finally {
      runInAction(() => {
        this.busy = false;
      });
    }
  }

  setViewWidth(width: number) {
    this.viewWidth = Math.max(VIEW_WIDTH_MIN, Math.round(width));
  }

  dispose() {
    this.reset();
  }

  private shows(owners: NoteOwners): boolean {
    return (
      this.owners !== null &&
      this.owners.conversationId === owners.conversationId &&
      this.owners.projectId === owners.projectId
    );
  }

  private owner(path: string): NoteOwnerInput | null {
    if (this.owners === null) return null;
    const { conversationId, projectId } = this.owners;
    if (isProjectNotePath(path)) return projectId === null ? null : { projectId };
    return conversationId === null ? null : { conversationId };
  }

  private async load(path: string, target: { readonly name: string } | { readonly id: NoteId }) {
    const generation = ++this.noteGeneration;
    const owner = this.owner(path);
    this.leaveEditing();
    this.note = null;
    this.noteError = null;
    if (owner === null) {
      this.openPath = null;
      this.noteLoading = false;
      this.removed = true;
      return;
    }
    this.openPath = "name" in target ? path : null;
    this.removed = false;
    this.noteLoading = true;
    try {
      const note = await this.ipc.call("notes.read", { ...owner, ...target });
      runInAction(() => {
        if (generation !== this.noteGeneration) return;
        this.note = note;
        this.openPath = note.path;
      });
    } catch (error) {
      runInAction(() => {
        if (generation !== this.noteGeneration) return;
        this.note = null;
        if (isMissing(error)) {
          this.removed = true;
          this.openPath = null;
        } else {
          this.noteError = noteOpenErrorCopy(error);
        }
      });
    } finally {
      runInAction(() => {
        if (generation === this.noteGeneration) this.noteLoading = false;
      });
    }
  }

  private fail(error: unknown, message: string) {
    if (isMissing(error)) {
      this.leaveEditing();
      this.note = null;
      this.openPath = null;
      this.removed = true;
      this.actionError = NOTE_REMOVED;
      this.changed();
      return;
    }
    this.conflict = isConflict(error) && this.mode === "edit";
    this.actionError = message;
  }

  private changed() {
    void this.refresh();
    this.onChanged();
  }

  private leaveEditing() {
    this.mode = "view";
    this.draft = "";
    this.renameDraft = "";
    this.actionError = null;
    this.conflict = false;
  }

  private reset() {
    this.generation++;
    this.close();
    this.owners = null;
    this.notes = [];
    this.loading = false;
    this.loaded = false;
    this.error = null;
    this.removing = null;
  }
}
