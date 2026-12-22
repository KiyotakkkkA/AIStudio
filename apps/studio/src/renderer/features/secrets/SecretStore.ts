import { makeAutoObservable, runInAction } from "mobx";
import type { IpcClient } from "@zvs/ipc";
import type {
  Contract,
  CreateSecretInput,
  SecretDto,
  SecretId,
  SecretSummaryDto,
  UpdateSecretInput,
} from "@zvs/shared";
import { consumersFrom, errorCopy, fieldErrorsFrom, type SecretConsumerRef } from "./errorCopy";
import { SecretFormVm } from "./SecretFormVm";

export interface SecretConflict {
  readonly id: SecretId;
  readonly name: string;
  readonly consumers: readonly SecretConsumerRef[];
}

export type PendingIntent =
  | { readonly kind: "create" }
  | { readonly kind: "duplicate" }
  | { readonly kind: "select"; readonly id: SecretId };

export class SecretStore {
  summaries: SecretSummaryDto[] = [];
  selectedId: SecretId | null = null;
  selected: SecretDto | null = null;
  form: SecretFormVm | null = null;
  pending: PendingIntent | null = null;
  query = "";
  loading = false;
  private createOnLoad = false;
  tab: "secrets" | "access" = "secrets";

  setTab(tab: "secrets" | "access") {
    this.tab = tab;
  }
  loaded = false;
  saving = false;
  removing = false;
  error: string | null = null;
  conflict: SecretConflict | null = null;

  constructor(private readonly ipc: IpcClient<Contract>) {
    makeAutoObservable<SecretStore, "ipc">(this, { ipc: false }, { autoBind: true });
  }

  get visible(): SecretSummaryDto[] {
    const query = this.query.trim().toLowerCase();
    if (query.length === 0) return this.summaries;
    return this.summaries.filter(
      (secret) =>
        secret.name.toLowerCase().includes(query) ||
        secret.tags.some((tag) => tag.toLowerCase().includes(query)),
    );
  }

  get total(): number {
    return this.summaries.length;
  }

  get isEmpty(): boolean {
    return this.loaded && this.summaries.length === 0;
  }

  get ready(): boolean {
    return this.loaded && this.error === null;
  }

  async load(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.error = null;
    try {
      const summaries = await this.ipc.call("secrets.list@2", {});
      runInAction(() => {
        this.summaries = [...summaries];
        this.loaded = true;
        this.loading = false;
        if (this.createOnLoad) {
          this.createOnLoad = false;
          this.requestCreate();
        }
      });
    } catch (error: unknown) {
      runInAction(() => {
        this.error = errorCopy(error);
        this.createOnLoad = false;
        this.loaded = true;
        this.loading = false;
      });
    }
  }

  async select(id: SecretId): Promise<void> {
    this.selectedId = id;
    this.selected = null;
    this.form = null;
    try {
      const secret = await this.ipc.call("secrets.get@2", { id });
      runInAction(() => {
        if (this.selectedId !== id) return;
        this.selected = secret;
        this.form = new SecretFormVm(secret);
      });
    } catch (error: unknown) {
      runInAction(() => {
        this.error = errorCopy(error);
        if (this.selectedId === id) this.selectedId = null;
      });
    }
  }

  startCreate(): void {
    if (!this.ready) return;
    this.selectedId = null;
    this.selected = null;
    this.form = new SecretFormVm();
  }

  requestCreate(): void {
    this.tab = "secrets";
    if (!this.ready) {
      this.createOnLoad = true;
      void this.load();
      return;
    }
    if (this.form?.dirty === true) {
      this.pending = { kind: "create" };
      return;
    }
    this.startCreate();
  }

  startDuplicate(): void {
    const source = this.selected;
    if (!this.ready || source === null) return;
    this.selectedId = null;
    this.selected = null;
    this.form = new SecretFormVm(source, true);
  }

  requestDuplicate(): void {
    if (this.selected === null) return;
    if (this.form?.dirty === true) {
      this.pending = { kind: "duplicate" };
      return;
    }
    this.startDuplicate();
  }

