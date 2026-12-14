use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

use serde::Deserialize;
use zvs_contract::{AppError, AppErrorCode, ChatSettings, Validate};

use crate::conversations::ConversationFolders;

pub const SETTINGS_FILE: &str = ".settings";
pub const INVALID_SCOPES: &str = "Не удалось прочитать настройки диалога или рабочей папки";
pub const BLOCKED_TOOL: &str = "Инструмент запрещён настройками диалога или рабочей папки";

#[derive(Clone)]
pub struct DialogSettingsFiles {
    portable_access: PathBuf,
    folders: ConversationFolders,
}

#[derive(Default, Deserialize)]
struct Restrictions {
    #[serde(default)]
    blocked_tools: Vec<String>,
}

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct DialogSettings {
    #[serde(default)]
    chat: ChatSettings,
}

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct PortableAccess {
    #[serde(default)]
    dialogs: BTreeMap<String, Restrictions>,
}

fn load<T: serde::de::DeserializeOwned + Default>(file: &Path) -> Result<T, AppError> {
    match std::fs::read_to_string(crate::platform::long_path::extended(file)) {
        Ok(text) => toml::from_str(&text).map_err(|_| invalid()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(T::default()),
        Err(_) => Err(invalid()),
    }
}

fn invalid() -> AppError {
    AppError::new(AppErrorCode::ValidationFailed, INVALID_SCOPES)
}

fn merge(base: ChatSettings, overlay: ChatSettings) -> ChatSettings {
    ChatSettings {
        temperature: overlay.temperature.or(base.temperature),
        top_k: overlay.top_k.or(base.top_k),
        top_p: overlay.top_p.or(base.top_p),
        max_output_tokens: overlay.max_output_tokens.or(base.max_output_tokens),
    }
}

impl DialogSettingsFiles {
    pub fn new(folders: ConversationFolders, portable_access: PathBuf) -> Self {
        Self {
            folders,
            portable_access,
        }
    }

    fn dialog(&self, id: &str) -> Result<DialogSettings, AppError> {
        let folder = self.folders.folder(id).ok_or_else(invalid)?;
        load(&folder.join(SETTINGS_FILE))
    }

    pub(crate) fn chat(
        &self,
        id: &str,
        saved: ChatSettings,
        request: Option<ChatSettings>,
    ) -> Result<ChatSettings, AppError> {
        let settings = merge(saved, self.dialog(id)?.chat);
        let settings = merge(settings, request.unwrap_or_default());
        settings.validate()?;
        Ok(settings)
    }

    pub(crate) fn blocks(&self, id: &str, tool: &str) -> Result<bool, AppError> {
        let portable: PortableAccess = load(&self.portable_access)?;
        Ok(portable
            .dialogs
            .get(id)
            .is_some_and(|rules| rules.blocked_tools.iter().any(|key| key == tool)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "0199aa11-2222-7111-8111-000000000001";

    #[test]
    fn dialog_settings_override_saved_fields_and_explicit_input_takes_precedence() {
        let root = tempfile::tempdir().unwrap();
        let folders = ConversationFolders::new(root.path().join("dialogs"));
        let dialog = folders.folder(ID).unwrap();
        std::fs::create_dir_all(&dialog).unwrap();
        std::fs::write(
            dialog.join(SETTINGS_FILE),
            "[chat]\nmaxOutputTokens = 600\ntemperature = 0.1\n",
        )
        .unwrap();
        let files = DialogSettingsFiles::new(folders, root.path().join("access.toml"));
        let saved = ChatSettings {
            top_k: Some(4),
            max_output_tokens: Some(300),
            ..ChatSettings::default()
        };
        let request = ChatSettings {
            temperature: Some(0.3),
            ..ChatSettings::default()
        };
        let settings = files.chat(ID, saved, Some(request)).unwrap();
        assert_eq!(settings.temperature, Some(0.3));
        assert_eq!(settings.top_k, Some(4));
        assert_eq!(settings.max_output_tokens, Some(600));
    }

    #[test]
    fn portable_blocks_apply_per_dialog_and_malformed_rules_fail_closed() {
        let root = tempfile::tempdir().unwrap();
        let access = root.path().join("access.toml");
        std::fs::write(
            &access,
            format!("[dialogs.{ID}]\nblocked_tools = [\"shell.run\"]\n"),
        )
        .unwrap();
        let folders = ConversationFolders::new(root.path().join("dialogs"));
        let files = DialogSettingsFiles::new(folders, access.clone());
        assert!(files.blocks(ID, "shell.run").unwrap());
        assert!(!files.blocks("other", "shell.run").unwrap());
        assert!(!files.blocks(ID, "fs.read").unwrap());
        std::fs::write(&access, "broken").unwrap();
        assert_eq!(
            files.blocks(ID, "shell.run").unwrap_err().message,
            INVALID_SCOPES
        );
    }
}
