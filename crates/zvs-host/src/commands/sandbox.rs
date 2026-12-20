use std::path::{Path, PathBuf};

use zvs_contract::{AppError, PROCESS_REASON_MAX};

use crate::services::SettingService;
use crate::toolchain::LaunchSpec;

pub const SETTING: &str = "app.sandbox";
pub const OUTSIDE: &str = "Разовый запуск вне песочницы с правами пользователя Windows";
const UNAVAILABLE: &str = "Не удалось запустить команду в песочнице. Для запуска вне песочницы требуется отдельное разрешение.";

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Isolation {
    Native,
    Sandbox,
    Escalated,
}

impl Isolation {
    pub fn prepare(settings: Option<&SettingService>, outside: bool) -> Result<Self, AppError> {
        let Some(settings) = settings else {
            return Ok(Self::Native);
        };
        let disabled = settings.get(SETTING)?.is_some_and(|row| row.value == false);
        Ok(if disabled {
            Self::Native
        } else if outside {
            Self::Escalated
        } else {
            Self::Sandbox
        })
    }

    pub fn sandboxed(self) -> bool {
        self == Self::Sandbox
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
    ) -> Result<LaunchSpec, AppError> {
        if !self.sandboxed() {
            return Ok(spec.clone());
        }
        let failed = || AppError::new(zvs_contract::AppErrorCode::NativeError, UNAVAILABLE);
        if !cfg!(windows) {
            return Err(failed());
        }
        let temp = crate::toolchain::process::prepare_scratch(scratch, run)?;
        let data = WorkerRequest {
            spec: spec.clone(),
            temp,
            work,
            skill: skill.cloned(),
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

const FLAG: &str = "--zvs-isolated-command";
const REQUEST: &str = "ZVS_MXC_REQUEST";

#[derive(serde::Serialize, serde::Deserialize)]
struct WorkerRequest {
    spec: LaunchSpec,
    temp: PathBuf,
    work: Option<PathBuf>,
    skill: Option<PathBuf>,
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
