use std::collections::BTreeMap;
use std::fs::{File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use zvs_contract::layout;
#[cfg(any(windows, test))]
use zvs_host::platform::paths::StudioLayout;

pub const LAYOUT_VERSION: u32 = 1;
pub const CONFIG_FILE: &str = "config.toml";
pub const LAYOUT_FILE: &str = "layout.json";
pub const CONVERSATIONS_DIR: &str = "data/conversations";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CliLayout {
    pub version: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CliConfig {
    pub version: u32,
    #[serde(default)]
    pub globals: BTreeMap<String, toml::Value>,
    #[serde(default)]
    pub workspaces: BTreeMap<String, toml::Value>,
    #[serde(default)]
    pub access: BTreeMap<String, toml::Value>,
    #[serde(default)]
    pub mcp: BTreeMap<String, toml::Value>,
}

impl Default for CliConfig {
    fn default() -> Self {
        Self {
            version: LAYOUT_VERSION,
            globals: BTreeMap::new(),
            workspaces: BTreeMap::new(),
            access: BTreeMap::new(),
            mcp: BTreeMap::new(),
        }
    }
}

#[derive(Debug)]
pub enum BootError {
    Io(io::Error),
    Malformed(String),
    Shared(zvs_host::boot::BootError),
    Newer { found: u32, supported: u32 },
}

impl From<io::Error> for BootError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

impl std::fmt::Display for BootError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Io(error) => write!(formatter, "CLI state is unavailable: {error}"),
            Self::Shared(error) => write!(formatter, "{error}"),
            Self::Malformed(error) => write!(formatter, "CLI state file is malformed: {error}"),
            Self::Newer { found, supported } => write!(
                formatter,
                "CLI state version {found} is newer than supported version {supported}"
            ),
        }
    }
}

impl std::error::Error for BootError {}

pub fn root_in(local_data: &Path, development: bool) -> PathBuf {
    layout::app_root(local_data, layout::CLI_STATE_FOLDER, development)
}

#[cfg(windows)]
pub(crate) fn local_layout() -> io::Result<StudioLayout> {
    let local = layout::local_data_dir()?;
    Ok(StudioLayout::resolve(&local, cfg!(debug_assertions)))
}

#[cfg(any(windows, test))]
fn initialize_layout(layout: &StudioLayout) -> Result<(), BootError> {
    zvs_host::boot::shared::initialize(layout).map_err(BootError::Shared)?;
    initialize(&layout.cli)?;
    Ok(())
}

pub fn initialize_default() -> Result<(), BootError> {
    #[cfg(windows)]
    {
        initialize_layout(&local_layout()?)
    }
    #[cfg(not(windows))]
    {
        root().map(|_| ())
    }
}

pub fn root() -> Result<PathBuf, BootError> {
    #[cfg(windows)]
    {
        Ok(local_layout()?.cli)
    }
    #[cfg(not(windows))]
    {
        Err(BootError::Io(io::Error::new(
            io::ErrorKind::Unsupported,
            "The standalone CLI state root is supported on Windows",
        )))
    }
}
fn lock_config(root: &Path) -> Result<File, BootError> {
    std::fs::create_dir_all(root)?;
    let mut lock_name = root
        .file_name()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "Invalid state root"))?
        .to_os_string();
    lock_name.push(".lock");
    let lock_path = root.with_file_name(lock_name);
    let lock = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(lock_path)?;
    lock.lock()?;
    Ok(lock)
}

