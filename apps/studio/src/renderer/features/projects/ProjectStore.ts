import { makeAutoObservable, runInAction } from "mobx";
import type { IpcClient } from "@zvs/ipc";
import {
  PROJECT_NAME_MAX,
  type Contract,
  type ProjectDto,
  type ProjectFileDto,
  type ProjectId,
  type VectorStoreId,
} from "@zvs/shared";
import { folderErrorCopy } from "../chat/workingFolderCopy";
import { LOAD_ERROR, projectErrorCopy } from "./projectCopy";

export interface ProjectDraft {
  name: string;
  description: string;
  instructions: string;
  folder: string | null;
  folderChanged: boolean;
  attachedStoreIds: VectorStoreId[];
}

export interface ProjectStoreOptions {
  readonly onRemoved?: (id: ProjectId) => void;
  readonly onFolderChanged?: () => void;
}

function draftOf(project: ProjectDto | null): ProjectDraft {
  return {
    name: project?.name ?? "",
    description: project?.description ?? "",
    instructions: project?.instructions ?? "",
    folder: project?.folder ?? null,
    folderChanged: false,
    attachedStoreIds: [...(project?.attachedStoreIds ?? [])],
  };
}

export default class ProjectStore {
  items: ProjectDto[] = [];
  loaded = false;
  error: string | null = null;
  collapsed = new Set<ProjectId>();
  target: ProjectId | "new" | null = null;
  draft: ProjectDraft = draftOf(null);
  saving = false;
  formError: string | null = null;
  files: ProjectFileDto[] = [];
  filesLoaded = false;
  attached = new Map<ProjectId, ProjectFileDto[]>();
  reconnecting = false;
  folderError: string | null = null;
  private revision = 0;
  private filesRevision = 0;

  constructor(
    private readonly ipc: IpcClient<Contract>,
    private readonly options: ProjectStoreOptions = {},
  ) {
    makeAutoObservable<ProjectStore, "ipc" | "options" | "revision" | "filesRevision">(
      this,
      { ipc: false, options: false, revision: false, filesRevision: false },
      { autoBind: true },
    );
  }

  find(id: ProjectId | null): ProjectDto | null {
    return this.items.find((project) => project.id === id) ?? null;
  }

  get editing(): ProjectDto | null {
    return this.target === "new" ? null : this.find(this.target);
  }

  get dirty(): boolean {
    return JSON.stringify(this.draft) !== JSON.stringify(draftOf(this.editing));
  }

  get canSave(): boolean {
    const name = this.draft.name.trim();
    return name.length > 0 && name.length <= PROJECT_NAME_MAX && this.dirty && !this.saving;
  }

  async load() {
    const revision = ++this.revision;
    try {
      const items = await this.ipc.call("projects.list", undefined);
      runInAction(() => {
        if (revision !== this.revision) return;
        this.items = items;
        this.loaded = true;
        this.error = null;
      });
    } catch {
      runInAction(() => {
        if (revision === this.revision) this.error = LOAD_ERROR;
      });
    }
  }

  toggle(id: ProjectId) {
    if (!this.collapsed.delete(id)) this.collapsed.add(id);
  }

  openNew() {
    this.show("new");
  }

  openSettings(id: ProjectId) {
    this.show(id);
    void this.loadFiles();
  }

  close() {
    ++this.filesRevision;
    this.target = null;
    this.formError = null;
    this.files = [];
    this.filesLoaded = false;
  }

  change(patch: Partial<ProjectDraft>) {
    Object.assign(this.draft, patch);
  }

