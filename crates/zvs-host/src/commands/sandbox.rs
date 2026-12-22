use std::path::{Path, PathBuf};

use zvs_contract::{AppError, PROCESS_REASON_MAX};

use crate::services::SettingService;
use crate::toolchain::LaunchSpec;

pub const SETTING: &str = "app.sandbox";
pub const READ_ONLY_MODE: &str = "read-only";
pub const WORKSPACE_WRITE_MODE: &str = "workspace-write";
pub const NATIVE_MODE: &str = "native";
pub const OUTSIDE: &str = "Разовый запуск вне песочницы с правами пользователя Windows";
const UNAVAILABLE: &str = "Не удалось запустить команду в песочнице. Для запуска вне песочницы требуется отдельное разрешение.";

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ShellRecoveryOutcome {
    SandboxUnavailable,
    SandboxLaunchFailed,
    Denied,
}

impl ShellRecoveryOutcome {
    pub fn guidance(self) -> &'static str {
        match self {
            Self::SandboxUnavailable | Self::SandboxLaunchFailed => {
                "The sandbox could not start. Do not retry unchanged or run outside it automatically; use another permitted tool or explain the limitation to the user."
            }
            Self::Denied => {
                "The request was denied. Do not retry unchanged or seek to bypass the denial; explain the limitation to the user."
            }
        }
    }

    pub fn attach(self, error: AppError) -> AppError {
        error.with_detail("shellRecovery", serde_json::json!({ "outcome": self }))
    }

    pub fn from_error(error: &AppError) -> Option<Self> {
        serde_json::from_value(
            error
                .details
                .as_ref()?
                .get("shellRecovery")?
                .get("outcome")?
                .clone(),
        )
        .ok()
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Isolation {
    Native,
    Sandbox,
    WorkspaceWrite,
    Escalated,
}

impl Isolation {
    pub fn prepare(settings: Option<&SettingService>, outside: bool) -> Result<Self, AppError> {
        let Some(settings) = settings else {
            return Ok(Self::Native);
        };
        let mode = settings.get(SETTING)?.map(|row| row.value);
        Ok(match mode.as_ref() {
            Some(mode) if mode == false || mode.as_str() == Some(NATIVE_MODE) => Self::Native,
            _ if outside => Self::Escalated,
            Some(mode) if mode.as_str() == Some(WORKSPACE_WRITE_MODE) => Self::WorkspaceWrite,
            _ => Self::Sandbox,
        })
    }

    pub fn sandboxed(self) -> bool {
        matches!(self, Self::Sandbox | Self::WorkspaceWrite)
    }
    pub fn escalated(self) -> bool {
        self == Self::Escalated
    }

    pub fn reason(self, reason: &str) -> String {
        if self.escalated() {
            crate::policy::service::limited(&format!("{OUTSIDE}. {reason}"), PROCESS_REASON_MAX)
        } else {
            reason.to_owned()
        }
    }

    pub fn wrap(
        self,
        spec: &LaunchSpec,
        scratch: &Path,
        run: &str,
        work: Option<PathBuf>,
        skill: Option<&PathBuf>,
        workspace: Option<PathBuf>,
    ) -> Result<LaunchSpec, AppError> {
        if !self.sandboxed() {
            return Ok(spec.clone());
        }
        let failed = || {
            ShellRecoveryOutcome::SandboxLaunchFailed.attach(AppError::new(
                zvs_contract::AppErrorCode::NativeError,
                UNAVAILABLE,
            ))
        };
        if !cfg!(windows) {
            return Err(
                ShellRecoveryOutcome::SandboxUnavailable.attach(AppError::new(
                    zvs_contract::AppErrorCode::NativeError,
                    UNAVAILABLE,
                )),
            );
        }
        let temp = crate::toolchain::process::prepare_scratch(scratch, run)?;
        let data = WorkerRequest {
            spec: spec.clone(),
            temp,
            work,
            skill: skill.cloned(),
            workspace: (self == Self::WorkspaceWrite)
                .then_some(workspace)
                .flatten(),
        };
        let exe = std::env::current_exe().map_err(|_| failed())?;
        Ok(LaunchSpec {
            command: exe.to_str().ok_or_else(failed)?.to_owned(),
            args: vec![FLAG.to_owned()],
            env: [(
                REQUEST.to_owned(),
                serde_json::to_string(&data).map_err(|_| failed())?,
            )]
            .into(),
            cwd: exe.parent().map(Path::to_owned),
        })
    }
}

#[cfg(test)]
mod recovery_tests {
    use super::*;
    use zvs_contract::AppErrorCode;

    #[test]
    fn recovery_outcomes_round_trip_without_changing_error() {
        for outcome in [
            ShellRecoveryOutcome::SandboxUnavailable,
            ShellRecoveryOutcome::SandboxLaunchFailed,
            ShellRecoveryOutcome::Denied,
        ] {
            let error = outcome.attach(AppError::new(AppErrorCode::NativeError, UNAVAILABLE));
            assert_eq!(ShellRecoveryOutcome::from_error(&error), Some(outcome));
            assert_eq!(error.code, AppErrorCode::NativeError);
            assert_eq!(error.message, UNAVAILABLE);
            assert!(!outcome.guidance().is_empty());
        }
        assert_eq!(
            ShellRecoveryOutcome::from_error(&AppError::new(
                AppErrorCode::PermissionDenied,
                "denied"
            )),
            None
        );
    }
}

const FLAG: &str = "--zvs-isolated-command";
const REQUEST: &str = "ZVS_MXC_REQUEST";

#[derive(serde::Serialize, serde::Deserialize)]
struct WorkerRequest {
    spec: LaunchSpec,
    temp: PathBuf,
    work: Option<PathBuf>,
    skill: Option<PathBuf>,
    workspace: Option<PathBuf>,
}

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::worker;

#[cfg(windows)]
pub(super) fn windows_launch_spec(
    mut spec: LaunchSpec,
    isolation: Isolation,
) -> Result<LaunchSpec, AppError> {
    // GUI launches can lack LOCALAPPDATA. Resolve the Windows known folder
    // independently of the inherited environment, including for native Python.
    let local = zvs_contract::layout::local_data_dir().map_err(|_| {
        AppError::new(
            zvs_contract::AppErrorCode::NativeError,
            "Не удалось определить папку локальных данных Windows.",
        )
    })?;
    spec.env
        .insert("LOCALAPPDATA".into(), local.to_string_lossy().into_owned());
    if isolation.sandboxed() {
        windows::resolve_python_alias(&mut spec, &local);
    }
    Ok(spec)
}