pub fn initialize(root: &Path) -> Result<CliConfig, BootError> {
    let _lock = lock_config(root)?;
    let config = load_config(root)?;
    if !root.join(CONFIG_FILE).is_file() {
        write_config(root, &config)?;
    }
    let layout_file = root.join(LAYOUT_FILE);
    let current = CliLayout {
        version: LAYOUT_VERSION,
    };
    match std::fs::read(&layout_file) {
        Ok(bytes) => {
            let found: CliLayout = serde_json::from_slice(&bytes)
                .map_err(|error| BootError::Malformed(error.to_string()))?;
            if found.version > LAYOUT_VERSION {
                return Err(BootError::Newer {
                    found: found.version,
                    supported: LAYOUT_VERSION,
                });
            }
            if found.version < LAYOUT_VERSION {
                write_layout(root, &current)?;
            }
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => write_layout(root, &current)?,
        Err(error) => return Err(error.into()),
    }
    std::fs::create_dir_all(root.join(CONVERSATIONS_DIR))?;
    Ok(config)
}

pub fn load_config(root: &Path) -> Result<CliConfig, BootError> {
    let path = root.join(CONFIG_FILE);
    let config = match std::fs::read_to_string(path) {
        Ok(text) => toml::from_str::<CliConfig>(&text)
            .map_err(|error| BootError::Malformed(error.to_string()))?,
        Err(error) if error.kind() == io::ErrorKind::NotFound => CliConfig::default(),
        Err(error) => return Err(error.into()),
    };
    if config.version > LAYOUT_VERSION {
        return Err(BootError::Newer {
            found: config.version,
            supported: LAYOUT_VERSION,
        });
    }
    Ok(config)
}

pub(crate) fn dialog_alias(folder: &Path, alias: &str) -> Option<zvs_contract::ConversationId> {
    zvs_host::cli::scopes::CliScopes::alias(&root().ok()?.join(CONFIG_FILE), folder, alias)
        .ok()
        .flatten()
}

pub(crate) fn global(key: &str) -> Option<toml::Value> {
    let root = root().ok()?;
    load_config(&root).ok()?.globals.remove(key)
}

pub(crate) fn set_global(key: &str, value: toml::Value) -> Result<(), BootError> {
    update_config(&root()?, |config| {
        config.globals.insert(key.to_owned(), value);
    })
}

pub(crate) fn update_config(
    root: &Path,
    update: impl FnOnce(&mut CliConfig),
) -> Result<(), BootError> {
    let _lock = lock_config(root)?;
    let mut config = load_config(root)?;
    update(&mut config);
    write_config(root, &config)
}

fn write_config(root: &Path, config: &CliConfig) -> Result<(), BootError> {
    let text =
        toml::to_string_pretty(config).map_err(|error| BootError::Malformed(error.to_string()))?;
    write_atomic(root, CONFIG_FILE, text.as_bytes())
}

fn write_layout(root: &Path, layout: &CliLayout) -> Result<(), BootError> {
    let bytes = serde_json::to_vec_pretty(layout)
        .map_err(|error| BootError::Malformed(error.to_string()))?;
    write_atomic(root, LAYOUT_FILE, &bytes)
}

pub(crate) fn write_private(path: &Path, bytes: &[u8]) -> Result<(), BootError> {
    let root = path
        .parent()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "Invalid state file"))?;
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "Invalid state file"))?;
    let _lock = lock_config(root)?;
    write_atomic(root, name, bytes)
}

fn write_atomic(root: &Path, name: &str, bytes: &[u8]) -> Result<(), BootError> {
    let staged = root.join(format!("{name}.tmp"));
    let mut file = File::create(&staged)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    std::fs::rename(staged, root.join(name))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initializes_private_and_shared_state_with_desktop_absent() {
        let local = tempfile::tempdir().expect("temporary local data");
        let layout = StudioLayout::resolve(local.path(), true);
        initialize_layout(&layout).expect("initializes");
        assert!(layout.cli.join(CONFIG_FILE).is_file());
        assert!(!layout.desktop.exists());
        let shared = zvs_host::boot::shared::read(&layout.shared)
            .expect("reads shared layout")
            .expect("shared layout is initialized");
        assert_eq!(shared.desktop_executable, None);
        assert_eq!(shared.cli_dialogs, layout.cli.join(CONVERSATIONS_DIR));
    }

    #[test]
    fn initializes_versioned_private_state_idempotently() {
        let local = tempfile::tempdir().expect("temporary local data");
        let root = root_in(local.path(), true);
        initialize(&root).expect("initializes");
        let config = initialize(&root).expect("initializes again");
        assert_eq!(config, CliConfig::default());
        assert!(root.join(CONFIG_FILE).is_file());
        assert!(root.join(CONVERSATIONS_DIR).is_dir());
        assert_eq!(
            serde_json::from_slice::<CliLayout>(
                &std::fs::read(root.join(LAYOUT_FILE)).expect("layout file")
            )
            .expect("layout parses"),
            CliLayout {
                version: LAYOUT_VERSION
            }
        );
    }

    #[test]
    fn refuses_newer_config_without_rewriting_it() {
        let root = tempfile::tempdir().expect("temporary state root");
        std::fs::write(root.path().join(CONFIG_FILE), "version = 2\n")
            .expect("writes future config");
        assert!(matches!(
            initialize(root.path()),
            Err(BootError::Newer { found: 2, .. })
        ));
        assert_eq!(
            std::fs::read_to_string(root.path().join(CONFIG_FILE)).expect("reads config"),
            "version = 2\n"
        );
    }
}
