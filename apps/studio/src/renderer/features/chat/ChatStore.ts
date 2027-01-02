import { makeAutoObservable, reaction, runInAction } from "mobx";
import type { IpcClient } from "@zvs/ipc";
import {
  ChatCompactionStepDto,
  ChatRecapStepDto,
  COMPACTION_STEP_DOMAIN,
  RECAP_STEP_DOMAIN,
  ChatWakeStepDto,
  type ImageAttachmentDto,
  type FileAttachmentDto,
  WAKE_STEP_DOMAIN,
  QUEUE_STEP_DOMAIN,
  ChatToolCallDto,
  type BackgroundShellId,
  type ChatRoundDto,
  FolderApprovalDto,
  type FileDiffDto,
  type NoteId,
  type ProjectDto,
  type ProjectId,
  type ProcessPlanDto,
  MessageDto,
  VectorSearchHitDto,
  modelToolSupport,
  resolveToolMode,
  isAccountFamily,
  type ToolMode,
  type AccountDto,
  type AccountFamily,
  type AccountId,
  type AdapterDescriptorDto,
  type ApprovalRequestDto,
  type RunId,
  type AllowRuleScope,
  type ChatAttachDto,
  type ChatSourceDto,
  type ChatCommand,
  type ChatCommandDto,
  type ComputerAppDto,
  type ChatContextDto,
  type ChatContextInput,
  type Contract,
  type ConversationDetailDto,
  type ConversationDto,
  ConversationId,
  type DocumentSelectionDto,
  type FolderAccessAnswer,
  type FolderGrantScope,
  type IntegrationAccountDto,
  type IntegrationId,
  type IntegrationKind,
  type McpServerDto,
  type MessageId,
  type ProviderDto,
  type ProviderUsageDto,
  type QuestionAnswerDto,
  type QuestionRequestDto,
  type RetrievalMode,
  type RunHandleDto,
  type RunOutcomeDto,
  type ToolDto,
  type VectorStoreDto,
  type VendorTurnOptions,
} from "@zvs/shared";
import type { EventRouter, RoutedEvent } from "../../app/EventRouter";
import ConversationVm from "./ConversationVm";
import { IMAGES_FULL, IMAGES_UNSUPPORTED } from "./imageCopy";
import { readImageData } from "./imageData";
import { accountProviderLabel } from "../providers/accountPresentation";
import { suggestedBaseUrl } from "../providers/providerPresentation";
import { answerErrorCopy, folderErrorCopy } from "./workingFolderCopy";
import ArtifactActions from "./ArtifactActions";
import { withStoreCitations } from "./sources";
import ConversationExport from "./ConversationExport";
import ChatStatsStore from "./stats/ChatStatsStore";
import { dialogTotals, turnRows } from "./stats/chatStatsModel";
import { dialogArtifacts, type DialogArtifact } from "./artifacts";
import SiteIcons from "./SiteIcons";
import ExplorerStore from "./explorer/ExplorerStore";
import NotesStore from "./notes/NotesStore";
import TerminalStore from "../terminal/TerminalStore";
import BackgroundShellStore from "../backgroundShells/BackgroundShellStore";
import {
  menuEntries,
  parseAction,
  parseCommands,
  withoutSlashToken,
  type MenuEntry,
} from "./chatCommands";
import GoalStore from "./GoalStore";
import QueueStore from "./QueueStore";
import SubagentSteps, { subagentLabel, type SubagentLabel } from "./SubagentSteps";
import { GOAL_COMMAND } from "./goalCopy";
import { toolSections } from "./toolSets";
import { appendRound } from "./answerRounds";
import { type MailPreview } from "../mail/mailCopy";
import { approvalView } from "./approvalModel";
import { keepUnchanged } from "../../stores/keepUnchanged";

const ACCOUNT_OPTION_PREFIX = "account:";
const LAST_CONVERSATION_KEY = "chat.conversation.last";
const HISTORY_PAGE_SIZE = 50;
export const SELECTIONS_FULL = "К сообщению можно приложить не больше 8 фрагментов.";
export const GENERATION_FAILED = "Не удалось получить ответ. Повторите запрос.";

export type SidePanel = "git" | "context" | "files" | "browser" | "notes";
export const BROWSER_NAVIGATE_TOOL = "browser.navigate";
export const BROWSER_DOCK_MIN_WIDTH = 240;
const BROWSER_DOCK_DEFAULT_WIDTH = 820;

export interface AccountChoice {
  readonly value: string;
  readonly label: string;
  readonly accountId: AccountId;
  readonly adapter: AccountFamily;
  readonly detail: string | null;
}

export default class ChatStore {
  conversations: ConversationDto[] = [];
  active: ConversationDetailDto | null = null;
  providers: ProviderDto[] = [];
  stores: VectorStoreDto[] = [];
  tools: ToolDto[] = [];
  accounts: AccountDto[] = [];
  adapters: AdapterDescriptorDto[] = [];
  servers: McpServerDto[] = [];
  commands: ChatCommandDto[] = [];
  pluginAccounts: IntegrationAccountDto[] = [];
  commandIndex = 0;
  commandsDismissed = false;
  pickingPlugin: IntegrationKind | null = null;
  context: ChatContextDto | null = null;
  providerUsage: ProviderUsageDto | null = null;
  providerUsageError: string | null = null;
  usageLoading = false;
  changingOpenaiMode = false;
  connecting = false;
  connectingAccountId: AccountId | null = null;
  composer = new ConversationVm();
  query = "";
  searching = false;
  private searchRevision = 0;
  private searchMatches = new Set<ConversationId>();
  openPanels: SidePanel[] = ["context"];
  previewPanel: "files" | "notes" = "files";
  browserWidth = BROWSER_DOCK_DEFAULT_WIDTH;
  listOpen = true;
  pinsOpen = true;
  artifactTarget: { messageId: MessageId; artifactId: string; nonce: number } | null = null;
  loading = false;
  settling = false;
  loadingOlder = false;
  sending = false;
  compacting = false;
  autoCompacting = false;
  compactionEnded = false;
  undoingCompaction = false;
  importingAttachments = false;
  private retryImages: ImageAttachmentDto[] = [];
  private retrySelections: DocumentSelectionDto[] = [];
  private retryFiles: FileAttachmentDto[] = [];
  branching = false;
  stopping = false;
  error: string | null = null;
  run: RunHandleDto | null = null;
  runStartedAt: number | null = null;
  liveText = "";
  liveReasoning = "";
  liveRounds: ChatRoundDto[] = [];
  liveSources: ChatSourceDto[] = [];
  liveSelections: DocumentSelectionDto[] = [];
  liveToolCalls: ChatToolCallDto[] = [];
  searchedStoreIds: VectorStoreDto["id"][] = [];
  approvals: {
    id: string;
    runId: string;
    subject: string;
    busy: boolean;
    changes: FileDiffDto[];
    process?: ProcessPlanDto;
    mail?: MailPreview;
    apps?: ComputerAppDto[];
    detail?: string;
    subagent: SubagentLabel | null;
  }[] = [];
  folderRequests: (FolderApprovalDto & { subagent: SubagentLabel | null })[] = [];
  stoppingSubagents: string[] = [];
  questions: { request: QuestionRequestDto; busy: boolean }[] = [];
  answeringFolder = false;
  folderBusy = false;
  folderError: string | null = null;
  folderPrompt: { path: string } | null = null;
  pendingTurn = false;
  goalEmpty = false;
  readonly goals: GoalStore;
  readonly queue: QueueStore;
  readonly subagents = new SubagentSteps();
  readonly explorer: ExplorerStore;
  readonly notes: NotesStore;
  readonly terminal: TerminalStore;
  readonly backgroundShells: BackgroundShellStore;
  readonly artifacts: ArtifactActions;
  readonly exports: ConversationExport;
  readonly stats: ChatStatsStore;
  readonly siteIcons: SiteIcons;
  outcome: "ok" | "cancelled" | "failed" | null = null;
  revealed = 0;
  private buffer = "";
  private reasoningBuffer = "";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private unsubscribe: (() => void) | undefined;
  private backgroundRuns = new Map<ConversationId, { run: RunHandleDto; stop: () => void }>();
  private lastSeq = -1;
  private revision = 0;
  private mounted = false;
  private pendingOpen: ConversationId | null | "new" = null;
  draftProjectId: ProjectId | null = null;
  private projectSource: () => readonly ProjectDto[] = () => [];
  private remembered: ConversationId | null | undefined;
  private ready = false;
  readonly readingPositions = new Map<string, number>();
  private retryText = "";
  private retryForm = false;
  private contextRevision = 0;
  private usageRevision = 0;
  private stopContext: (() => void) | undefined;
  private attaching = false;
  private contiguous = false;
  private held: RoutedEvent[] = [];
  private stopWakes: (() => void) | undefined;
  private waking = false;
  private followPending = false;
  private refreshing: Promise<void> | null = null;

  private memoryTool: () => boolean = () => false;
  private commandSwitch: (command: ChatCommand) => boolean = () => true;

