use std::sync::Arc;

use async_trait::async_trait;
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use zvs_contract::{
    AccountFamily, AccountLinkInput, AppError, AppErrorCode, AssistantPreferencesDto,
    BindFolderInput, BranchConversationInput, ChatAnswerInput, ChatAttachInput, ChatCompactInput,
    ChatContextInput, ChatGoalInput, ChatQueueAddInput, ChatQueueEditInput, ChatQueueInput,
    ChatQueueRemoveInput, ChatSendInput, ChatSkipInput, CliOpenInput, ConversationRef,
    CreateConversationInput, CreateMcpServerInput, ExecPolicyDto, GetConversationInput, HostEvent,
    NoteReadInput, NoteRef, PinConversationInput, ProviderListFilter, RenameConversationInput,
    RunIdInput, SkillRef, Validate,
};

use crate::artifacts::ArtifactStore;
use crate::background::{BackgroundShellOptions, BackgroundShells, register_background_nodes};
use crate::browser::BrowserLifecycle;
use crate::commands::{CommandToolOptions, register_command_nodes};
use crate::data::{PrepareOptions, prepare_database};
use crate::drivers::ai::HttpClient;
use crate::drivers::ai::registry::{
    DatabaseAccounts, DatabaseProviders, ProviderRegistry, ProviderRegistryOptions,
};
use crate::drivers::ai::transport::{
    AccountToken, SessionGateway, SessionRequest, SessionResponse,
};
use crate::files::{FileToolOptions, VirtualRoots, register_file_nodes};
use crate::kernel::{KernelServices, NodeRegistry, register_core_nodes};
use crate::platform::clock::{SharedClock, SystemClock};
use crate::platform::events::{EventBus, EventSink};
use crate::platform::external::{open_in_system_browser, system_url_opener};
use crate::platform::ids::system_ids;
use crate::platform::logger::{ExtendedLogger, FileLogger, LogLevel, LoggerOptions, silent_logger};
use crate::platform::paths::StudioLayout;
use crate::policy::{ExecPolicyOptions, ExecPolicyService};
use crate::services::accounts::{AccountBrowser, AccountServiceOptions};
use crate::services::crypto::{CryptoService, os_backend};
use crate::services::shared_credentials::SharedCredentials;
use crate::services::{
    AccountService, AssistantService, ChatService, ChatServiceOptions, McpService,
    McpServiceOptions, ProviderService, ProviderServiceOptions, RunService, RunServiceOptions,
    SecretService, SettingService, SubagentService,
};
use crate::skills::{
    SkillLibrary, SkillLibraryOptions, SkillService, SkillServiceOptions, register_skill_nodes,
};
use crate::tools::{ToolRegistry, ToolRegistryOptions, register_kernel_tools};
use crate::workspace::{FolderAccessService, ForbiddenFolders};

pub const DESKTOP_REQUIRED: &str = "Требуется подключение к AI Studio Desktop";
pub const LOCAL_BOOT_FAILED: &str = "Не удалось запустить AI Studio CLI";

fn desktop_required() -> AppError {
    AppError::new(AppErrorCode::ProviderUnreachable, DESKTOP_REQUIRED)
}

struct SystemBrowser;

#[async_trait]
impl AccountBrowser for SystemBrowser {
    async fn open_tab(&self, url: &str) -> Result<(), AppError> {
        open_in_system_browser(url)
    }
}

struct DesktopSession;

#[async_trait]
impl SessionGateway for DesktopSession {
    fn partition(&self) -> &str {
        "desktop"
    }

    fn user_agent(&self) -> String {
        String::new()
    }

    fn account_token(&self, _url: &str) -> Option<AccountToken> {
        None
    }

    async fn fetch(
        &self,
        _url: &str,
        _request: SessionRequest,
        _cancel: &CancellationToken,
    ) -> Result<SessionResponse, AppError> {
        Err(desktop_required())
    }
}

struct ConsoleEvents(mpsc::UnboundedSender<HostEvent>);

impl EventSink for ConsoleEvents {
    fn deliver(&self, event: &HostEvent) -> Result<(), String> {
        let _ = self.0.send(event.clone());
        Ok(())
    }
}

