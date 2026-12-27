import { makeAutoObservable, reaction, type IReactionDisposer } from "mobx";
import type { IpcClient } from "@zvs/ipc";
import type { Contract } from "@zvs/shared";
import type { EventRouter } from "../app/EventRouter";
import { AccountStore } from "../features/providers/AccountStore";
import { ProviderStore } from "../features/providers/ProviderStore";
import { SecretStore } from "../features/secrets/SecretStore";
import { UiStore } from "./UiStore";
import WorkshopStore from "../features/workshop/WorkshopStore";
import ViewerStore from "./ViewerStore";
import VectorStoreStore from "../features/vector-stores/VectorStoreStore";
import GalleryStore from "../features/gallery/GalleryStore";
import ChatStore from "../features/chat/ChatStore";
import DownloadStore from "../features/downloads/DownloadStore";
import TaskStore from "../features/tasks/TaskStore";
import RunHistoryStore from "../features/tasks/RunHistoryStore";
import ConnectionStore from "../features/connections/ConnectionStore";
import PluginStore from "../features/plugins/PluginStore";
import ToolStore from "../features/tools/ToolStore";
import ToolchainStore from "../features/toolchain/ToolchainStore";
import SkillStore from "../features/skills/SkillStore";
import DevicePermissionsStore from "../features/device/DevicePermissionsStore";
import PermissionsStore from "../features/permissions/PermissionsStore";
import StorageStore from "../features/preferences/StorageStore";
import AppSettingsStore from "../features/preferences/AppSettingsStore";
import MemoryStore from "../features/memory/MemoryStore";
import ArchiveStore from "../features/chat/archive/ArchiveStore";
import NotesLibraryStore from "../features/chat/notes/NotesLibraryStore";
import ProjectStore from "../features/projects/ProjectStore";
import ActivityStore from "../features/profile/ActivityStore";
import ProfileStore from "../features/preferences/ProfileStore";
import ExecPolicyStore from "../features/execPolicy/ExecPolicyStore";
import SubagentPreferencesStore from "../features/subagents/SubagentPreferencesStore";
import AssistantPreferencesStore from "../features/assistant/AssistantPreferencesStore";
import VoiceStore from "../features/voice/VoiceStore";
import BrowserSettingsStore from "../features/browser/BrowserSettingsStore";
import BrowserSitesStore from "../features/browser/BrowserSitesStore";
import BrowserDownloadsStore from "../features/browser/BrowserDownloadsStore";
import BrowserLibraryStore from "../features/browser/BrowserLibraryStore";
import BrowserExtensionsStore from "../features/browser/BrowserExtensionsStore";

export interface RootStoreEnvironment {
  readonly ipc: IpcClient<Contract>;
  readonly events: EventRouter;
}

export class RootStore {
  private readonly disposeFeatureSwitch: IReactionDisposer;
  readonly ui: UiStore;
  readonly workshop = new WorkshopStore();
  readonly viewer: ViewerStore;
  readonly secrets: SecretStore;
  readonly providers: ProviderStore;
  readonly accounts: AccountStore;
  readonly vectorStores: VectorStoreStore;
  readonly gallery: GalleryStore;
  readonly chat: ChatStore;
  readonly tasks: TaskStore;
  readonly downloads: DownloadStore;
  readonly runs: RunHistoryStore;
  readonly connections: ConnectionStore;
  readonly plugins: PluginStore;
  readonly tools: ToolStore;
  readonly toolchain: ToolchainStore;
  readonly skills: SkillStore;
  readonly permissions: PermissionsStore;
  readonly devicePermissions: DevicePermissionsStore;
  readonly storage: StorageStore;
  readonly appSettings: AppSettingsStore;
  readonly memory: MemoryStore;
  readonly notesLibrary: NotesLibraryStore;
  readonly archive: ArchiveStore;
  readonly projects: ProjectStore;
  readonly activity: ActivityStore;
  readonly profile: ProfileStore;
  readonly execPolicy: ExecPolicyStore;
  readonly subagents: SubagentPreferencesStore;
  readonly assistant: AssistantPreferencesStore;
  readonly voice: VoiceStore;
  readonly browserSettings: BrowserSettingsStore;
  readonly browserSites: BrowserSitesStore;
  readonly browserDownloads: BrowserDownloadsStore;
  readonly browserLibrary: BrowserLibraryStore;
  readonly browserExtensions: BrowserExtensionsStore;

