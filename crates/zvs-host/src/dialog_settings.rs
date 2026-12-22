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
pub(crate) struct Restrictions {
    #[serde(default)]
    blocked_tools: Vec<String>,
    allowed_model_tools: Option<Vec<String>>,
    allowed_mcp_servers: Option<Vec<String>>,
    allowed_folder_grants: Option<Vec<String>>,
    allowed_app_grants: Option<Vec<String>>,
    browser_origins: Option<Vec<String>>,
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

impl Restrictions {
    pub(crate) const fn limits_servers(&self) -> bool {
        self.allowed_mcp_servers.is_some()
    }

    pub(crate) fn blocks_server(&self, server: Option<&str>) -> bool {
        self.allowed_mcp_servers
            .as_ref()
            .is_some_and(|ids| server.is_none_or(|id| !ids.iter().any(|allowed| allowed == id)))
    }

    pub(crate) fn blocks_app(&self, exe: &str) -> bool {
        self.allowed_app_grants
            .as_ref()
            .is_some_and(|apps| !apps.iter().any(|app| app.eq_ignore_ascii_case(exe)))
    }

    pub(crate) fn blocks_folder(&self, target: &Path) -> bool {
        self.allowed_folder_grants.as_ref().is_some_and(|folders| {
            !folders
                .iter()
                .any(|root| crate::workspace::covers(Path::new(root), target))
        })
    }

    pub(crate) fn blocks_tool(&self, key: &str, model: bool) -> bool {
        self.blocked_tools.iter().any(|blocked| {
            blocked == key
                || matches!(
                    (key, blocked.as_str()),
                    ("browser.read_page", "browser.find" | "browser.wait")
                        | ("browser.tabs", "browser.select_tab")
                )
        }) || (model
            && self
                .allowed_model_tools
                .as_ref()
                .is_some_and(|tools| !tools.iter().any(|item| item == key)))
    }

    pub(crate) fn blocks_grant(&self, resource: &crate::access::Resource) -> bool {
        use crate::access::Resource;
        match resource {
            Resource::Folder { path, .. } => self.blocks_folder(Path::new(path)),
            Resource::App { exe, .. } => self.blocks_app(exe),
            Resource::Site(_) | Resource::Service(_) => false,
        }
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

    pub(crate) fn browser_origins(
        &self,
        dialog: impl FnOnce() -> Result<Option<String>, AppError>,
    ) -> Result<Option<Vec<String>>, AppError> {
        let mut access: PortableAccess = load(&self.portable_access)?;
        if access
            .dialogs
            .values()
            .all(|rules| rules.browser_origins.is_none())
        {
            return Ok(None);
        }
        let Some(id) = dialog()? else { return Ok(None) };
        let Some(origins) = access
            .dialogs
            .remove(&id)
            .and_then(|rules| rules.browser_origins)
        else {
            return Ok(None);
        };
        // Require exact canonical origins. Never expand an accidental path or wildcard.
        if origins
            .iter()
            .any(|origin| crate::browser::site_origin(origin).as_ref() != Some(origin))
        {
            return Err(invalid());
        }
        Ok(Some(origins))
    }

    pub(crate) fn restrictions(&self, id: &str) -> Result<Restrictions, AppError> {
        let mut portable: PortableAccess = load(&self.portable_access)?;
        Ok(portable.dialogs.remove(id).unwrap_or_default())
    }

    #[cfg(test)]
    fn blocks(&self, id: &str, tool: &str) -> Result<bool, AppError> {
        Ok(self.restrictions(id)?.blocks_tool(tool, true))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dialog_limits_never_grant_access_or_override_explicit_blocks() {
        use crate::access::Resource;
        let rules: Restrictions = toml::from_str(
            r#"
            allowed_model_tools = ["docs.search", "fs.read"]
            blocked_tools = ["fs.read"]
            allowed_folder_grants = ["/work"]
            allowed_mcp_servers = ["server-a"]
            allowed_app_grants = []
        "#,
        )
        .unwrap();
        assert!(rules.blocks_tool("fs.read", true));
        assert!(!rules.blocks_tool("docs.search", true));
        assert!(rules.blocks_tool("other.search", true));
        assert!(!rules.blocks_tool("llm.generate", false));
        assert!(!rules.blocks_server(Some("server-a")));
        assert!(rules.blocks_server(Some("server-b")));
        assert!(rules.blocks_server(None));
        assert!(!rules.blocks_folder(Path::new("/work/nested")));
        assert!(rules.blocks_grant(&Resource::Folder {
            path: "/work2".into(),
            creates: vec![]
        }));
        assert!(!rules.blocks_grant(&Resource::Folder {
            path: "/work".into(),
            creates: vec![]
        }));
        assert!(rules.blocks_grant(&Resource::App {
            exe: "app.exe".into(),
            path: String::new(),
            icon: None
        }));
    }

    #[test]
    fn retired_browser_ids_keep_portable_blocks_without_granting_access() {
        let rules: Restrictions = toml::from_str(
            r#"blocked_tools = ["browser.wait", "browser.select_tab"]
               allowed_model_tools = ["browser.read_page", "browser.tabs", "browser.find"]"#,
        )
        .unwrap();
        assert!(rules.blocks_tool("browser.read_page", true));
        assert!(rules.blocks_tool("browser.tabs", false));
        let rules: Restrictions =
            toml::from_str(r#"allowed_model_tools = ["browser.find"]"#).unwrap();
        assert!(rules.blocks_tool("browser.read_page", true));
    }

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

#[cfg(test)]
mod origin_tests {
    use super::*;
    #[test]
    fn dialog_origins_distinguish_unrestricted_empty_and_invalid() {
        let root = tempfile::tempdir().unwrap();
        let access = root.path().join("access.toml");
        let files = DialogSettingsFiles::new(
            ConversationFolders::new(root.path().join("dialogs")),
            access.clone(),
        );
        let origins = |id: &str| files.browser_origins(|| Ok(Some(id.to_owned())));
        std::fs::write(
            &access,
            r#"[dialogs.one]
browser_origins = ["https://shop.example"]
[dialogs.two]
browser_origins = []
[dialogs.three]
browser_origins = ["https://shop.example/checkout"]
"#,
        )
        .unwrap();
        assert_eq!(origins("one").unwrap().unwrap(), ["https://shop.example"]);
        assert_eq!(origins("two").unwrap(), Some(Vec::new()));
        assert_eq!(origins("three").unwrap_err().message, INVALID_SCOPES);
        assert_eq!(origins("other").unwrap(), None);
    }
}
