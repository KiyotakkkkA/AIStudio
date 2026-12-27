import { makeAutoObservable, runInAction } from "mobx";
import type { IpcClient } from "@zvs/ipc";
import type { Contract, ConversationDto, ConversationId } from "@zvs/shared";
import { ARCHIVE_LOAD_ERROR, ARCHIVE_REMOVE_ERROR, ARCHIVE_RESTORE_ERROR } from "./archiveCopy";

export interface ArchiveListeners {
  readonly onRestored: (conversation: ConversationDto) => void;
  readonly onRemoved: (id: ConversationId) => void;
}

export default class ArchiveStore {
  items: ConversationDto[] = [];
  loading = false;
  loaded = false;
  error: string | null = null;
  readonly busy = new Set<ConversationId>();
  private revision = 0;

  constructor(
    private readonly ipc: IpcClient<Contract>,
    private readonly listeners: ArchiveListeners,
  ) {
    makeAutoObservable<ArchiveStore, "ipc" | "listeners" | "revision">(
      this,
      { ipc: false, listeners: false, revision: false },
      { autoBind: true },
    );
  }

  async load() {
    const revision = ++this.revision;
    this.loading = true;
    try {
      const conversations = await this.ipc.call("chat.conversations.list", undefined);
      runInAction(() => {
        if (revision !== this.revision) return;
        this.items = conversations
          .filter((item) => item.archived)
          .sort((left, right) => right.updatedAt - left.updatedAt);
        this.loaded = true;
        this.error = null;
      });
    } catch {
      runInAction(() => {
        if (revision === this.revision) this.error = ARCHIVE_LOAD_ERROR;
      });
    } finally {
      runInAction(() => {
        if (revision === this.revision) this.loading = false;
      });
    }
  }

  restore(id: ConversationId): Promise<boolean> {
    return this.change(id, ARCHIVE_RESTORE_ERROR, async () => {
      const restored = await this.ipc.call("chat.conversations.archive", { id, archived: false });
      this.listeners.onRestored(restored);
    });
  }

  remove(id: ConversationId): Promise<boolean> {
    return this.change(id, ARCHIVE_REMOVE_ERROR, async () => {
      await this.ipc.call("chat.conversations.remove", { id });
      this.listeners.onRemoved(id);
    });
  }

  private async change(
    id: ConversationId,
    failure: string,
    action: () => Promise<void>,
  ): Promise<boolean> {
    if (this.busy.has(id)) return false;
    this.busy.add(id);
    this.error = null;
    try {
      await action();
      runInAction(() => {
        ++this.revision;
        this.loading = false;
        this.items = this.items.filter((item) => item.id !== id);
      });
      return true;
    } catch {
      runInAction(() => {
        this.error = failure;
      });
      return false;
    } finally {
      runInAction(() => {
        this.busy.delete(id);
      });
    }
  }
}