  constructor(
    private readonly ipc: IpcClient<Contract>,
    private readonly events: EventRouter,
  ) {
    this.explorer = new ExplorerStore(ipc, events);
    this.notes = new NotesStore(ipc);
    this.terminal = new TerminalStore(ipc, events);
    this.backgroundShells = new BackgroundShellStore(ipc, events);
    this.artifacts = new ArtifactActions(ipc);
    this.exports = new ConversationExport(ipc);
    this.stats = new ChatStatsStore(ipc);
    this.siteIcons = new SiteIcons(ipc);
    this.goals = new GoalStore(ipc, {
      conversation: () => this.active,
      refresh: (id) => this.refreshGoal(id),
      replace: (conversation) => {
        this.replaceConversation(conversation);
      },
    });
    this.queue = new QueueStore(ipc, {
      conversationId: () => this.active?.id ?? null,
      sent: (id) => {
        void this.followLive(id);
      },
    });
    makeAutoObservable<
      ChatStore,
      | "ipc"
      | "events"
      | "buffer"
      | "reasoningBuffer"
      | "timer"
      | "unsubscribe"
      | "lastSeq"
      | "revision"
      | "mounted"
      | "pendingOpen"
      | "remembered"
      | "ready"
      | "retryText"
      | "contextRevision"
      | "usageRevision"
      | "stopContext"
      | "attaching"
      | "contiguous"
      | "held"
      | "stopWakes"
      | "waking"
      | "followPending"
      | "refreshing"
      | "memoryTool"
      | "commandSwitch"
      | "projectSource"
    >(
      this,
      {
        ipc: false,
        projectSource: false,
        readingPositions: false,
        events: false,
        explorer: false,
        notes: false,
        terminal: false,
        backgroundShells: false,
        artifacts: false,
        exports: false,
        stats: false,
        siteIcons: false,
        goals: false,
        queue: false,
        subagents: false,
        buffer: false,
        reasoningBuffer: false,
        timer: false,
        unsubscribe: false,
        memoryTool: false,
        commandSwitch: false,
        lastSeq: false,
        revision: true,
        mounted: false,
        pendingOpen: false,
        remembered: false,
        ready: false,
        retryText: false,
        contextRevision: false,
        usageRevision: false,
        stopContext: false,
        attaching: false,
        contiguous: false,
        held: false,
        stopWakes: false,
        waking: false,
        followPending: false,
        refreshing: false,
      },
      { autoBind: true },
    );
  }

  get generating() {
    return this.sending || this.run !== null;
  }
  get otherChatRunning() {
    return this.backgroundRuns.size > 0;
  }

  isRunning(id: ConversationId) {
    return this.backgroundRuns.has(id) || (this.active?.id === id && this.generating);
  }

  private leaveRunningChat() {
    const id = this.active?.id;
    const run = this.run;
    if (!id || !run) return;
    this.flush();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    const stop = this.events.subscribe(run.streamId, (event) => {
      if (event.type !== "end") return;
      runInAction(() => this.forgetBackgroundRun(id));
    });
    this.backgroundRuns.set(id, { run, stop });
    this.run = null;
    this.runStartedAt = null;
    this.approvals = [];
    this.questions = [];
    this.folderRequests = [];
    this.stopping = false;
    this.compacting = false;
    this.autoCompacting = false;
    this.followPending = false;
    this.contiguous = false;
    this.searchedStoreIds = [];
  }

  private forgetBackgroundRun(id: ConversationId) {
    this.backgroundRuns.get(id)?.stop();
    this.backgroundRuns.delete(id);
  }

  get openaiMode(): "direct" | "codex" {
    return this.provider?.settings.openaiMode ?? "direct";
  }

