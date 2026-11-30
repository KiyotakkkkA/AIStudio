pub mod connection;
pub mod connections;
pub mod gate;
pub mod installer;
pub mod local;
pub mod notices;
pub mod path_list;
pub mod preferences;
pub mod scopes;
pub mod theme;

use std::path::Path;

use serde_json::json;
use zvs_contract::{
    AppError, AppErrorCode, CLI_COMMAND, CliInstallDto, CliOpenInput, CliSessionDto,
    ConversationId, CreateMcpServerInput, McpServerDto, RunId, RunKind, WorkingFolderAccess,
};

pub use connection::{CliDispatch, serve};
pub use connections::{
    CLI_CONNECTION_CLOSED, CLI_CONNECTION_MISSING, CLI_CONSENT_DECLINED, CLI_CONSENT_EXPIRED,
    CLI_CONSENT_MISSING, CLI_CONSENT_TIMEOUT, CLI_STUDIO_REQUIRED, CliClient, CliConnections,
    NoticeSender,
};
pub use gate::CLI_DIALOG_REFUSED;
pub use installer::{CliInstallState, CliInstaller, NoCliInstaller, SharedCliInstaller};
pub use notices::CliNotices;
pub use path_list::{path_contains, path_with, path_without};
pub use preferences::{CLI_PREFERENCES_SAVE_FAILED, CliPreferencesFile};
pub use theme::{CLI_THEME_SAVE_FAILED, CliThemeFile};

use crate::platform::shell::TRAY_SETTING_KEY;
use crate::services::Services;
use crate::workspace::folder_access;

pub const CLI_INSTALL_FAILED: &str = "Не удалось установить консольную версию";
pub const CLI_UNINSTALL_FAILED: &str = "Не удалось удалить консольную версию";
pub const CLI_NOT_BUNDLED: &str = "Консольная версия не входит в эту сборку";
pub const CLI_CONNECT_FAILED: &str = "Не удалось подключить провайдера";
pub const CLI_MCP_SECRET_REFUSED: &str = "Секреты недоступны консольной версии. Укажите значение напрямую или добавьте сервер в приложении";
pub const CLI_NOT_A_SUBAGENT: &str = "Запуск не является субагентом диалога";

pub const fn account_label(family: zvs_contract::AccountFamily) -> &'static str {
    use zvs_contract::AccountFamily;
    match family {
        AccountFamily::Openai => "OpenAI",
        AccountFamily::Copilot => "GitHub Copilot",
        AccountFamily::QwenWeb => "Qwen",
        AccountFamily::ZaiWeb => "Z.ai",
    }
}

const fn account_base_url(family: zvs_contract::AccountFamily) -> &'static str {
    use zvs_contract::AccountFamily;
    match family {
        AccountFamily::Openai => zvs_openai::API_BASE,
        AccountFamily::Copilot => zvs_copilot::BASE_URL,
        AccountFamily::QwenWeb => zvs_qwen_web::protocol::API_BASE,
        AccountFamily::ZaiWeb => zvs_zai_web::protocol::API_BASE,
    }
}

const fn account_adapter(family: zvs_contract::AccountFamily) -> zvs_contract::AdapterFamily {
    use zvs_contract::{AccountFamily, AdapterFamily};
    match family {
        AccountFamily::Openai => AdapterFamily::Openai,
        AccountFamily::Copilot => AdapterFamily::Copilot,
        AccountFamily::QwenWeb => AdapterFamily::QwenWeb,
        AccountFamily::ZaiWeb => AdapterFamily::ZaiWeb,
    }
}

fn account_provider_name(account: &zvs_contract::AccountDto) -> String {
    let vendor = account_label(account.adapter);
    if account.adapter != zvs_contract::AccountFamily::Openai {
        return vendor.to_owned();
    }
    let title = account
        .display_name
        .as_deref()
        .or(account.email_masked.as_deref())
        .filter(|named| !named.is_empty())
        .unwrap_or(vendor);
    format!("{vendor} · {title}").chars().take(128).collect()
}

pub fn connect_failed(family: zvs_contract::AccountFamily) -> AppError {
    AppError::new(
        AppErrorCode::ProviderUnreachable,
        format!("{CLI_CONNECT_FAILED}: {}", account_label(family)),
    )
}