  toggleStore(id: VectorStoreId) {
    const current = this.draft.attachedStoreIds;
    this.draft.attachedStoreIds = current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id];
  }

  async pickFolder() {
    await this.run(async () => {
      const picked = await this.ipc.call("chat.pickFolder", undefined);
      if (picked.path !== null) this.change({ folder: picked.path, folderChanged: true });
    });
  }

  async grantFolder() {
    const project = this.editing;
    if (project === null || project.folder === null) return;
    const folder = project.folder;
    await this.run(() => this.assignFolder(project.id, folder));
  }

  async reconnect(id: ProjectId) {
    if (this.reconnecting) return;
    this.reconnecting = true;
    this.folderError = null;
    try {
      const picked = await this.ipc.call("chat.pickFolder", undefined);
      if (picked.path !== null) await this.assignFolder(id, picked.path);
    } catch (error) {
      runInAction(() => {
        this.folderError = folderErrorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.reconnecting = false;
      });
    }
  }

  private async assignFolder(id: ProjectId, folder: string) {
    const project = await this.ipc.call("projects.update", { id, folder });
    runInAction(() => {
      ++this.revision;
      this.items = this.items.map((item) => (item.id === id ? project : item));
    });
    this.options.onFolderChanged?.();
  }

  async save(): Promise<ProjectDto | null> {
    const target = this.target;
    if (target === null || !this.canSave) return null;
    const { folder, folderChanged, ...fields } = this.draft;
    const input = {
      ...fields,
      name: fields.name.trim(),
      attachedStoreIds: [...fields.attachedStoreIds],
    };
    let saved: ProjectDto | null = null;
    await this.run(async () => {
      const project =
        target === "new"
          ? await this.ipc.call("projects.create", {
              ...input,
              ...(folder === null ? {} : { folder }),
            })
          : await this.ipc.call("projects.update", {
              id: target,
              ...input,
              ...(folderChanged ? { folder } : {}),
            });
      runInAction(() => {
        ++this.revision;
        this.items =
          target === "new"
            ? [project, ...this.items]
            : this.items.map((item) => (item.id === project.id ? project : item));
        if (this.target === target) this.close();
      });
      if (target !== "new" && folderChanged) this.options.onFolderChanged?.();
      saved = project;
    });
    return saved;
  }

  async remove(id: ProjectId): Promise<boolean> {
    try {
      await this.ipc.call("projects.remove", { id });
      runInAction(() => {
        ++this.revision;
        this.items = this.items.filter((project) => project.id !== id);
        this.collapsed.delete(id);
        this.error = null;
        if (this.target === id) this.close();
      });
      this.options.onRemoved?.(id);
      return true;
    } catch (error) {
      runInAction(() => {
        this.error = projectErrorCopy(error);
      });
      return false;
    }
  }

  async loadFiles() {
    await this.updateFiles((id) => this.ipc.call("projects.files.list", { id }));
  }

  filesOf(id: ProjectId): readonly ProjectFileDto[] {
    return this.attached.get(id) ?? [];
  }

  async loadAttached(id: ProjectId) {
    try {
      const files = await this.ipc.call("projects.files.list", { id });
      runInAction(() => {
        this.attached.set(id, files);
      });
    } catch {
      return;
    }
  }

  async addFiles() {
    await this.run(() =>
      this.updateFiles((id) => this.ipc.call("projects.files.add", { id }), true),
    );
  }

  async removeFile(name: string) {
    await this.run(() =>
      this.updateFiles(async (id) => {
        await this.ipc.call("projects.files.remove", { id, name });
        return this.ipc.call("projects.files.list", { id });
      }, true),
    );
  }

  private async updateFiles(
    work: (id: ProjectId) => Promise<ProjectFileDto[]>,
    rethrow = false,
  ): Promise<void> {
    const target = this.target;
    if (target === null || target === "new") return;
    const revision = ++this.filesRevision;
    try {
      const files = await work(target);
      runInAction(() => {
        if (revision !== this.filesRevision) return;
        this.attached.set(target, files);
        this.files = files;
        this.filesLoaded = true;
      });
    } catch (error) {
      if (rethrow) throw error;
      runInAction(() => {
        if (revision === this.filesRevision) this.formError = projectErrorCopy(error);
      });
    }
  }

  private show(target: ProjectId | "new") {
    this.close();
    this.target = target;
    this.draft = draftOf(this.editing);
  }

  private async run(work: () => Promise<void>) {
    if (this.saving) return;
    this.saving = true;
    this.formError = null;
    try {
      await work();
    } catch (error) {
      runInAction(() => {
        this.formError = projectErrorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.saving = false;
      });
    }
  }

  dispose() {
    ++this.revision;
    ++this.filesRevision;
  }
}
