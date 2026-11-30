use std::path::{Path, PathBuf};

use serde_json::Value;
use zvs_contract::layout;

use crate::state::shortcuts::Keymap;

pub const SHORTCUTS_FILE: &str = "shortcuts.json";

pub fn cli_root() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let local = layout::local_data_dir().ok()?;
        Some(cli_root_in(&local, cfg!(debug_assertions)))
    }
    #[cfg(not(windows))]
    None
}

pub fn cli_root_in(local_data: &Path, development: bool) -> PathBuf {
    layout::app_root(local_data, layout::CLI_STATE_FOLDER, development)
}

pub fn settings_dir_in(local_data: &Path, development: bool) -> PathBuf {
    layout::cli_settings_dir(&cli_root_in(local_data, development))
}

pub fn settings_dir() -> Option<PathBuf> {
    cli_root().map(|root| layout::cli_settings_dir(&root))
}

pub fn default_path() -> Option<PathBuf> {
    settings_dir().map(|dir| dir.join(SHORTCUTS_FILE))
}

pub fn load_from(path: &Path) -> Keymap {
    std::fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        .map_or_else(Keymap::default, |value| Keymap::from_json(&value))
}

pub fn save_to(path: &Path, value: &Value) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let text = serde_json::to_vec_pretty(value).map_err(std::io::Error::other)?;
    let staged = path.with_extension("json.tmp");
    std::fs::write(&staged, text)?;
    std::fs::rename(&staged, path)
}

pub fn load() -> Keymap {
    default_path().map_or_else(Keymap::default, |path| load_from(&path))
}

pub fn save(value: &Value) -> bool {
    default_path().is_some_and(|path| save_to(&path, value).is_ok())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::shortcuts::{Chord, Shortcut};

    fn scratch(name: &str) -> PathBuf {
        std::env::temp_dir()
            .join(format!("zvs-cli-keymap-{}-{name}", std::process::id()))
            .join("cli")
            .join(SHORTCUTS_FILE)
    }

    #[test]
    fn a_saved_keymap_is_read_back_and_a_missing_or_broken_file_gives_defaults() {
        let path = scratch("round-trip");
        assert_eq!(load_from(&path), Keymap::default());

        let mut keymap = Keymap::default();
        keymap.bind(Shortcut::Models, Chord::alt('o'));
        save_to(&path, &keymap.to_json()).expect("saves");
        assert_eq!(load_from(&path), keymap);

        std::fs::write(&path, b"{not json").expect("writes");
        assert_eq!(load_from(&path), Keymap::default());
        let _ = std::fs::remove_dir_all(path.parent().and_then(Path::parent).expect("root"));
    }

    #[test]
    fn settings_resolve_inside_the_private_cli_root() {
        let local = std::env::temp_dir().join(format!("zvs-cli-root-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&local);
        let root = cli_root_in(&local, true);
        assert_eq!(root, local.join("ZVS").join("AI Studio CLI-Dev"));
        assert_eq!(
            settings_dir_in(&local, true),
            root.join("data").join("settings").join("cli")
        );
        assert_ne!(cli_root_in(&local, true), cli_root_in(&local, false));
        let _ = std::fs::remove_dir_all(&local);
    }
}