  constructor(private readonly environment: RootStoreEnvironment) {
    this.ui = new UiStore(environment.ipc);
    this.secrets = new SecretStore(environment.ipc);
    this.providers = new ProviderStore(environment.ipc);
    this.accounts = new AccountStore(environment);
    this.vectorStores = new VectorStoreStore(environment.ipc, environment.events);
    this.gallery = new GalleryStore(environment.ipc);
    this.chat = new ChatStore(environment.ipc, environment.events);
    this.viewer = new ViewerStore(environment.ipc, {
      attachSelection: (selection) => this.chat.attachSelection(selection),
    });
    this.tasks = new TaskStore(environment.ipc, environment.events);
    this.downloads = new DownloadStore(environment.ipc, environment.events);
    this.runs = new RunHistoryStore(environment.ipc);
    this.connections = new ConnectionStore(environment.ipc);
    this.plugins = new PluginStore(environment.ipc, environment.events);
    this.tools = new ToolStore(environment.ipc);
    this.toolchain = new ToolchainStore(environment.ipc, environment.events);
    this.skills = new SkillStore(environment.ipc);
    this.permissions = new PermissionsStore(environment.ipc);
    this.devicePermissions = new DevicePermissionsStore(environment.ipc);
    this.storage = new StorageStore(environment.ipc);
    this.appSettings = new AppSettingsStore(environment.ipc);
    this.chat.useMemorySwitch(
      () => this.appSettings.values["memory.enabled"] && this.appSettings.values["memory.model"],
    );
    this.memory = new MemoryStore(environment.ipc);
    this.notesLibrary = new NotesLibraryStore(
      environment.ipc,
      () => void this.chat.notes.refresh(),
    );
    this.archive = new ArchiveStore(environment.ipc, {
      onRestored: (conversation) => this.chat.applyConversation(conversation),
      onRemoved: (id) => this.chat.forgetConversation(id),
    });
    this.projects = new ProjectStore(environment.ipc, {
      onRemoved: () => void this.chat.reloadConversations(),
      onFolderChanged: () => void this.chat.reloadConversations(),
    });
    this.chat.useProjects(() => this.projects.items);
    this.activity = new ActivityStore(environment.ipc);
    this.profile = new ProfileStore(environment.ipc);
    this.execPolicy = new ExecPolicyStore(environment.ipc);
    this.subagents = new SubagentPreferencesStore(environment.ipc);
    this.assistant = new AssistantPreferencesStore(environment.ipc);
    this.voice = new VoiceStore(environment.ipc);
    this.browserSettings = new BrowserSettingsStore(environment.ipc);
    this.browserSites = new BrowserSitesStore(environment.ipc);
    this.browserDownloads = new BrowserDownloadsStore(environment.ipc);
    this.browserLibrary = new BrowserLibraryStore(environment.ipc);
    this.browserExtensions = new BrowserExtensionsStore(environment.ipc);
    this.chat.useCommandSwitch((command) =>
      command === "browser-use"
        ? this.browserSettings.enabled
        : command !== "computer-use" || this.appSettings.values["computer.enabled"],
    );
    this.disposeFeatureSwitch = reaction(
      () => [
        this.browserSettings.enabled,
        this.browserSettings.saving,
        this.browserSettings.loaded,
        this.appSettings.values["computer.enabled"],
        this.appSettings.pending["computer.enabled"],
        this.appSettings.loaded,
      ],
      () => {
        if (
          !this.browserSettings.saving &&
          this.appSettings.pending["computer.enabled"] === undefined
        )
          void this.chat.refreshCommands();
      },
    );
    makeAutoObservable<RootStore, "environment" | "disposeFeatureSwitch">(
      this,
      {
        environment: false,
        disposeFeatureSwitch: false,
        ui: false,
        workshop: false,
        viewer: false,
        secrets: false,
        providers: false,
        accounts: false,
        vectorStores: false,
        gallery: false,
        chat: false,
        tasks: false,
        downloads: false,
        runs: false,
        connections: false,
        plugins: false,
        tools: false,
        toolchain: false,
        skills: false,
        permissions: false,
        devicePermissions: false,
        appSettings: false,
        memory: false,
        notesLibrary: false,
        archive: false,
        projects: false,
        profile: false,
        execPolicy: false,
        subagents: false,
        assistant: false,
        voice: false,
      },
      { autoBind: true },
    );
  }

  get ipc(): IpcClient<Contract> {
    return this.environment.ipc;
  }

  get events(): EventRouter {
    return this.environment.events;
  }

  async boot(): Promise<void> {
    await Promise.all([this.ui.restore(), this.viewer.restore()]);
  }

  dispose(): void {
    this.disposeFeatureSwitch();
    this.workshop.close();
    this.viewer.dispose();
    this.accounts.dispose();
    this.vectorStores.dispose();
    this.gallery.dispose();
    this.chat.dispose();
    this.tasks.dispose();
    this.downloads.dispose();
    this.runs.dispose();
    this.connections.dispose();
    this.plugins.dispose();
    this.tools.dispose();
    this.toolchain.dispose();
    this.skills.dispose();
    this.permissions.dispose();
    this.memory.dispose();
    this.notesLibrary.dispose();
    this.projects.dispose();
    this.environment.events.dispose();
  }
}

export function createRootStore(environment: RootStoreEnvironment): RootStore {
  return new RootStore(environment);
}