pub async fn link_account(
    services: &Services,
    family: zvs_contract::AccountFamily,
) -> Result<zvs_contract::AccountLinkResult, AppError> {
    link_provider(&services.accounts, &services.providers, family).await
}

async fn link_provider(
    accounts: &crate::services::AccountService,
    providers: &crate::services::ProviderService,
    family: zvs_contract::AccountFamily,
) -> Result<zvs_contract::AccountLinkResult, AppError> {
    use zvs_contract::AccountLinkResult;
    let result = accounts.link(family).await?;
    if let AccountLinkResult::Linked { account, .. } = &result {
        configure_account_provider(providers, account).await?;
    }
    Ok(result)
}

async fn configure_account_provider(
    providers: &crate::services::ProviderService,
    account: &zvs_contract::AccountDto,
) -> Result<(), AppError> {
    use zvs_contract::{
        AuthMode, CreateProviderInput, ProviderCapability, ProviderConnectionInput, ProviderKind,
        ProviderListFilter,
    };
    let family = account.adapter;
    let summaries = providers.list(&ProviderListFilter::default())?;
    let mut existing = None;
    for summary in summaries
        .into_iter()
        .filter(|provider| provider.adapter.account_family() == Some(family))
    {
        let provider = providers.get(&summary.id.to_string(), false)?;
        if provider.account_id == Some(account.id) {
            existing = Some(provider);
            break;
        }
    }
    let provider = match existing {
        Some(provider) if !provider.summary.enabled => {
            providers.update(&zvs_contract::UpdateProviderInput {
                enabled: Some(true),
                ..zvs_contract::UpdateProviderInput::new(provider.summary.id)
            })?
        }
        Some(provider) => provider,
        None => providers.create(&CreateProviderInput {
            name: account_provider_name(account),
            enabled: Some(true),
            connection: ProviderConnectionInput {
                kind: ProviderKind::OpenaiCompatible,
                adapter: Some(account_adapter(family)),
                auth_mode: Some(AuthMode::Account),
                base_url: account_base_url(family).to_owned(),
                secret_id: None,
                account_id: Some(Some(account.id)),
                capabilities: vec![ProviderCapability::Text],
                settings: None,
            },
        })?,
    };
    let probe = providers
        .probe(
            crate::services::ProbeInput::Saved(provider.summary.id.to_string()),
            None,
        )
        .await?;
    if !probe.outcome.succeeded() {
        return Err(connect_failed(family));
    }
    Ok(())
}

pub fn create_mcp_server(
    services: &Services,
    input: &CreateMcpServerInput,
) -> Result<McpServerDto, AppError> {
    let refers_to_secret = input
        .env
        .iter()
        .flatten()
        .chain(input.headers.iter().flatten())
        .any(|(_, value)| value.secret_id().is_some());
    if refers_to_secret {
        return Err(AppError::new(
            AppErrorCode::PermissionDenied,
            CLI_MCP_SECRET_REFUSED,
        ));
    }
    services.mcp.create(input)
}

pub async fn cancel_subagent(services: &Services, run_id: &RunId) -> Result<(), AppError> {
    stop_subagent(&services.runs, &services.chat, run_id).await
}

async fn stop_subagent(
    runs: &crate::services::RunService,
    chat: &crate::services::ChatService,
    run_id: &RunId,
) -> Result<(), AppError> {
    let refused = || AppError::new(AppErrorCode::PermissionDenied, CLI_NOT_A_SUBAGENT);
    let run = runs.get(run_id).map_err(|_| refused())?;
    if run.kind != RunKind::Subagent {
        return Err(refused());
    }
    let parent = run
        .parent_run_id
        .and_then(|parent| runs.get(&parent).ok())
        .filter(|parent| parent.kind == RunKind::Chat)
        .ok_or_else(refused)?;
    let reachable = parent.subject_id.is_some()
        && parent.subject_id == run.subject_id
        && parent
            .subject_id
            .as_deref()
            .and_then(ConversationId::parse)
            .is_some_and(|conversation| chat.get(&conversation).is_ok());
    if !reachable {
        return Err(refused());
    }
    runs.cancel(run_id).await
}