pub struct LocalHost {
    accounts: AccountService,
    providers: ProviderService,
    runs: RunService,
    chat: ChatService,
    artifacts: ArtifactStore,
    folders: FolderAccessService,
    policy: ExecPolicyService,
    assistant: AssistantService,
    mcp: McpService,
    skills: SkillService,
    notes: crate::notes::Notes,
    shells: BackgroundShells,
}

impl LocalHost {
    pub fn open(
        layout: &StudioLayout,
        vectors: Option<Arc<dyn crate::kernel::VectorSearch>>,
    ) -> Result<(Arc<Self>, mpsc::UnboundedReceiver<HostEvent>), AppError> {
        let clock: SharedClock = Arc::new(SystemClock);
        let logger = FileLogger::open(LoggerOptions::new(
            layout.cli.join("logs"),
            LogLevel::Info,
            clock.clone(),
        ))
        .map(|logger| Arc::new(logger) as crate::platform::logger::SharedLogger)
        .unwrap_or_else(|_| silent_logger());
        let (mut database, _) = prepare_database(&PrepareOptions {
            file: &layout.cli.join("data/studio.db"),
            backups_dir: &layout.cli.join("backups"),
            logger: logger.clone(),
            clock: clock.clone(),
        })
        .map_err(|cause| {
            AppError::new(AppErrorCode::DbError, LOCAL_BOOT_FAILED)
                .with_detail("reason", cause.message)
        })?;
        let dialogs = layout.cli.join("data/conversations");
        let desktop_dialogs = layout.desktop.join("data/conversations");
        database
            .enable_shared_dialog_history(
                dialogs.clone(),
                desktop_dialogs.clone(),
                layout.shared.metadata.join("dialog-locks"),
            )
            .map_err(|cause| {
                AppError::new(AppErrorCode::DbError, LOCAL_BOOT_FAILED)
                    .with_detail("reason", cause.to_string())
            })?;
        let database = Arc::new(database);
        let (send, events_rx) = mpsc::unbounded_channel();
        let events = EventBus::default();
        events.attach(Arc::new(ConsoleEvents(send)));

        let crypto = Arc::new(CryptoService::new(os_backend()));
        let credentials = Arc::new(SharedCredentials::new(&layout.shared, crypto.clone()));
        let secrets = Arc::new(SecretService::new(
            database.clone(),
            crypto,
            clock.clone(),
            logger.clone(),
        ));
        let http = HttpClient::new()?;
        let mut drivers = ProviderRegistryOptions::new(
            Arc::new(DatabaseProviders::new(database.clone())),
            secrets.clone(),
            http.clone(),
        );
        drivers.accounts = Arc::new(
            DatabaseAccounts::new(database.clone(), None, secrets.clone(), logger.clone())
                .with_openai_secrets(credentials.clone()),
        );
        drivers.logger = logger.clone();
        drivers.extended_logger = Some(ExtendedLogger::new(logger.clone(), {
            let settings = SettingService::new(database.clone(), clock.clone());
            move || settings.extended_diagnostics_enabled()
        }));
        let drivers = Arc::new(ProviderRegistry::new(drivers));
        let providers = ProviderService::new(ProviderServiceOptions::new(
            database.clone(),
            drivers.clone(),
            secrets.clone(),
            logger.clone(),
            clock.clone(),
        ));
        let runtime = tokio::runtime::Handle::current();
        let accounts = AccountService::new(AccountServiceOptions {
            clock: clock.clone(),
            logger: logger.clone(),
            runtime: Some(runtime.clone()),
            shared_credentials: Some(credentials),
            ..AccountServiceOptions::new(
                database.clone(),
                secrets.clone(),
                Arc::new(|_| Arc::new(DesktopSession)),
                Arc::new(SystemBrowser),
                BrowserLifecycle::new(),
                events.clone(),
                Arc::new(events.clone()),
            )
        });

        let nodes = Arc::new(NodeRegistry::new());
        register_core_nodes(&nodes)?;
        let tools = ToolRegistry::new(ToolRegistryOptions {
            clock: clock.clone(),
            logger: logger.clone(),
            ..ToolRegistryOptions::new(database.clone())
        });
        let artifacts = ArtifactStore::new(dialogs.clone()).with_peer_dialogs(desktop_dialogs);
        let scopes = super::scopes::CliScopes::new(
            artifacts.folders().clone(),
            Some(layout.cli.join("config.toml")),
            layout.shared.metadata.join("dialog-access.toml"),
        );
        let policy = ExecPolicyService::new(ExecPolicyOptions {
            cli_scopes: Some(scopes.clone()),
            packs: Some(layout.cli.join("data/policies")),
            keys: Some(Arc::new(crate::policy::SealedPackKeys::new(
                SettingService::new(database.clone(), clock.clone()),
                secrets.clone(),
            ))),
            ..ExecPolicyOptions::new(database.clone(), clock.clone())
        });
        let runs = RunService::new(RunServiceOptions {
            services: KernelServices {
                providers: Some(drivers.clone()),
                vector_stores: vectors,
                policy: Some(Arc::new(policy.clone())),
                ..KernelServices::default()
            },
            clock: clock.clone(),
            logger: logger.clone(),
            runtime: Some(runtime.clone()),
            tools: Some(tools.clone()),
            ..RunServiceOptions::new(database.clone(), events.clone(), nodes.clone())
        })?;
        let folders = FolderAccessService::new(
            database.clone(),
            runs.approvals(),
            ForbiddenFolders::from_environment(&[
                layout.cli.clone(),
                layout.desktop.clone(),
                layout.shared.root.clone(),
            ]),
            clock.clone(),
        );

        let settings = SettingService::new(database.clone(), clock.clone());
        settings.set(
            crate::services::memory::MEMORY_ENABLED_KEY,
            &Value::Bool(false),
        )?;
        let library = SkillLibrary::new(SkillLibraryOptions {
            clock: clock.clone(),
            logger: logger.clone(),
            ..SkillLibraryOptions::new(database.clone(), layout.shared.skills.clone())
        });
        let library = library.excluding(&["browser-use", "computer-use"]);
        let skills = SkillService::new(SkillServiceOptions {
            drivers: Some(drivers.clone()),
            settings: Some(settings),
            logger: logger.clone(),
            ..SkillServiceOptions::new(library.clone(), database.clone())
        });
        skills.list()?;
        register_skill_nodes(&nodes, &library)?;
        let roots = VirtualRoots::new(Some(artifacts.clone()), Some(library));
        register_file_nodes(
            &nodes,
            &folders,
            FileToolOptions {
                roots: roots.clone(),
                ..FileToolOptions::new(dialogs.clone())
            },
        )?;
        let shells = BackgroundShells::new(BackgroundShellOptions::new(events, clock.clone()));
        register_background_nodes(&nodes, &shells)?;
        register_command_nodes(
            &nodes,
            &folders,
            CommandToolOptions {
                roots,
                shells: Some(shells.clone()),
                ..CommandToolOptions::new(None, layout.cli.join("data/code-runs"))
            },
        )?;
        register_kernel_tools(&nodes, &tools)?;
        let mcp = McpService::new(McpServiceOptions {
            clock: clock.clone(),
            logger: logger.clone(),
            runtime: Some(runtime),
            opener: Some(system_url_opener()),
            ..McpServiceOptions::new(
                database.clone(),
                tools.clone(),
                nodes.clone(),
                secrets,
                http.client().clone(),
            )
        });
        let subagents = SubagentService::new(database.clone(), clock.clone())
            .with_drivers(drivers)
            .with_logger(logger.clone());
        let assistant =
            AssistantService::new(database.clone(), clock.clone()).with_logger(logger.clone());
        let notes =
            crate::notes::Notes::new(artifacts.folders().clone(), clock.clone(), system_ids());
        let chat = ChatService::new(ChatServiceOptions {
            cli_scopes: Some(scopes),
            notes: Some(notes.clone()),
            images: Some(crate::images::ImageLoader::new(artifacts.clone())),
            tools: Some(tools),
            skills: Some(Arc::new(skills.clone())),
            mcp: Some(Arc::new(mcp.clone())),
            folders: Some(folders.clone()),
            shells: Some(shells.clone()),
            subagents: Some(subagents),
            assistant: Some(assistant.clone()),
            clock,
            logger,
            ..ChatServiceOptions::new(database, runs.clone(), nodes)
        })?;

        Ok((
            Arc::new(Self {
                accounts,
                providers,
                runs,
                chat,
                artifacts,
                folders,
                policy,
                assistant,
                mcp,
                skills,
                notes,
                shells,
            }),
            events_rx,
        ))
    }