  requestSelect(id: SecretId): void {
    this.tab = "secrets";
    if (id === this.selectedId) return;
    if (this.form?.dirty === true) {
      this.pending = { kind: "select", id };
      return;
    }
    void this.select(id);
  }

  confirmPending(): void {
    const intent = this.pending;
    this.pending = null;
    if (intent === null) return;
    if (intent.kind === "create") this.startCreate();
    else if (intent.kind === "duplicate") this.startDuplicate();
    else void this.select(intent.id);
  }

  cancelPending(): void {
    this.pending = null;
  }

  resetForm(): void {
    if (this.selected === null) {
      this.form = null;
      return;
    }
    this.form = new SecretFormVm(this.selected);
  }

  setQuery(query: string): void {
    this.query = query;
  }

  dismissError(): void {
    this.error = null;
  }

  dismissConflict(): void {
    this.conflict = null;
  }

  async submit(): Promise<boolean> {
    const form = this.form;
    if (form === null || this.saving) return false;
    form.setBanner(null);
    if (!form.validate()) return false;
    return form.isNew
      ? await this.create(form.toCreateInput())
      : await this.update(form.toUpdateInput());
  }

  async create(input: CreateSecretInput): Promise<boolean> {
    return await this.persist(async () => await this.ipc.call("secrets.create@2", input));
  }

  async update(input: UpdateSecretInput): Promise<boolean> {
    return await this.persist(async () => await this.ipc.call("secrets.update@2", input));
  }

  async removeSelected(): Promise<boolean> {
    if (this.selectedId === null) return false;
    return await this.remove(this.selectedId);
  }

  async remove(id: SecretId): Promise<boolean> {
    if (this.removing) return false;
    this.removing = true;
    this.error = null;
    try {
      await this.ipc.call("secrets.remove", { id });
      runInAction(() => {
        this.summaries = this.summaries.filter((secret) => secret.id !== id);
        this.removing = false;
        this.conflict = null;
        if (this.selectedId === id) {
          this.selectedId = null;
          this.selected = null;
          this.form = null;
        }
      });
      return true;
    } catch (error: unknown) {
      const consumers = consumersFrom(error);
      runInAction(() => {
        this.removing = false;
        if (consumers.length > 0) {
          this.conflict = {
            id,
            name: this.summaries.find((secret) => secret.id === id)?.name ?? "",
            consumers,
          };
          return;
        }
        this.error = errorCopy(error);
      });
      return false;
    }
  }

  private async persist(call: () => Promise<SecretDto>): Promise<boolean> {
    this.saving = true;
    this.error = null;
    try {
      const secret = await call();
      runInAction(() => {
        this.saving = false;
        this.applySaved(secret);
      });
      return true;
    } catch (error: unknown) {
      const fieldErrors = fieldErrorsFrom(error);
      const hasFieldErrors = Object.keys(fieldErrors).length > 0;
      runInAction(() => {
        this.saving = false;
        if (this.form === null) {
          this.error = errorCopy(error);
          return;
        }
        this.form.setErrors(fieldErrors);
        this.form.setBanner(hasFieldErrors ? null : errorCopy(error));
      });
      return false;
    }
  }

  private applySaved(secret: SecretDto): void {
    const summary: SecretSummaryDto = {
      id: secret.id,
      name: secret.name,
      hint: secret.hint,
      tags: [...secret.tags],
      usageCount: secret.usageCount,
      rotationStatus: secret.rotationStatus,
      rotatesAt: secret.rotatesAt,
      updatedAt: secret.updatedAt,
    };
    const index = this.summaries.findIndex((item) => item.id === secret.id);
    if (index === -1) this.summaries = [summary, ...this.summaries];
    else this.summaries = this.summaries.map((item, at) => (at === index ? summary : item));
    this.selectedId = secret.id;
    this.selected = secret;
    this.form = new SecretFormVm(secret);
  }
}