pub async fn open(
    services: &Services,
    caller: crate::ipc::Caller,
    input: &CliOpenInput,
) -> Result<CliSessionDto, AppError> {
    let (folder, mut session) = working_folder_session(&services.folders, input)?;
    if session.access == WorkingFolderAccess::Missing && input.grant_always == Some(true) {
        if let Some(connection) = caller.connection() {
            services
                .cli_connections
                .confirm(connection, zvs_contract::CliChangeDto::AlwaysFolder)
                .await?;
        }
        grant_working_folder(
            &services.folders,
            &folder,
            &mut session,
            crate::ipc::granted_by(caller),
        )?;
    }
    Ok(session)
}

fn open_folder(
    folders: &crate::workspace::FolderAccessService,
    input: &CliOpenInput,
) -> Result<CliSessionDto, AppError> {
    let (folder, mut session) = working_folder_session(folders, input)?;
    if session.access == WorkingFolderAccess::Missing && input.grant_always == Some(true) {
        grant_working_folder(folders, &folder, &mut session, "user")?;
    }
    Ok(session)
}

fn working_folder_session(
    folders: &crate::workspace::FolderAccessService,
    input: &CliOpenInput,
) -> Result<(std::path::PathBuf, CliSessionDto), AppError> {
    let folder = folders.working_folder(Path::new(&input.cwd))?;
    let folder_text = folder.to_string_lossy().into_owned();
    let access = folder_access(Some(&folder_text), &folders.grants()?, "")
        .unwrap_or(WorkingFolderAccess::Missing);
    Ok((
        folder,
        CliSessionDto {
            folder: folder_text,
            access,
        },
    ))
}

fn grant_working_folder(
    folders: &crate::workspace::FolderAccessService,
    folder: &Path,
    session: &mut CliSessionDto,
    granted_by: &str,
) -> Result<(), AppError> {
    folders.grant_as(
        folder,
        zvs_contract::FolderGrantScope::Always,
        None,
        granted_by,
    )?;
    session.access = WorkingFolderAccess::Granted;
    Ok(())
}

pub fn status(services: &Services) -> CliInstallDto {
    let state = services.cli.state();
    CliInstallDto {
        available: state.available,
        installed: state.available && state.installed,
        command: CLI_COMMAND.to_owned(),
    }
}

pub fn install(services: &Services) -> Result<CliInstallDto, AppError> {
    if !services.cli.state().available {
        return Err(AppError::new(AppErrorCode::Conflict, CLI_NOT_BUNDLED));
    }
    services.cli.install().map_err(|reason| {
        AppError::new(AppErrorCode::NativeError, CLI_INSTALL_FAILED).with_detail("reason", reason)
    })?;
    let tray = json!(true);
    services.notifications.apply(TRAY_SETTING_KEY, &tray)?;
    services.settings.set(TRAY_SETTING_KEY, &tray)?;
    Ok(status(services))
}

pub fn uninstall(services: &Services) -> Result<CliInstallDto, AppError> {
    services.cli.uninstall().map_err(|reason| {
        AppError::new(AppErrorCode::NativeError, CLI_UNINSTALL_FAILED).with_detail("reason", reason)
    })?;
    Ok(status(services))
}

/// Paths are selected by the person in a trusted, same-user CLI client.
pub async fn import_images(
    services: &Services,
    input: zvs_contract::CliImageImportInput,
) -> Result<Vec<zvs_contract::ImageAttachmentDto>, AppError> {
    import_chat_images(&services.chat, &services.artifacts, input).await
}

async fn import_chat_images(
    chat: &crate::services::ChatService,
    artifacts: &crate::artifacts::ArtifactStore,
    input: zvs_contract::CliImageImportInput,
) -> Result<Vec<zvs_contract::ImageAttachmentDto>, AppError> {
    chat.get(&input.id)?;
    let loader = crate::images::ImageLoader::new(artifacts.clone());
    tokio::task::spawn_blocking(move || loader.import(&input.id.to_string(), &input.paths))
        .await
        .map_err(|_| AppError::new(AppErrorCode::Unknown, crate::images::IMAGE_MISSING))?
}