    pub async fn dispose(&self) {
        self.runs.dispose().await;
        self.shells.dispose().await;
        self.mcp.dispose().await;
        self.accounts.dispose().await;
        self.providers.dispose().await;
    }

    pub async fn call(&self, channel: &str, payload: Value) -> Result<Value, AppError> {
        macro_rules! route {
            ($kind:ty, |$input:ident| $result:expr) => {{
                let $input = input::<$kind>(payload)?;
                output($result)
            }};
        }

        match channel {
            "cli.open" => route!(CliOpenInput, |input| super::open_folder(
                &self.folders,
                &input
            )),
            "cli.accounts.link" => route!(AccountLinkInput, |input| {
                match input.adapter {
                    AccountFamily::Openai | AccountFamily::Copilot => {
                        super::link_provider(&self.accounts, &self.providers, input.adapter).await
                    }
                    _ => Err(desktop_required()),
                }
            }),
            "cli.accounts.cancelLink" => route!(AccountLinkInput, |input| Ok(self
                .accounts
                .cancel_link(input.adapter))),
            "providers.list" => route!(ProviderListFilter, |input| {
                for account in self.accounts.adopt_shared_openai()? {
                    let _ = super::configure_account_provider(&self.providers, &account).await;
                }
                self.providers.list(&input)
            }),
            "providers.get" => route!(zvs_contract::ProvidersGetInput, |input| self
                .providers
                .get(&input.id.to_string(), input.selected_only.unwrap_or(false))),
            "providers.usage" => route!(zvs_contract::ProviderRef, |input| self
                .providers
                .usage(&input.id.to_string())
                .await),
            "execPolicy.get" => output(self.policy.get()),
            "execPolicy.set" => route!(ExecPolicyDto, |input| self.policy.set(&input)),
            "execPolicy.allowRule" => route!(zvs_contract::AllowRuleInput, |input| {
                crate::ipc::exec_policy::allow_reviewed_rule(
                    &self.runs,
                    &self.folders,
                    &self.policy,
                    &input,
                )
            }),
            "assistant.get" => output(self.assistant.get()),
            "assistant.set" => route!(AssistantPreferencesDto, |input| self.assistant.set(&input)),
            "chat.conversations.list" => output(self.chat.list()),
            "chat.conversations.get" => {
                route!(GetConversationInput, |input| self.chat.get_page(&input))
            }
            "chat.conversations.create" => {
                route!(CreateConversationInput, |input| self.chat.create(&input))
            }
            "chat.conversations.rename" => route!(RenameConversationInput, |input| self
                .chat
                .rename(&input.id, input.title())),
            "chat.conversations.pin" => route!(PinConversationInput, |input| self
                .chat
                .pin(&input.id, input.pinned)),
            "chat.conversations.branch" => route!(BranchConversationInput, |input| self
                .chat
                .branch_with_files(&input.id, &input.message_id, Some(&self.artifacts))),
            "chat.bindFolder" => route!(BindFolderInput, |input| self.chat.bind_folder(&input)),
            "chat.send" => route!(ChatSendInput, |input| self.chat.send(&input)),
            "chat.cancel" => route!(RunIdInput, |input| self.chat.cancel(&input.id).await),
            "chat.context" => route!(ChatContextInput, |input| self.chat.context(&input).await),
            "chat.activity" => output(self.chat.activity()),
            "chat.attach" => route!(ChatAttachInput, |input| self
                .chat
                .attach(&input.conversation_id)),
            "chat.compact" => route!(ChatCompactInput, |input| self.chat.compact(&input)),
            "chat.goal.stop" => route!(ChatGoalInput, |input| self
                .chat
                .stop_goal(&input.conversation_id)
                .await),
            "chat.goal.continue" => route!(ChatGoalInput, |input| self
                .chat
                .continue_goal(&input.conversation_id)),
            "chat.queue.list" => route!(ChatQueueInput, |input| self.chat.queue(&input)),
            "chat.queue.add" => route!(ChatQueueAddInput, |input| self.chat.queue_add(&input)),
            "chat.queue.edit" => route!(ChatQueueEditInput, |input| self.chat.queue_edit(&input)),
            "chat.queue.remove" => {
                route!(ChatQueueRemoveInput, |input| self.chat.queue_remove(&input))
            }
            "chat.queue.flush" => route!(ChatQueueInput, |input| self.chat.queue_flush(&input)),
            "chat.answer" => route!(ChatAnswerInput, |input| self.runs.questions().answer(
                &input.id.to_string(),
                &input.request_id,
                &input.answers
            )),
            "chat.skip" => route!(ChatSkipInput, |input| self
                .runs
                .questions()
                .skip(&input.id.to_string(), &input.request_id)),
            "runs.approve" => route!(zvs_contract::RunsApproveInput, |input| self.runs.approve(
                &input.id,
                &input.approval_id,
                input.always()
            )),
            "runs.deny" => route!(zvs_contract::RunsDenyInput, |input| self
                .runs
                .deny(&input.id, &input.approval_id)),
            "folders.answer" => route!(zvs_contract::AnswerFolderRequestInput, |input| self
                .folders
                .answer_as(&input.id, &input.approval_id, input.answer, "user")),
            "cli.subagents.cancel" => route!(zvs_contract::CliSubagentCancelInput, |input| {
                super::stop_subagent(&self.runs, &self.chat, &input.run_id).await
            }),
            "cli.images.import" => route!(zvs_contract::CliImageImportInput, |input| {
                super::import_chat_images(&self.chat, &self.artifacts, input).await
            }),
            "mcp.list" => output(self.mcp.list()),
            "mcp.get" => route!(zvs_contract::McpServerRef, |input| self
                .mcp
                .get(&input.id.to_string())),
            "cli.mcp.create" => route!(CreateMcpServerInput, |input| self
                .mcp
                .create_with_protected_parameters(&input)),
            "mcp.start" => route!(zvs_contract::McpServerRef, |input| {
                let id = input.id.to_string();
                self.mcp.start(&id).await?;
                self.mcp.server(&id)
            }),
            "mcp.stop" => route!(zvs_contract::McpServerRef, |input| {
                let id = input.id.to_string();
                self.mcp.stop(&id).await;
                self.mcp.server(&id)
            }),
            "mcp.signIn" => route!(zvs_contract::McpServerRef, |input| self
                .mcp
                .sign_in(&input.id.to_string())
                .await),
            "mcp.cancelSignIn" => route!(zvs_contract::McpServerRef, |input| self
                .mcp
                .cancel_sign_in(&input.id.to_string())),
            "skills.list" => output(self.skills.list()),
            "skills.get" => route!(SkillRef, |input| self.skills.get(&input.id)),
            "skills.setEnabled" => route!(zvs_contract::SetSkillEnabledInput, |input| self
                .skills
                .set_enabled(&input.id, input.enabled)),
            "notes.list" => route!(ConversationRef, |input| {
                self.chat.get(&input.id)?;
                Ok(self.notes.list(&input.id))
            }),
            "notes.read" => route!(NoteReadInput, |input| self.notes.read(&input)),
            "notes.remove" => route!(NoteRef, |input| self.notes.remove(&input)),
            "shells.list" => route!(zvs_contract::ShellsListInput, |input| Ok(self
                .shells
                .list(&input.owner_id))),
            "shells.output" => route!(zvs_contract::ShellsOutputInput, |input| self.shells.output(
                None,
                &input.id,
                input.since_seq
            )),
            "shells.kill" => route!(zvs_contract::ShellRef, |input| self
                .shells
                .kill(None, &input.id)
                .await),
            "vectorStores.list" | "chat.conversations.updateStores" => Err(desktop_required()),
            _ => Err(AppError::new(
                AppErrorCode::NotFound,
                crate::ipc::INTERNAL_MESSAGE,
            )),
        }
    }
}

