import { makeAutoObservable, runInAction } from "mobx";
import type { IpcClient } from "@zvs/ipc";
import type {
  ConversationDto,
  ConversationId,
  Contract,
  MemoryChatDto,
  MemoryDto,
  MemoryId,
  MemoryProjectDto,
  ProjectDto,
  ProjectId,
} from "@zvs/shared";
import { LOAD_ERROR, memoryErrorCopy } from "./memoryCopy";

export interface DialogMemory {
  readonly conversation: MemoryChatDto;
  readonly memories: readonly MemoryDto[];
}

export interface ProjectMemory {
  readonly project: MemoryProjectDto;
  readonly memories: readonly MemoryDto[];
}

export type MemoryOwner =
  | { readonly scope: "account" }
  | { readonly scope: "project"; readonly projectId: ProjectId }
  | { readonly scope: "conversation"; readonly conversationId: ConversationId };

export const ACCOUNT_OWNER: MemoryOwner = { scope: "account" };

export default class MemoryStore {
  memories: MemoryDto[] = [];
  conversations: ConversationDto[] = [];
  projects: ProjectDto[] = [];
  loading = false;
  loaded = false;
  saving = false;
  error: string | null = null;
  private revision = 0;

  constructor(private readonly ipc: IpcClient<Contract>) {
    makeAutoObservable<MemoryStore, "ipc" | "revision">(
      this,
      { ipc: false, revision: false },
      { autoBind: true },
    );
  }

  get account(): MemoryDto[] {
    return this.memories.filter((memory) => memory.scope === "account");
  }

  get dialogs(): DialogMemory[] {
    const groups = new Map<ConversationId, DialogMemory>();
    for (const memory of this.memories) {
      if (memory.conversation === null) continue;
      const group = groups.get(memory.conversation.id);
      groups.set(memory.conversation.id, {
        conversation: memory.conversation,
        memories: [...(group?.memories ?? []), memory],
      });
    }
    return [...groups.values()];
  }

  get projectGroups(): ProjectMemory[] {
    const groups = new Map<ProjectId, ProjectMemory>();
    for (const memory of this.memories) {
      if (memory.project === null) continue;
      const group = groups.get(memory.project.id);
      groups.set(memory.project.id, {
        project: memory.project,
        memories: [...(group?.memories ?? []), memory],
      });
    }
    return [...groups.values()];
  }

  projectFacts(id: ProjectId): MemoryDto[] {
    return this.memories.filter((memory) => memory.project?.id === id);
  }

  conversationFacts(id: ConversationId): MemoryDto[] {
    return this.memories.filter((memory) => memory.conversation?.id === id);
  }

  dismissError() {
    this.error = null;
  }

  async load() {
    const revision = ++this.revision;
    this.loading = true;
    try {
      const [memories, conversations, projects] = await Promise.all([
        this.ipc.call("memory.list", undefined),
        this.ipc.call("chat.conversations.list", undefined),
        this.ipc.call("projects.list", undefined),
      ]);
      runInAction(() => {
        if (revision !== this.revision) return;
        this.memories = memories;
        this.conversations = conversations;
        this.projects = projects;
        this.loaded = true;
        if (this.error === LOAD_ERROR) this.error = null;
      });
    } catch {
      runInAction(() => {
        if (revision === this.revision) this.error = LOAD_ERROR;
      });
    } finally {
      runInAction(() => {
        if (revision === this.revision) this.loading = false;
      });
    }
  }

  async add(content: string, owner: MemoryOwner = ACCOUNT_OWNER): Promise<boolean> {
    return this.mutate(() => this.ipc.call("memory.create", { ...owner, content }));
  }

  async move(id: MemoryId, owner: MemoryOwner): Promise<boolean> {
    return this.mutate(() => this.ipc.call("memory.move", { id, ...owner }));
  }

  async edit(id: MemoryId, content: string): Promise<boolean> {
    return this.mutate(() => this.ipc.call("memory.update", { id, content }));
  }

  async remove(id: MemoryId): Promise<boolean> {
    return this.mutate(() => this.ipc.call("memory.remove", { id }));
  }

  async clear(owner: MemoryOwner = ACCOUNT_OWNER): Promise<boolean> {
    return this.mutate(() => this.ipc.call("memory.clear", owner));
  }

  private async mutate(work: () => Promise<unknown>): Promise<boolean> {
    if (this.saving) return false;
    this.saving = true;
    this.error = null;
    let done = false;
    try {
      await work();
      done = true;
    } catch (error) {
      runInAction(() => {
        this.error = memoryErrorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.saving = false;
      });
    }
    await this.load();
    return done;
  }

  dispose() {
    ++this.revision;
  }
}