  async setOpenaiMode(mode: "direct" | "codex") {
    const provider = this.provider;
    if (
      !provider ||
      this.accountFamily !== "openai" ||
      !this.canConfigure ||
      this.changingOpenaiMode
    )
      return;
    this.changingOpenaiMode = true;
    try {
      const updated = await this.ipc.call("providers.update", {
        id: provider.id,
        settings: { ...provider.settings, openaiMode: mode },
      });
      runInAction(() => {
        this.providers = this.providers.map((item) => (item.id === updated.id ? updated : item));
        this.providerUsage = null;
      });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.changingOpenaiMode = false;
      });
    }
  }

  async refreshProviderUsage() {
    const revision = ++this.usageRevision;
    const provider = this.provider;
    this.providerUsage = null;
    this.providerUsageError = null;
    if (!provider) {
      this.usageLoading = false;
      return;
    }
    const mode = provider.settings.openaiMode;
    this.usageLoading = true;
    try {
      const usage = await this.ipc.call("providers.usage", { id: provider.id });
      runInAction(() => {
        if (
          revision === this.usageRevision &&
          this.provider?.id === provider.id &&
          this.provider.settings.openaiMode === mode
        )
          this.providerUsage = usage;
      });
    } catch {
      runInAction(() => {
        if (
          revision === this.usageRevision &&
          this.provider?.id === provider.id &&
          this.accountFamily === "openai"
        )
          this.providerUsageError = "Не удалось получить данные о лимитах OpenAI.";
      });
    } finally {
      runInAction(() => {
        if (revision === this.usageRevision) this.usageLoading = false;
      });
    }
  }

  async openProviderUsage() {
    const accountId = this.provider?.accountId;
    if (!accountId || this.accountFamily !== "openai") return;
    try {
      await this.ipc.call("accounts.openUsage", { id: accountId });
    } catch {
      runInAction(() => {
        this.providerUsageError = "Не удалось открыть страницу расхода подписки.";
      });
    }
  }
  get canConfigure() {
    return !this.generating;
  }
  get accountFamily(): AccountFamily | null {
    const provider = this.provider;
    if (provider?.authMode !== "account" || !isAccountFamily(provider.adapter)) return null;
    return provider.adapter;
  }
  get vendorOptions(): VendorTurnOptions | undefined {
    if (this.accountFamily === "openai" || this.accountFamily === "copilot")
      return {
        effort:
          this.accountFamily === "copilot" && !this.model?.capabilities.includes("reasoning")
            ? "auto"
            : this.composer.effort,
        webSearch: false,
      };
    if (this.accountFamily !== "qwen-web") return undefined;
    return { effort: this.composer.effort, webSearch: this.composer.webSearch };
  }
  get provider() {
    return this.providers.find((provider) => provider.id === this.composer.providerId);
  }
  get modelId() {
    return this.composer.modelId;
  }
  get model() {
    return this.provider?.models.find(
      (model) => model.externalId === this.modelId || model.id === this.modelId,
    );
  }
  get attachedStoreIds() {
    return this.active?.attachedStoreIds ?? this.composer.attachedStoreIds;
  }
  get useRelations() {
    return this.active?.useRelations ?? this.composer.useRelations;
  }
  get workingFolder() {
    return this.active?.workingFolder ?? null;
  }
  get explorerOwner() {
    return this.active?.id ?? null;
  }
  get workingFolderAccess() {
    return this.active?.workingFolderAccess ?? null;
  }
  get folderProject(): ProjectDto | null {
    const project = this.project;
    return project !== null &&
      project.folder !== null &&
      (this.active === null || project.folder === this.workingFolder)
      ? project
      : null;
  }
  get effectiveFolder() {
    return this.active === null ? (this.project?.folder ?? null) : this.workingFolder;
  }
  get folderUnreachable() {
    const access =
      this.active === null ? this.project?.folderAccess : this.active.workingFolderAccess;
    return access === "unreachable";
  }
  get canChangeFolder() {
    return !this.generating && !this.folderBusy && !this.loading;
  }
  get folderRequest() {
    return this.folderRequests[0] ?? null;
  }
  get retrievalMode(): RetrievalMode {
    return this.active?.retrievalMode ?? this.composer.retrievalMode;
  }
  get toolMode(): ToolMode {
    const provider = this.provider;
    const model = this.model;
    if (!provider || !model) return "none";
    return resolveToolMode(
      provider.adapterCapabilities.tools,
      modelToolSupport(model, provider.models),
    );
  }
  get accountChoices(): AccountChoice[] {
    return this.accounts
      .filter(
        (account) =>
          account.status === "linked" &&
          this.adapters.some(
            (adapter) =>
              adapter.family === account.adapter &&
              adapter.implemented &&
              adapter.streaming &&
              adapter.authModes.includes("account"),
          ) &&
          !this.providers.some(
            (provider) =>
              provider.accountId === account.id &&
              provider.enabled &&
              provider.models.some((model) => model.available),
          ),
      )
      .map((account) => ({
        value: `${ACCOUNT_OPTION_PREFIX}${account.id}`,
        label: `${accountProviderLabel(account)} · аккаунт`,
        accountId: account.id,
        adapter: account.adapter,
        detail: account.emailMasked ?? account.displayName,
      }));
  }
  async connectAccount(accountId: AccountId) {
    const account = this.accounts.find((entry) => entry.id === accountId);
    if (!account || this.connecting) return;
    this.connecting = true;
    this.connectingAccountId = account.id;
    this.error = null;
    try {
      const created =
        (await this.accountProvider(account)) ??
        (await this.ipc.call("providers.create", {
          name: accountProviderLabel(account),
          kind: "openai-compatible",
          adapter: account.adapter,
          authMode: "account",
          baseUrl: suggestedBaseUrl(account.adapter),
          secretId: null,
          accountId: account.id,
          capabilities: ["text"],
          settings: { selectedModelIds: [] },
          enabled: true,
        }));
      await this.ipc.call("providers.probe", { id: created.id });
      const discovered = await this.ipc.call("providers.get", {
        id: created.id,
        selectedOnly: false,
      });
      const selectedModelIds = discovered.models
        .filter((model) => model.available)
        .map((model) => model.externalId);
      await this.ipc.call("providers.update", {
        id: created.id,
        enabled: true,
        capabilities: discovered.capabilities.includes("text")
          ? discovered.capabilities
          : [...discovered.capabilities, "text"],
        settings: { ...discovered.settings, selectedModelIds },
      });
      const provider = await this.ipc.call("providers.get", {
        id: created.id,
        selectedOnly: true,
      });
      runInAction(() => {
        this.providers = [...this.providers.filter((item) => item.id !== provider.id), provider];
        this.composer.selectProvider(provider);
        this.connecting = false;
        this.connectingAccountId = null;
      });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
        this.connecting = false;
        this.connectingAccountId = null;
      });
    }
  }
  private async accountProvider(account: AccountDto) {
    const summaries = await this.ipc.call("providers.list", {});
    for (const summary of summaries) {
      if (summary.adapter !== account.adapter || summary.authMode !== "account") continue;
      const provider = await this.ipc.call("providers.get", {
        id: summary.id,
        selectedOnly: false,
      });
      if (provider.accountId === account.id) return provider;
    }
    return null;
  }
  get toolSections() {
    return toolSections(this.context?.toolItems ?? []);
  }
  useProjects(source: () => readonly ProjectDto[]) {
    this.projectSource = source;
  }
  get projectId(): ProjectId | null {
    return this.active === null ? this.draftProjectId : (this.active.projectId ?? null);
  }
  get project(): ProjectDto | null {
    const id = this.projectId;
    return id === null ? null : (this.projectSource().find((item) => item.id === id) ?? null);
  }
  useMemorySwitch(source: () => boolean) {
    this.memoryTool = source;
  }
  useCommandSwitch(source: (command: ChatCommand) => boolean) {
    this.commandSwitch = source;
  }
  get availableCommands() {
    return this.commands.filter((command) => this.commandSwitch(command.command));
  }
  async refreshCommands() {
    try {
      const commands = await this.ipc.call("chat.commands", undefined);
      runInAction(() => {
        this.commands = commands;
      });
    } catch {
      /* Keep the last command list while the host is unavailable. */
    }
  }
  get commandMatches(): MenuEntry[] {
    if (this.commandsDismissed) return [];
    return menuEntries({
      commands: this.availableCommands,
      accounts: this.pluginAccounts,
      attachedCommands: this.composer.commands,
      attachedPlugins: this.composer.plugins,
      text: this.composer.text,
      picking: this.pickingPlugin,
      vision: this.supportsImages,
      compactable: this.canCompact,
    });
  }
  get canCompact(): boolean {
    return (
      !this.otherChatRunning &&
      this.available &&
      !this.loading &&
      !this.generating &&
      !this.goals.active &&
      this.active !== null &&
      this.active.messages.length >= 2
    );
  }
  async compact(focus = "") {
    const id = this.active?.id;
    if (id === undefined || !this.canCompact) return;
    this.sending = true;
    this.compacting = true;
    this.compactionEnded = false;
    this.error = null;
    this.outcome = null;
    this.runStartedAt = Date.now();
    try {
      const run = await this.ipc.call(
        "chat.compact",
        focus.length > 0 ? { conversationId: id, instructions: focus } : { conversationId: id },
      );
      runInAction(() => {
        this.run = run;
        this.lastSeq = -1;
        this.sending = false;
        this.composer.setText("");
        if (this.mounted) this.subscribe();
      });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
        this.sending = false;
        this.compacting = false;
        this.runStartedAt = null;
      });
    }
  }
  async undoCompaction(compactionId: string) {
    const id = this.active?.id;
    if (id === undefined || this.generating || this.undoingCompaction) return;
    this.undoingCompaction = true;
    try {
      const detail = await this.ipc.call("chat.compactions.undo", {
        conversationId: id,
        compactionId,
      });
      runInAction(() => {
        if (this.active?.id === id) this.active = detail;
      });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.undoingCompaction = false;
      });
    }
  }
  private applyRecap(recap: ChatRecapStepDto) {
    const active = this.active;
    if (active === null || active.id !== recap.conversationId) return;
    if (!active.messages.some((message) => message.id === recap.messageId)) return;
    this.active = {
      ...active,
      messages: active.messages.map((message) =>
        message.id === recap.messageId ? { ...message, recap: recap.recap } : message,
      ),
    };
  }
  get attachedPlugins(): IntegrationAccountDto[] {
    return this.composer.plugins.flatMap((id) => {
      const account = this.pluginAccounts.find((entry) => entry.id === id);
      return account === undefined ? [] : [account];
    });
  }
  typeText(value: string) {
    this.composer.setText(value);
    this.goalEmpty = false;
    this.commandIndex = 0;
    this.commandsDismissed = false;
  }
  moveCommand(step: number) {
    const count = this.commandMatches.length;
    if (count === 0) return;
    this.commandIndex = (this.commandIndex + step + count) % count;
  }
  completeCommand(entry: MenuEntry | undefined = this.commandMatches[this.commandIndex]) {
    if (entry === undefined) return;
    this.commandIndex = 0;
    if (entry.type === "account") {
      this.composer.addPlugin(entry.account.id);
      this.pickingPlugin = null;
      return;
    }
    this.composer.setText(withoutSlashToken(this.composer.text));
    if (entry.type === "action") {
      void this.compact();
      return;
    }
    if (entry.type === "command") {
      this.composer.addCommand(entry.command);
      return;
    }
    const [only, ...others] = entry.accounts;
    if (only !== undefined && others.length === 0) this.composer.addPlugin(only.id);
    else this.pickingPlugin = entry.plugin;
  }
  dismissCommands() {
    if (this.pickingPlugin !== null) {
      this.pickingPlugin = null;
      return;
    }
    this.commandsDismissed = true;
  }
  removeCommand(command: ChatCommand) {
    this.composer.removeCommand(command);
    this.goalEmpty = false;
  }
  removePlugin(id: IntegrationId) {
    this.composer.removePlugin(id);
  }
  removeLastAttachment() {
    this.composer.removeLastAttachment();
    this.goalEmpty = false;
  }
  get standaloneApprovals() {
    const attached = new Set([
      ...this.liveToolCalls.flatMap((call) => (call.approvalId === null ? [] : [call.approvalId])),
      ...this.subagents.approvalIds,
    ]);
    return this.approvals.filter((request) => !attached.has(request.id));
  }
  approvalFor(id: string | null) {
    return id === null ? undefined : this.approvals.find((request) => request.id === id);
  }
  questionFor(id: string) {
    return this.questions.find((question) => question.request.id === id);
  }
  get available() {
    return this.provider?.enabled === true && this.model?.available === true;
  }
  get supportsImages() {
    return this.provider?.adapter === "qwen-web" || this.provider?.adapter === "zai-web";
  }
  readonly loadImage = (image: ImageAttachmentDto): Promise<string | null> => {
    const id = this.active?.id;
    return id === undefined ? Promise.resolve(null) : readImageData(this.ipc, id, image);
  };
  async importAttachments(source?: string[] | "clipboard") {
    const providerId = this.provider?.id;
    if (
      providerId === undefined ||
      this.otherChatRunning ||
      this.generating ||
      this.loading ||
      this.importingAttachments ||
      (Array.isArray(source) && source.length === 0)
    )
      return;
    const revision = this.revision;
    this.importingAttachments = true;
    this.error = null;
    try {
      const id = await this.ensureConversation();
      const { images, files, imageIssue } = await this.ipc.call("chat.attachments.import", {
        id,
        providerId,
        imageCount: this.composer.images.length,
        ...(source === "clipboard" ? { source, paths: [] } : { paths: source ?? [] }),
      });
      runInAction(() => {
        if (revision !== this.revision || this.active?.id !== id) return;
        this.composer.setFiles([...this.composer.files, ...files]);
        if (this.supportsImages) this.composer.setImages([...this.composer.images, ...images]);
        if (imageIssue === "unsupportedProvider" || (!this.supportsImages && images.length > 0)) {
          this.error = IMAGES_UNSUPPORTED;
        } else if (imageIssue === "limit") {
          this.error = IMAGES_FULL;
        }
      });
    } catch (error) {
      runInAction(() => {
        if (revision === this.revision) this.error = errorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.importingAttachments = false;
      });
    }
  }
  get opening() {
    return this.loading && !this.settling;
  }

  get readyForTurn() {
    return (
      !this.otherChatRunning &&
      !this.folderUnreachable &&
      this.available &&
      !this.loading &&
      !this.generating &&
      !this.changingOpenaiMode &&
      !this.importingAttachments &&
      !this.goals.active
    );
  }
  get canSend() {
    return (
      this.readyForTurn &&
      (this.composer.text.trim().length > 0 ||
        this.composer.images.length > 0 ||
        this.composer.files.length > 0)
    );
  }
  get canQueue() {
    return (
      !this.otherChatRunning &&
      !this.folderUnreachable &&
      this.available &&
      !this.loading &&
      this.active !== null &&
      (this.generating || this.goals.active) &&
      !this.composer.hasAttachments &&
      !this.queue.full &&
      this.composer.text.trim().length > 0
    );
  }
  get queueing() {
    return this.active !== null && (this.generating || this.goals.active);
  }
  get goalCommand() {
    return this.composer.commands.includes(GOAL_COMMAND);
  }
  get canRetry() {
    return (
      !this.generating &&
      (this.retryText.length > 0 || this.retryImages.length > 0 || this.retryFiles.length > 0)
    );
  }
  get completedTurns() {
    return turnRows(this.active?.messages ?? []);
  }
  get sessionTotals() {
    return dialogTotals(this.completedTurns);
  }
  get contextUsed() {
    return this.context?.total ?? 0;
  }
  get contextWindow() {
    return this.context?.contextWindow ?? this.model?.contextWindow ?? 0;
  }
  private get contextInput(): ChatContextInput | null {
    const providerId = this.composer.providerId;
    const modelId = this.model?.externalId;
    if (!providerId || !modelId || !this.available) return null;
    const commands = this.composer.commands.filter((command) => this.commandSwitch(command));
    const plugins = [...this.composer.plugins];
    if (this.active)
      return {
        conversationId: this.active.id,
        providerId,
        modelId,
        commands,
        plugins,
      };
    return {
      providerId,
      modelId,
      ...(this.draftProjectId === null ? {} : { projectId: this.draftProjectId }),
      systemPrompt: this.composer.systemPrompt,
      commands,
      plugins,
    };
  }
  async refreshContext() {
    const input = this.contextInput;
    const revision = ++this.contextRevision;
    void this.stats.refresh(input);
    if (!input) {
      this.context = null;
      return;
    }
    try {
      const context = await this.ipc.call("chat.context", input);
      runInAction(() => {
        if (revision === this.contextRevision) this.context = context;
      });
    } catch {
      runInAction(() => {
        if (revision === this.contextRevision) this.context = null;
      });
    }
  }
  get visibleConversations() {
    return this.conversations
      .filter(
        (conversation) =>
          !conversation.archived &&
          (conversation.title.toLowerCase().includes(this.query.trim().toLowerCase()) ||
            this.searchMatches.has(conversation.id)),
      )
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }
  setQuery(value: string) {
    this.query = value;
    this.searchMatches.clear();
    const revision = ++this.searchRevision;
    const query = value.trim();
    this.searching = query.length >= 2 && query.length <= 200;
    if (this.searching) void this.searchHistory(query, revision);
  }
  private async searchHistory(query: string, revision: number) {
    const matches = await this.ipc.call("chat.conversations.search", { query }).catch(() => []);
    runInAction(() => {
      if (this.searchRevision !== revision) return;
      this.searchMatches = new Set(matches);
      this.searching = false;
    });
  }
  toggleList() {
    this.listOpen = !this.listOpen;
  }
  get pinnedMessages(): MessageDto[] {
    return (
      this.active?.pinnedMessages ?? this.active?.messages.filter((message) => message.pinned) ?? []
    );
  }
  get pinsShown() {
    return this.pinsOpen && this.pinnedMessages.length > 0;
  }
  togglePins() {
    this.pinsOpen = !this.pinsOpen;
  }
  async loadOlder() {
    const active = this.active;
    if (active?.older === undefined || this.loadingOlder || this.loading) return false;
    const revision = this.revision;
    this.loadingOlder = true;
    try {
      const page = await this.ipc.call("chat.conversations.get", {
        id: active.id,
        before: active.older,
        limit: HISTORY_PAGE_SIZE,
      });
      return runInAction(() => {
        const current = this.active;
        if (this.revision !== revision || current === null || current.older !== active.older)
          return false;
        this.active = {
          ...current,
          messages: [...page.messages, ...current.messages],
          older: page.older,
        };
        return true;
      });
    } catch (error) {
      runInAction(() => {
        if (this.revision === revision) this.error = errorCopy(error);
      });
      return false;
    } finally {
      runInAction(() => {
        if (this.revision === revision) this.loadingOlder = false;
      });
    }
  }
  async revealMessage(messageId: string) {
    const active = this.active;
    if (active === null) return false;
    if (active.messages.some((message) => message.id === messageId)) return true;
    const revision = this.revision;
    try {
      const detail = await this.ipc.call("chat.conversations.get", { id: active.id });
      return runInAction(() => {
        if (
          this.revision !== revision ||
          !detail.messages.some((message) => message.id === messageId)
        )
          return false;
        this.active = detail;
        return true;
      });
    } catch (error) {
      runInAction(() => {
        if (this.revision === revision) this.error = errorCopy(error);
      });
      return false;
    }
  }
  get dialogArtifacts(): DialogArtifact[] {
    return dialogArtifacts(this.active?.messages ?? []);
  }
  showArtifact(messageId: MessageId, artifactId: string) {
    this.artifactTarget = { messageId, artifactId, nonce: (this.artifactTarget?.nonce ?? 0) + 1 };
  }
  gitAction(input: import("@zvs/shared").GitActionInput) {
    return this.ipc.call("workspace.gitAction", input);
  }
  gitChanges(id: ConversationId) {
    return this.ipc.call("workspace.git", { id });
  }
  gitPreview(id: ConversationId, path: string) {
    return this.ipc.call("workspace.read", { id, path });
  }
  isPanelShown(panel: SidePanel) {
    if ((panel === "files" || panel === "git") && this.workingFolder === null) return false;
    if (panel === "notes" && this.active === null && this.projectId === null) return false;
    return this.openPanels.includes(panel);
  }
  showPanel(panel: SidePanel) {
    if (this.openPanels.includes(panel)) this.closePanel(panel);
    else this.openPanel(panel);
  }
  openPanel(panel: SidePanel) {
    if (!this.openPanels.includes(panel)) this.openPanels.push(panel);
    if (panel === "files" || panel === "notes") this.previewPanel = panel;
  }
  openNote(id: NoteId, path: string) {
    const conversationId = this.active?.id;
    if (conversationId === undefined) return;
    this.openPanel("notes");
    void this.notes.openById({ conversationId, projectId: this.projectId }, path, id);
  }
  closePanel(panel?: SidePanel) {
    this.openPanels = panel === undefined ? [] : this.openPanels.filter((item) => item !== panel);
  }
  setBrowserWidth(width: number) {
    this.browserWidth = Math.max(BROWSER_DOCK_MIN_WIDTH, Math.round(width));
  }
  attachSelection(selection: DocumentSelectionDto) {
    if (this.composer.addSelection(selection)) this.error = null;
    else this.error = SELECTIONS_FULL;
  }

  async toggleStore(id: VectorStoreDto["id"]) {
    if (!this.canConfigure) return;
    const current = this.attachedStoreIds;
    const attachedStoreIds = current.includes(id)
      ? current.filter((value) => value !== id)
      : [...current, id];
    if (!this.active) {
      this.composer.attachedStoreIds = attachedStoreIds;
      return;
    }
    try {
      const updated = await this.ipc.call("chat.conversations.updateStores", {
        id: this.active.id,
        attachedStoreIds,
      });
      runInAction(() => {
        this.active = { ...this.active!, ...updated };
        this.conversations = this.conversations.map((conversation) =>
          conversation.id === updated.id ? updated : conversation,
        );
      });
    } catch (error) {
      this.error = errorCopy(error);
    }
  }

  async openSite(url: string) {
    try {
      await this.ipc.call("sites.open", { url });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
    }
  }

  async refreshTools() {
    try {
      const tools = await this.ipc.call("tools.list", { includeUnavailable: true });
      runInAction(() => {
        this.tools = tools;
      });
    } catch (error) {
      this.error = errorCopy(error);
    }
  }

  async setRetrievalMode(retrievalMode: RetrievalMode) {
    if (!this.canConfigure || retrievalMode === this.retrievalMode) return;
    if (!this.active) {
      this.composer.setRetrievalMode(retrievalMode);
      return;
    }
    try {
      const updated = await this.ipc.call("chat.conversations.updateRetrieval", {
        id: this.active.id,
        retrievalMode,
      });
      runInAction(() => {
        this.active = { ...this.active!, ...updated };
        this.conversations = this.conversations.map((conversation) =>
          conversation.id === updated.id ? updated : conversation,
        );
      });
    } catch (error) {
      this.error = errorCopy(error);
    }
  }

  async toggleRelations() {
    if (!this.canConfigure) return;
    const useRelations = !this.useRelations;
    if (!this.active) {
      this.composer.setUseRelations(useRelations);
      return;
    }
    try {
      const updated = await this.ipc.call("chat.conversations.updateRelations", {
        id: this.active.id,
        useRelations,
      });
      runInAction(() => {
        this.active = { ...this.active!, ...updated };
        this.conversations = this.conversations.map((conversation) =>
          conversation.id === updated.id ? updated : conversation,
        );
      });
    } catch (error) {
      this.error = errorCopy(error);
    }
  }

  async mount() {
    this.mounted = true;
    this.stopWakes ??= this.events.observe(this.observeWake);
    this.loading = true;
    this.settling = false;
    this.error = null;
    const revision = ++this.revision;
    try {
      const [
        conversations,
        summaries,
        stores,
        tools,
        accounts,
        adapters,
        servers,
        commands,
        last,
        pluginAccounts,
      ] = await Promise.all([
        this.ipc.call("chat.conversations.list", undefined),
        this.ipc.call("providers.list", { capability: "text", enabled: true }),
        this.ipc.call("vectorStores.list", undefined),
        this.ipc
          .call("tools.list", { includeUnavailable: true })
          .catch((): ToolDto[] => this.tools),
        this.ipc.call("accounts.list", undefined).catch((): AccountDto[] => []),
        this.ipc.call("providers.adapters", undefined).catch((): AdapterDescriptorDto[] => []),
        this.ipc.call("mcp.list", undefined).catch((): McpServerDto[] => this.servers),
        this.ipc.call("chat.commands", undefined).catch((): ChatCommandDto[] => this.commands),
        this.lastConversation(),
        this.ipc
          .call("integrations.list", undefined)
          .catch((): IntegrationAccountDto[] => this.pluginAccounts),
      ]);
      const providers = await Promise.all(
        summaries.map((provider) =>
          this.ipc.call("providers.get", { id: provider.id, selectedOnly: true }),
        ),
      );
      if (!this.mounted || revision !== this.revision) return;
      runInAction(() => {
        this.conversations = conversations;
        this.providers = providers;
        this.stores = stores;
        this.tools = tools;
        this.accounts = accounts;
        this.adapters = adapters;
        this.servers = servers;
        this.commands = commands;
        this.pluginAccounts = pluginAccounts;
        this.remembered = last;
        if (!this.composer.providerId && providers[0]) this.composer.selectProvider(providers[0]);
        this.loading = false;
      });
      this.stopContext?.();
      this.stopContext = reaction(
        () =>
          JSON.stringify([
            this.contextInput,
            this.active?.goal?.status ?? null,
            this.active?.messages.length ?? 0,
            this.active?.compactions.length ?? 0,
            this.active?.updatedAt ?? 0,
            this.project,
            this.generating,
            this.memoryTool(),
          ]),
        () => void this.refreshContext(),
        { fireImmediately: true },
      );
      this.ready = true;
      const pending = this.pendingOpen;
      this.pendingOpen = null;
      if (pending === "new") this.newChat();
      else if (this.run) this.subscribe();
      else if (pending !== null) {
        if (this.listed(pending)) await this.select(pending);
        else this.newChat();
      } else if (this.active) await this.select(this.active.id);
      else if (last !== null && this.listed(last)) await this.select(last);
    } catch (error) {
      runInAction(() => {
        if (revision === this.revision) {
          this.error = errorCopy(error);
          this.loading = false;
        }
      });
    }
  }

  requestNewChat() {
    if (!this.ready) this.pendingOpen = "new";
    else this.newChat();
  }

  async open(id: ConversationId) {
    if (!this.ready) {
      this.pendingOpen = id;
      return;
    }
    if (!this.listed(id)) {
      this.newChat();
      return;
    }
    await this.select(id);
    runInAction(() => {
      this.revealed += 1;
    });
  }

  private async lastConversation(): Promise<ConversationId | null> {
    try {
      const stored = await this.ipc.call("settings.get", { key: LAST_CONVERSATION_KEY });
      const parsed = ConversationId.safeParse(stored.value);
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  private remember(id: ConversationId | null) {
    if (this.remembered === id) return;
    this.remembered = id;
    void this.ipc
      .call("settings.set", { key: LAST_CONVERSATION_KEY, value: id })
      .catch(() => undefined);
  }

  private listed(id: ConversationId) {
    return this.conversations.some((conversation) => conversation.id === id);
  }

  async select(id: ConversationId) {
    if (this.sending || this.attaching || (this.generating && this.active?.id === id)) return;
    const revision = ++this.revision;
    this.loadingOlder = false;
    this.loading = true;
    this.settling = false;
    this.error = null;
    this.folderError = null;
    this.folderPrompt = null;
    this.goals.reset();
    this.queue.reset();
    void this.queue.load(id);
    // Keep events newer than the host snapshot while switching back to a live dialog.
    const background = this.backgroundRuns.get(id);
    const pending: RoutedEvent[] = [];
    const stopBuffering =
      background &&
      this.events.subscribe(background.run.streamId, (event) => {
        pending.push(event);
      });
    try {
      const [active, live] = await Promise.all([
        this.ipc.call("chat.conversations.get", { id, limit: HISTORY_PAGE_SIZE }),
        background ? this.ipc.call("chat.attach", { conversationId: id }) : this.attachment(id),
      ]);
      void this.ipc
        .call("notifications.clear", { kind: "conversation", conversationId: id })
        .catch(() => undefined);
      runInAction(() => {
        if (revision !== this.revision) return;
        this.leaveRunningChat();
        this.forgetBackgroundRun(id);
        this.leaveDraftProject();
        this.active = active;
        this.remember(active.id);
        const activeProvider = this.providers.find((provider) => provider.id === active.providerId);
        if (activeProvider) {
          this.composer.selectProvider(activeProvider);
          this.composer.setModel(active.modelId);
          this.composer.setTemperature(active.settings.temperature ?? this.composer.temperature);
        }
        this.liveText = "";
        this.liveReasoning = "";
        this.liveSources = [];
        this.liveSelections = [];
        this.liveToolCalls = [];
        this.subagents.clear();
        this.liveRounds = [];
        this.outcome = null;
        this.retryText = "";
        this.pendingTurn = false;
        this.composer.setText("");
        this.composer.clearFilesAndImages();
        this.retryImages = [];
        this.retryFiles = [];
        this.retrySelections = [];
        if (live !== null) {
          this.restore(live);
          if (this.mounted) this.subscribe();
          for (const event of pending) this.receive(event);
        }
      });
    } catch (error) {
      runInAction(() => {
        if (revision === this.revision) this.error = errorCopy(error);
      });
    } finally {
      stopBuffering?.();
      runInAction(() => {
        if (revision === this.revision) this.loading = false;
      });
    }
  }

  newProjectChat(id: ProjectId) {
    if (this.sending || this.attaching) return;
    const project = this.projectSource().find((item) => item.id === id);
    if (project === undefined) return;
    this.newChat();
    this.draftProjectId = id;
    this.composer.attachedStoreIds = project.attachedStoreIds.filter((store) =>
      this.stores.some((item) => item.id === store),
    );
  }

  private leaveDraftProject() {
    if (this.draftProjectId === null) return;
    this.draftProjectId = null;
    this.composer.attachedStoreIds = [];
  }

  newChat() {
    if (this.sending || this.attaching) return;
    this.leaveDraftProject();
    this.leaveRunningChat();
    this.subagents.clear();
    ++this.revision;
    this.active = null;
    this.goals.reset();
    this.queue.reset();
    this.remember(null);
    this.loading = false;
    this.loadingOlder = false;
    this.error = null;
    this.folderError = null;
    this.folderPrompt = null;
    this.outcome = null;
    this.liveText = "";
    this.liveReasoning = "";
    this.liveSources = [];
    this.liveSelections = [];
    this.liveToolCalls = [];
    this.liveRounds = [];
    this.retryText = "";
    this.pendingTurn = false;
    this.composer.setText("");
    this.composer.clearFilesAndImages();
    this.retryImages = [];
    this.retryFiles = [];
    this.retrySelections = [];
  }

  async renameConversation(id: ConversationId) {
    if (this.generating) return;
    const conversation = this.conversations.find((item) => item.id === id);
    if (!conversation) return;
    return conversation;
  }

  async saveConversationTitle(id: ConversationId, title: string) {
    if (this.generating) return;
    const conversation = this.conversations.find((item) => item.id === id);
    const nextTitle = title.trim();
    if (!conversation || !nextTitle || nextTitle === conversation.title) return;
    const updated = await this.ipc.call("chat.conversations.rename", { id, title: nextTitle });
    runInAction(() => {
      this.conversations = this.conversations.map((item) => (item.id === id ? updated : item));
      if (this.active?.id === id) this.active = { ...this.active, ...updated };
    });
  }

  async pinConversation(id: ConversationId, pinned: boolean) {
    try {
      const updated = await this.ipc.call("chat.conversations.pin", { id, pinned });
      runInAction(() => {
        this.conversations = this.conversations.map((item) => (item.id === id ? updated : item));
        if (this.active?.id === id) this.active = { ...this.active, ...updated };
      });
      return true;
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
      return false;
    }
  }

  async pinMessage(messageId: MessageId, pinned: boolean) {
    const id = this.active?.id;
    if (!id) return;
    try {
      const updated = await this.ipc.call("chat.messages.pin", { id, messageId, pinned });
      runInAction(() => {
        if (this.active?.id !== id) return;
        this.active = {
          ...this.active,
          messages: this.active.messages.map((message) =>
            message.id === messageId ? { ...message, pinned: updated.pinned } : message,
          ),
          ...(this.active.pinnedMessages === undefined
            ? {}
            : {
                pinnedMessages: [
                  ...this.active.pinnedMessages.filter((message) => message.id !== messageId),
                  ...(updated.pinned ? [updated] : []),
                ].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
              }),
        };
      });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
    }
  }

  async branchConversation(messageId: MessageId) {
    const id = this.active?.id;
    if (!id || this.generating || this.branching) return;
    this.branching = true;
    try {
      const branch = await this.ipc.call("chat.conversations.branch", { id, messageId });
      runInAction(() => {
        this.conversations.unshift(branch);
      });
      await this.select(branch.id);
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.branching = false;
      });
    }
  }

  async removeConversation(id: ConversationId) {
    if (this.generating || this.backgroundRuns.has(id)) return;
    const conversation = this.conversations.find((item) => item.id === id);
    if (!conversation) return;
    await this.ipc.call("chat.conversations.remove", { id });
    this.forgetConversation(id);
  }

  forgetConversation(id: ConversationId) {
    this.conversations = this.conversations.filter((item) => item.id !== id);
    if (this.active?.id === id) this.newChat();
  }

  async archiveConversation(id: ConversationId, archived: boolean): Promise<boolean> {
    if (this.isRunning(id)) return false;
    try {
      const updated = await this.ipc.call("chat.conversations.archive", { id, archived });
      runInAction(() => {
        this.applyConversation(updated);
        if (archived && this.active?.id === id) this.newChat();
      });
      return true;
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
      return false;
    }
  }

  get voiceScope() {
    return this.revision;
  }

  async sendVoice(text: string) {
    const prompt = text.trim();
    if (!this.readyForTurn || !prompt || prompt.length > 100000) return false;
    return this.startTurn(prompt, [], true);
  }

  async send() {
    if (this.otherChatRunning) return;
    const action = parseAction(this.composer.text);
    if (action !== null && this.composer.commands.length === 0) {
      if (this.canCompact) await this.compact(action.focus);
      return;
    }
    if (this.goalCommand && this.composer.text.trim().length === 0) {
      this.goalEmpty = true;
      return;
    }
    if (this.canQueue) {
      if (await this.queue.add(this.composer.text)) this.composer.setText("");
      return;
    }
    if (!this.canSend) return;
    const typed = parseCommands(this.availableCommands, this.composer.text);
    if (typed !== null && typed.text.length === 0) {
      for (const command of typed.commands) this.composer.addCommand(command);
      this.composer.setText("");
      if (typed.commands.includes(GOAL_COMMAND)) this.goalEmpty = true;
      return;
    }
    const commands = this.composer.commands.filter((command) => this.commandSwitch(command));
    for (const command of typed?.commands ?? []) {
      if (!commands.includes(command)) commands.push(command);
    }
    await this.startTurn(typed?.text ?? this.composer.text.trim(), commands, false);
  }

  async sendAnswers(messageId: MessageId, text: string): Promise<boolean> {
    const source = this.active?.messages.find((message) => message.id === messageId);
    if (
      !this.readyForTurn ||
      source?.role !== "assistant" ||
      source.partial ||
      !text.trim() ||
      text.length > 100000
    )
      return false;
    return this.startTurn(text.trim(), [], true);
  }

  private async startTurn(text: string, commands: ChatCommand[], form: boolean): Promise<boolean> {
    // A form submits its preview only. Leave the entire composer draft untouched.
    const plugins = form ? [] : [...this.composer.plugins];
    const images = form ? [] : [...this.composer.images];
    const files = form ? [] : [...this.composer.files];
    const sentSelections = form ? [] : [...this.composer.selections];
    this.retryForm = form;
    this.sending = true;
    this.runStartedAt = Date.now();
    this.error = null;
    this.outcome = null;
    this.retryText = text;
    this.retryImages = images;
    this.retryFiles = files;
    this.retrySelections = sentSelections;
    this.liveText = "";
    this.liveSources = [];
    this.liveSelections = [];
    this.liveToolCalls = [];
    this.subagents.clear();
    this.liveRounds = [];
    this.searchedStoreIds = [];
    this.pendingTurn = true;
    try {
      const id = await this.ensureConversation();
      const run = await this.ipc.call("chat.send", {
        conversationId: id,
        text,
        images,
        files,
        providerId: this.composer.providerId ?? undefined,
        modelId: this.composer.modelId,
        settings: { temperature: this.composer.temperature },
        selections: sentSelections,
        commands,
        plugins,
        vendor: this.vendorOptions,
      });
      runInAction(() => {
        this.run = run;
        this.lastSeq = -1;
        if (this.active?.archived === true)
          this.applyConversation({ ...this.active, archived: false });
        this.liveSelections = sentSelections;
        if (!form) {
          this.composer.setText("");
          this.composer.clearAttachments();
          this.composer.clearSelections();
        }
        this.sending = false;
        if (this.mounted) this.subscribe();
      });
      return true;
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
        this.outcome = "failed";
        this.sending = false;
        this.runStartedAt = null;
        this.pendingTurn = false;
      });
      await this.refreshFolders();
      runInAction(() => {
        if (!this.folderUnreachable || this.generating) return;
        this.error = null;
        this.outcome = null;
      });
      return false;
    }
  }

  private async ensureConversation(): Promise<ConversationId> {
    if (this.active) return this.active.id;
    const conversation = await this.ipc.call("chat.conversations.create", {
      title: "Новый диалог",
      providerId: this.provider!.id,
      modelId: this.modelId,
      settings: { temperature: this.composer.temperature },
      systemPrompt: this.composer.systemPrompt,
      attachedStoreIds: [...this.composer.attachedStoreIds],
      useRelations: this.composer.useRelations,
      retrievalMode: this.composer.retrievalMode,
      ...(this.draftProjectId === null ? {} : { projectId: this.draftProjectId }),
    });
    runInAction(() => {
      this.leaveDraftProject();
      this.active = { ...conversation, messages: [], compactions: [] };
      this.remember(conversation.id);
      this.conversations.unshift(conversation);
    });
    return conversation.id;
  }

  async moveToProject(id: ConversationId, projectId: ProjectId | null): Promise<boolean> {
    try {
      const moved = await this.ipc.call("projects.move", { conversationId: id, projectId });
      runInAction(() => this.applyConversation(moved));
      return true;
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
      return false;
    }
  }

  async reloadConversations() {
    if (this.draftProjectId !== null && this.project === null) this.leaveDraftProject();
    try {
      const conversations = await this.ipc.call("chat.conversations.list", undefined);
      runInAction(() => {
        this.conversations = conversations;
        const current = conversations.find((item) => item.id === this.active?.id);
        if (current) this.applyConversation(current);
      });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
    }
  }

  async refreshFolders() {
    try {
      const listed = await this.ipc.call("chat.conversations.list", undefined);
      const fresh = new Map(listed.map((item) => [item.id, item]));
      const current = <T extends ConversationDto>(item: T): T => {
        const next = fresh.get(item.id);
        return next === undefined ||
          (next.workingFolder === item.workingFolder &&
            next.workingFolderAccess === item.workingFolderAccess)
          ? item
          : {
              ...item,
              workingFolder: next.workingFolder,
              workingFolderAccess: next.workingFolderAccess,
            };
      };
      runInAction(() => {
        const next = this.conversations.map(current);
        if (next.some((item, index) => item !== this.conversations[index]))
          this.conversations = next;
        const active = this.active === null ? null : current(this.active);
        if (active !== this.active) this.active = active;
      });
    } catch {
      return;
    }
  }

  applyConversation(conversation: ConversationDto) {
    this.conversations = this.conversations.map((item) =>
      item.id === conversation.id ? conversation : item,
    );
    if (this.active?.id === conversation.id) {
      const active = { ...this.active };
      delete active.projectId;
      this.active = { ...active, ...conversation };
    }
  }

  get canPickFolder() {
    return this.canChangeFolder && (this.active !== null || this.provider !== undefined);
  }

  async pickFolder() {
    if (!this.canPickFolder) return;
    this.folderBusy = true;
    this.folderError = null;
    try {
      const picked = await this.ipc.call("chat.pickFolder", undefined);
      if (picked.path === null) return;
      await this.bindFolder(picked.path);
    } catch (error) {
      runInAction(() => {
        this.folderError = folderErrorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.folderBusy = false;
      });
    }
  }

  async restoreFolderAccess() {
    const path = this.workingFolder;
    if (path === null || !this.canChangeFolder) return;
    this.folderBusy = true;
    this.folderError = null;
    try {
      await this.bindFolder(path);
    } catch (error) {
      runInAction(() => {
        this.folderError = folderErrorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.folderBusy = false;
      });
    }
  }

  private async bindFolder(path: string, grant?: FolderGrantScope) {
    const id = await this.ensureConversation();
    const result = await this.ipc.call("chat.bindFolder", {
      id,
      path,
      ...(grant === undefined ? {} : { grant }),
    });
    runInAction(() => {
      if (result.status === "needsGrant") {
        this.folderPrompt = { path: result.path };
        return;
      }
      this.folderPrompt = null;
      this.applyConversation(result.conversation);
    });
  }

  async confirmFolder(grant: FolderGrantScope) {
    const prompt = this.folderPrompt;
    if (prompt === null || this.folderBusy) return;
    this.folderBusy = true;
    this.folderError = null;
    try {
      await this.bindFolder(prompt.path, grant);
    } catch (error) {
      runInAction(() => {
        this.folderPrompt = null;
        this.folderError = folderErrorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.folderBusy = false;
      });
    }
  }

  cancelFolderPrompt() {
    this.folderPrompt = null;
  }

  async unbindFolder() {
    const active = this.active;
    if (!active || active.workingFolder === null || !this.canChangeFolder) return;
    this.folderBusy = true;
    this.folderError = null;
    try {
      const conversation = await this.ipc.call("chat.unbindFolder", { id: active.id });
      runInAction(() => {
        this.applyConversation(conversation);
      });
    } catch (error) {
      runInAction(() => {
        this.folderError = folderErrorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.folderBusy = false;
      });
    }
  }

  async answerAccess(id: string, answer: FolderAccessAnswer) {
    const request = this.approvals.find((item) => item.id === id);
    if (!request || request.busy) return;
    request.busy = true;
    try {
      await this.ipc.call("computer.answer", {
        id: request.runId as RunId,
        approvalId: id,
        answer,
      });
      runInAction(() => {
        this.approvals = this.approvals.filter((item) => item.id !== id);
      });
    } catch (error) {
      runInAction(() => {
        request.busy = false;
        this.error = errorCopy(error);
      });
    }
  }

  async answerFolder(answer: FolderAccessAnswer) {
    const request = this.folderRequest;
    if (request === null || this.answeringFolder) return;
    this.answeringFolder = true;
    try {
      await this.ipc.call("folders.answer", {
        id: request.runId,
        approvalId: request.id,
        answer,
      });
    } catch (error) {
      runInAction(() => {
        this.error = answerErrorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.folderRequests = this.folderRequests.filter((item) => item.id !== request.id);
        this.answeringFolder = false;
      });
    }
  }

  async truncateMessage(messageId: MessageId): Promise<boolean> {
    if (!this.active || this.generating) return false;
    try {
      const active = await this.ipc.call("chat.conversations.truncate", {
        id: this.active.id,
        messageId,
      });
      runInAction(() => {
        this.active = active;
        this.conversations = this.conversations.map((conversation) =>
          conversation.id === active.id ? active : conversation,
        );
        this.liveText = "";
        this.liveReasoning = "";
        this.liveSources = [];
        this.liveSelections = [];
        this.liveToolCalls = [];
        this.subagents.clear();
        this.liveRounds = [];
        this.pendingTurn = false;
        this.retryText = "";
      });
      return true;
    } catch (error) {
      this.error = errorCopy(error);
      return false;
    }
  }

  async deleteMessage(messageId: MessageId) {
    await this.truncateMessage(messageId);
  }

  async refreshMessage(messageId: MessageId, content: string) {
    if (this.otherChatRunning) return;
    const message = this.active?.messages.find((item) => item.id === messageId);
    const selections = this.messageSelections(messageId);
    if (!(await this.truncateMessage(messageId))) return;
    this.composer.setText(content);
    this.composer.setSelections(selections);
    this.composer.setImages(message?.images ?? []);
    this.composer.setFiles(message?.files ?? []);
    await this.send();
  }

  async editMessage(messageId: MessageId, content: string): Promise<boolean> {
    if (this.otherChatRunning) return false;
    const text = content.trim();
    const message = this.active?.messages.find((item) => item.id === messageId);
    const images = message?.images ?? [];
    const files = message?.files ?? [];
    const selections = this.messageSelections(messageId);
    if (
      (!text && images.length === 0 && files.length === 0) ||
      !(await this.truncateMessage(messageId))
    )
      return false;
    this.composer.setText(text);
    this.composer.setSelections(selections);
    this.composer.setImages(images);
    this.composer.setFiles(files);
    await this.send();
    return true;
  }

  private messageSelections(messageId: MessageId): DocumentSelectionDto[] {
    return [
      ...(this.active?.messages.find((message) => message.id === messageId)?.selections ?? []),
    ];
  }

  retry() {
    if (this.canRetry) {
      if (this.retryForm) {
        if (this.readyForTurn && this.active) void this.startTurn(this.retryText, [], true);
        return;
      }
      this.composer.setText(this.retryText);
      this.composer.setImages(this.retryImages);
      this.composer.setFiles(this.retryFiles);
      this.composer.setSelections(this.retrySelections);
      void this.send();
    }
  }
  get pendingUserSelections() {
    return this.pendingTurn ? this.retrySelections : [];
  }
  get pendingUserImages() {
    return this.pendingTurn ? this.retryImages : [];
  }
  get pendingUserFiles() {
    return this.pendingTurn ? this.retryFiles : [];
  }
  get pendingUserText() {
    return this.pendingTurn ? this.retryText : "";
  }

  async decideApproval(id: string, approve: boolean) {
    const request = this.approvals.find((item) => item.id === id);
    if (!request || request.busy || !this.run) return;
    request.busy = true;
    try {
      const runId = request.runId as RunId;
      if (approve)
        await this.ipc.call("runs.approve", { id: runId, approvalId: id, always: false });
      else await this.ipc.call("runs.deny", { id: runId, approvalId: id });
      runInAction(() => {
        this.approvals = this.approvals.filter((item) => item.id !== id);
      });
    } catch (error) {
      runInAction(() => {
        request.busy = false;
        this.error = errorCopy(error);
      });
    }
  }

  async allowAlways(id: string, scope: AllowRuleScope) {
    const request = this.approvals.find((item) => item.id === id);
    if (!request || request.busy || !this.run) return;
    request.busy = true;
    const runId = request.runId as RunId;
    try {
      await this.ipc.call("execPolicy.allowRule", { runId, approvalId: id, scope });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
    }
    try {
      await this.ipc.call("runs.approve", { id: runId, approvalId: id, always: false });
      runInAction(() => {
        this.approvals = this.approvals.filter((item) => item.id !== id);
      });
    } catch (error) {
      runInAction(() => {
        request.busy = false;
        this.error = errorCopy(error);
      });
    }
  }

  async answerQuestion(requestId: string, answers: QuestionAnswerDto[]) {
    await this.resolveQuestion(requestId, (id) =>
      this.ipc.call("chat.answer", { id, requestId, answers }),
    );
  }

  async skipQuestion(requestId: string) {
    await this.resolveQuestion(requestId, (id) => this.ipc.call("chat.skip", { id, requestId }));
  }

  private async resolveQuestion(
    requestId: string,
    send: (runId: RunHandleDto["id"]) => Promise<void>,
  ) {
    const pending = this.questionFor(requestId);
    if (!pending || pending.busy || !this.run) return;
    pending.busy = true;
    try {
      await send(this.run.id);
      runInAction(() => {
        this.questions = this.questions.filter((item) => item.request.id !== requestId);
      });
    } catch (error) {
      runInAction(() => {
        pending.busy = false;
        this.error = errorCopy(error);
      });
    }
  }

  private subscribe() {
    this.unsubscribe?.();
    const run = this.run;
    if (!run) return;
    const stop = this.events.subscribe(run.streamId, this.receive);
    if (this.run === null) stop();
    else this.unsubscribe = stop;
  }

  private attachment(id: ConversationId): Promise<ChatAttachDto | null> {
    return this.ipc.call("chat.attach", { conversationId: id }).catch(() => null);
  }

  private restore(live: ChatAttachDto) {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.buffer = "";
    this.reasoningBuffer = "";
    this.run = live.run;
    this.runStartedAt = live.startedAt;
    this.lastSeq = live.seq ?? -1;
    this.contiguous = live.seq !== null;
    this.liveText = live.content;
    this.liveReasoning = live.reasoning;
    this.liveRounds = live.rounds;
    this.liveToolCalls = live.toolCalls;
    this.approvals = [];
    this.folderRequests = [];
    for (const request of live.approvals) this.admitApproval(request);
    this.questions = live.questions.map((request) => ({ request, busy: false }));
    this.outcome = null;
    this.stopping = false;
    this.compacting = live.compacting;
    this.autoCompacting = false;
    if (this.active)
      this.active = {
        ...this.active,
        messages: this.active.messages.filter(
          (message) => !(message.partial && message.runId === live.run.id),
        ),
      };
  }

  private observeWake(event: RoutedEvent) {
    if (event.type === "step" && event.step.domain === RECAP_STEP_DOMAIN) {
      const recap = ChatRecapStepDto.safeParse(event.step);
      if (recap.success) this.applyRecap(recap.data);
      return;
    }
    if (event.type === "step" && event.step.domain === QUEUE_STEP_DOMAIN) {
      this.queue.apply(event.step);
      return;
    }
    if (event.type !== "step" || event.step.domain !== WAKE_STEP_DOMAIN) return;
    const wake = ChatWakeStepDto.safeParse(event.step);
    if (!wake.success) return;
    const message = wake.data.message;
    const active = this.active;
    if (active === null || active.id !== message.conversationId) return;
    if (this.run !== null || this.sending) return;
    if (!active.messages.some((item) => item.id === message.id))
      this.active = { ...active, messages: [...active.messages, message] };
    void this.followWake(message.conversationId);
  }

  private async followWake(id: ConversationId) {
    if (this.waking) return;
    this.waking = true;
    const live = await this.attachment(id);
    runInAction(() => {
      this.waking = false;
      if (live === null || this.active?.id !== id || this.run !== null) return;
      this.restore(live);
      if (this.mounted) this.subscribe();
    });
  }

  private async reattach() {
    const run = this.run;
    const id = this.active?.id;
    if (!run || !id || this.attaching) return;
    this.attaching = true;
    const live = await this.attachment(id);
    runInAction(() => {
      this.attaching = false;
      const held = this.held;
      this.held = [];
      if (this.run?.id !== run.id) return;
      if (live?.run.id === run.id) this.restore(live);
      for (const event of held) if (this.run?.streamId === event.streamId) this.absorb(event);
      if (live?.run.id !== run.id && this.run?.id === run.id) this.end(null);
    });
  }

  private admitApproval(request: ApprovalRequestDto) {
    const run = this.run;
    if (!run) return;
    const subagent = subagentLabel(request);
    const own = request.runId === run.id;
    const delegated =
      subagent !== null && this.active !== null && request.conversationId === this.active.id;
    if (!own && !delegated) return;
    const folder = FolderApprovalDto.safeParse(request);
    if (folder.success) {
      if (!this.folderRequests.some((item) => item.id === folder.data.id))
        this.folderRequests.push({ ...folder.data, subagent });
      return;
    }
    const view = approvalView(request);
    if (view === null || this.approvals.some((item) => item.id === view.id)) return;
    this.approvals.push({ ...view, busy: false, subagent });
  }

  async stopSubagent(runId: string) {
    if (this.stoppingSubagents.includes(runId)) return;
    this.stoppingSubagents.push(runId);
    try {
      await this.ipc.call("runs.cancel", { id: runId as RunId });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
      });
    } finally {
      runInAction(() => {
        this.stoppingSubagents = this.stoppingSubagents.filter((item) => item !== runId);
      });
    }
  }

  private receive(event: RoutedEvent) {
    if (!this.run || event.streamId !== this.run.streamId) return;
    if (this.attaching) {
      this.held.push(event);
      return;
    }
    const missed = (event.gap ?? 0) > 0 || (this.contiguous && event.seq > this.lastSeq + 1);
    if (missed && event.type !== "end" && event.seq > this.lastSeq) {
      this.held.push(event);
      void this.reattach();
      return;
    }
    this.absorb(event);
  }

  private absorb(event: RoutedEvent) {
    if (!this.run || event.seq <= this.lastSeq) return;
    this.lastSeq = event.seq;
    this.contiguous = false;
    if (event.type === "approval") this.admitApproval(event.request);
    if (
      event.type === "question" &&
      event.request.runId === this.run.id &&
      !this.questions.some((question) => question.request.id === event.request.id)
    )
      this.questions.push({ request: event.request, busy: false });
    if (event.type === "token") {
      if (event.kind === "reasoning") this.reasoningBuffer += event.delta;
      else this.buffer += event.delta;
      this.timer ??= setTimeout(this.flush, 32);
    }
    if (event.type === "step" && event.step.domain === "goal") this.goals.apply(event.step);
    if (event.type === "step" && event.step.domain === COMPACTION_STEP_DOMAIN) {
      const step = ChatCompactionStepDto.safeParse(event.step);
      if (step.success && step.data.trigger === "auto")
        this.autoCompacting = step.data.phase === "started";
    }
    if (event.type === "step" && event.step.domain === "subagent") this.subagents.apply(event.step);
    if (event.type === "step" && event.step.domain === "tool-call") {
      const index = event.step.index;
      const call = ChatToolCallDto.safeParse(event.step.call);
      if (typeof index === "number" && call.success) {
        this.flush();
        if (
          call.data.key === BROWSER_NAVIGATE_TOOL &&
          this.liveToolCalls[index]?.id !== call.data.id
        )
          this.openPanel("browser");
        const calls = [...this.liveToolCalls];
        calls[Math.min(index, calls.length)] = call.data;
        this.liveToolCalls = calls;
      }
    }
    if (event.type === "step" && event.step.status === "succeeded") {
      const nodeId = event.step.nodeId;
      if (typeof nodeId === "string" && /^store\d+$/.test(nodeId)) {
        const storeId = this.active?.attachedStoreIds[Number(nodeId.slice(5))];
        const hits = VectorSearchHitDto.array().safeParse(event.step.output);
        if (storeId && hits.success && !this.searchedStoreIds.includes(storeId))
          this.searchedStoreIds.push(storeId);
        if (storeId && hits.success)
          this.liveSources = withStoreCitations(
            this.liveSources,
            storeId,
            hits.data.map((hit) => ({
              storeId,
              documentId: hit.documentId,
              sourcePath: hit.path,
              chunkIndex: hit.chunkIndex,
              score: hit.score,
              section: hit.section,
              page: hit.page,
              related: null,
            })),
          );
      }
      if (nodeId === "persist") {
        const message = MessageDto.safeParse(event.step.output);
        if (message.success) {
          this.flush();
          this.liveText = message.data.content;
          this.liveReasoning = message.data.reasoning;
          this.liveRounds = message.data.rounds;
          this.liveSources = message.data.sources;
        }
      }
    }
    if (event.type === "end") this.end(event.outcome);
  }

  private end(outcome: RunOutcomeDto | null) {
    this.flush();
    this.compactionEnded = this.compacting;
    this.compacting = false;
    this.autoCompacting = false;
    this.outcome = outcome?.status ?? null;
    if (outcome?.status === "failed") this.error = outcome.message ?? GENERATION_FAILED;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.run = null;
    this.runStartedAt = null;
    this.approvals = [];
    this.questions = [];
    this.folderRequests = [];
    this.stopping = false;
    const follow = this.followPending;
    this.followPending = false;
    const id = this.active?.id;
    if (id !== undefined && this.notes.owners?.conversationId === id) void this.notes.refresh();
    this.refreshing = this.refreshCompleted();
    if (follow && id !== undefined) void this.followLive(id);
  }

  private async followLive(id: ConversationId) {
    if (this.run !== null || this.sending) {
      this.followPending = true;
      return;
    }
    await this.refreshing;
    const [active, live] = await Promise.all([
      this.ipc.call("chat.conversations.get", { id, limit: HISTORY_PAGE_SIZE }).catch(() => null),
      this.attachment(id),
    ]);
    runInAction(() => {
      if (this.active?.id !== id || this.run !== null || this.sending) return;
      if (active !== null) this.active = active;
      if (live === null) return;
      this.restore(live);
      if (this.mounted) this.subscribe();
    });
  }

  private flush() {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.reasoningBuffer) {
      this.liveReasoning += this.reasoningBuffer;
      this.liveRounds = appendRound(
        this.liveRounds,
        this.liveToolCalls,
        "reasoning",
        this.reasoningBuffer,
      );
      this.reasoningBuffer = "";
    }
    if (this.buffer) {
      this.liveText += this.buffer;
      this.liveRounds = appendRound(this.liveRounds, this.liveToolCalls, "text", this.buffer);
      this.buffer = "";
    }
  }

  private async refreshCompleted() {
    const id = this.active?.id;
    const revision = this.revision;
    if (!id) return;
    this.loading = true;
    this.settling = true;
    try {
      const active = await this.ipc.call("chat.conversations.get", {
        id,
        limit: HISTORY_PAGE_SIZE,
      });
      runInAction(() => {
        if (revision !== this.revision) return;
        const known = this.active?.id === id ? this.active.messages : [];
        this.active = { ...active, messages: keepUnchanged(known, active.messages) };
        this.conversations = this.conversations.map((conversation) =>
          conversation.id === id ? active : conversation,
        );
        this.liveText = "";
        this.liveReasoning = "";
        this.liveSources = [];
        this.liveSelections = [];
        this.liveToolCalls = [];
        this.subagents.clear();
        this.liveRounds = [];
        this.pendingTurn = false;
      });
    } catch (error) {
      runInAction(() => {
        if (revision === this.revision) this.error = errorCopy(error);
      });
    } finally {
      runInAction(() => {
        if (revision === this.revision) this.loading = false;
      });
    }
  }

  async continueGoal() {
    if (this.generating || this.otherChatRunning) return;
    const run = await this.goals.resume();
    if (run === null) return;
    runInAction(() => {
      if (this.run !== null) return;
      this.run = run;
      this.runStartedAt = Date.now();
      this.lastSeq = -1;
      this.error = null;
      this.outcome = null;
      this.liveText = "";
      this.liveReasoning = "";
      this.liveSources = [];
      this.liveSelections = [];
      this.liveToolCalls = [];
      this.liveRounds = [];
      this.searchedStoreIds = [];
      if (this.mounted) this.subscribe();
    });
  }

  private async refreshGoal(id: ConversationId) {
    try {
      const fresh = await this.ipc.call("chat.conversations.get", { id, limit: 1 });
      runInAction(() => {
        this.replaceConversation(fresh);
      });
    } catch {
      return;
    }
  }

  private replaceConversation(conversation: ConversationDto) {
    if (this.active?.id === conversation.id) {
      this.active = { ...this.active, goal: conversation.goal };
    }
    this.conversations = this.conversations.map((item) =>
      item.id === conversation.id ? { ...item, goal: conversation.goal } : item,
    );
  }

  async stop() {
    if (!this.run || this.stopping) return;
    this.stopping = true;
    try {
      await this.ipc.call("chat.cancel", { id: this.run.id });
    } catch (error) {
      runInAction(() => {
        this.error = errorCopy(error);
        this.stopping = false;
      });
    }
  }

  unmount() {
    this.release(false);
  }

  dispose() {
    this.release(true);
  }

  private release(full: boolean) {
    this.mounted = false;
    this.ready = false;
    ++this.revision;
    this.loading = false;
    this.loadingOlder = false;
    this.flush();
    if (full) {
      for (const entry of this.backgroundRuns.values()) entry.stop();
      this.backgroundRuns.clear();
    }
    if (full || this.run === null) {
      this.unsubscribe?.();
      this.unsubscribe = undefined;
    }
    this.stopContext?.();
    this.stopContext = undefined;
    this.stopWakes?.();
    this.stopWakes = undefined;
    this.explorer.dispose();
    this.notes.dispose();
    this.terminal.dispose();
    this.backgroundShells.dispose();
  }

  openShellOutput(id: BackgroundShellId) {
    this.terminal.reveal();
    void this.backgroundShells.view(id);
  }
}

function errorCopy(error: unknown) {
  return error instanceof Error ? error.message : "Не удалось загрузить чат. Попробуйте ещё раз.";
}