fn input<T: DeserializeOwned + Validate>(payload: Value) -> Result<T, AppError> {
    let input: T = serde_json::from_value(payload)
        .map_err(|_| AppError::new(AppErrorCode::ValidationFailed, crate::ipc::INTERNAL_MESSAGE))?;
    input.validate()?;
    Ok(input)
}

fn output<T: Serialize>(result: Result<T, AppError>) -> Result<Value, AppError> {
    serde_json::to_value(result?)
        .map_err(|_| AppError::new(AppErrorCode::Unknown, crate::ipc::INTERNAL_MESSAGE))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[tokio::test]
    async fn local_host_opens_a_working_folder_and_protects_mcp_values_without_desktop() {
        let root = crate::testing::temporary_directory("standalone-cli");
        let layout = StudioLayout::resolve(root.path(), false);
        let workspace = crate::testing::temporary_directory("standalone-workspace");
        crate::boot::shared::initialize(&layout).unwrap();
        let (host, _) = LocalHost::open(&layout, None).unwrap();
        let opened = host
            .call(
                "cli.open",
                json!({ "cwd": workspace.path(), "grantAlways": true }),
            )
            .await
            .unwrap();
        assert_eq!(opened["access"], "granted");
        assert!(!layout.desktop.exists());
        assert_eq!(
            host.call("chat.conversations.list", Value::Null)
                .await
                .unwrap(),
            json!([])
        );

        #[cfg(windows)]
        {
            let created = host.call("cli.mcp.create", json!({
                "name": "Fixture",
                "transport": "stdio",
                "command": "fixture",
                "env": { "FIXTURE_TOKEN": { "kind": "literal", "value": "a test credential" } },
            })).await.unwrap();
            assert_eq!(created["env"]["FIXTURE_TOKEN"]["kind"], "secret");
            assert!(created["env"]["FIXTURE_TOKEN"].get("value").is_none());
            assert_eq!(
                host.call("mcp.list", Value::Null).await.unwrap()[0]["id"],
                created["id"]
            );
        }
        let error = host
            .call("cli.accounts.link", json!({ "adapter": "qwen-web" }))
            .await
            .unwrap_err();
        assert_eq!(error.message, DESKTOP_REQUIRED);
        host.dispose().await;
    }
    #[tokio::test]
    async fn a_local_provider_streams_and_the_dialog_resumes_after_reopen() {
        use crate::drivers::ai::mock::{MockServer, Reply};
        use zvs_contract::{HostEventDraft, RunOutcomeStatus};

        let root = crate::testing::temporary_directory("cli-local-chat");
        let layout = StudioLayout::resolve(root.path(), false);
        crate::boot::shared::initialize(&layout).unwrap();
        let server = MockServer::start().await;
        server.reply(
            "/v1/models",
            Reply::json(json!({
                "data": [{"id": "fixture-chat", "object": "model"}]
            })),
        );
        server.reply("/v1/chat/completions", Reply::chunks([
            "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"Local response\"}}]}\n\n",
            "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n",
            "data: [DONE]\n\n",
        ]));
        let (host, mut events) = LocalHost::open(&layout, None).unwrap();
        let provider = host
            .providers
            .create(
                &serde_json::from_value(json!({
                    "kind": "openai-compatible", "name": "Fixture",
                    "baseUrl": server.url("/v1"), "capabilities": ["text"],
                }))
                .unwrap(),
            )
            .unwrap()
            .summary
            .id;
        let probe = host
            .providers
            .probe(
                crate::services::ProbeInput::Saved(provider.to_string()),
                None,
            )
            .await
            .unwrap();
        assert!(probe.outcome.succeeded());
        let dialog = host
            .call(
                "chat.conversations.create",
                json!({
                    "providerId": provider, "modelId": "fixture-chat"
                }),
            )
            .await
            .unwrap();
        let id = dialog["id"].clone();
        let run = host
            .call("chat.send", json!({"conversationId": id, "text": "Hello"}))
            .await
            .unwrap();
        tokio::time::timeout(std::time::Duration::from_secs(15), async {
            let mut streamed = false;
            while let Some(event) = events.recv().await {
                if json!(event.stream_id) != run["streamId"] {
                    continue;
                }
                match event.body {
                    HostEventDraft::Token { delta, .. } => {
                        streamed |= delta.contains("Local response")
                    }
                    HostEventDraft::End { outcome } => {
                        assert_eq!(outcome.status, RunOutcomeStatus::Ok, "{outcome:?}");
                        assert!(streamed);
                        return;
                    }
                    _ => {}
                }
            }
            panic!("local event stream ended without a run outcome");
        })
        .await
        .expect("local turn completed");
        host.dispose().await;
        drop(host);

        let (reopened, _) = LocalHost::open(&layout, None).unwrap();
        let detail = reopened
            .call("chat.conversations.get", json!({ "id": id }))
            .await
            .unwrap();
        assert_eq!(detail["messages"][0]["content"], "Hello");
        assert_eq!(detail["messages"][1]["content"], "Local response");
        assert!(!layout.desktop.exists());
        reopened.dispose().await;
    }
}
