use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

use serde::Deserialize;
use zvs_contract::{AppError, AppErrorCode, ChatSettings, ConversationId, Validate};

use crate::conversations::ConversationFolders;

pub const SETTINGS_FILE: &str = ".settings";
pub const INVALID_SCOPES: &str = "Не удалось прочитать настройки диалога или рабочей папки";
pub const BLOCKED_TOOL: &str = "Инструмент запрещён настройками диалога или рабочей папки";

#[derive(Clone)]
pub struct CliScopes {
    config: Option<PathBuf>,
    portable_access: PathBuf,
    folders: ConversationFolders,
}

#[derive(Default, Deserialize)]
struct Config {
    #[serde(default)]
    globals: Options,
    #[serde(default)]
    workspaces: BTreeMap<String, Workspace>,
    #[serde(default)]
    access: Access,
}

#[derive(Default, Deserialize)]
struct Options {
    #[serde(default)]
    chat: ChatSettings,
}

#[derive(Deserialize)]
struct Workspace {
    path: PathBuf,
    #[serde(default)]
    chat: ChatSettings,
    #[serde(default)]
    dialogs: BTreeMap<String, Options>,
    #[serde(default)]
    aliases: BTreeMap<String, ConversationId>,
}

#[derive(Default, Deserialize)]
struct Access {
    #[serde(flatten)]
    global: Restrictions,
    #[serde(default)]
    workspaces: BTreeMap<String, Restrictions>,
    #[serde(default)]
    dialogs: BTreeMap<String, Restrictions>,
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

fn workspace<'a>(config: &'a Config, folder: Option<&Path>) -> Option<(&'a str, &'a Workspace)> {
    let folder = folder?.canonicalize().ok()?;
    config
        .workspaces
        .iter()
        .filter_map(|(name, workspace)| {
            if !workspace.path.is_absolute() {
                return None;
            }
            let root = workspace.path.canonicalize().ok()?;
            folder.starts_with(&root).then_some((
                root.components().count(),
                name.as_str(),
                workspace,
            ))
        })
        .max_by_key(|(depth, _, _)| *depth)
        .map(|(_, name, workspace)| (name, workspace))
}

fn merge(base: ChatSettings, overlay: ChatSettings) -> ChatSettings {
    ChatSettings {
        temperature: overlay.temperature.or(base.temperature),
        top_k: overlay.top_k.or(base.top_k),
        top_p: overlay.top_p.or(base.top_p),
        max_output_tokens: overlay.max_output_tokens.or(base.max_output_tokens),
    }
}

impl CliScopes {
    pub fn new(
        folders: ConversationFolders,
        config: Option<PathBuf>,
        portable_access: PathBuf,
    ) -> Self {
        Self {
            config,
            folders,
            portable_access,
        }
    }

    fn config(&self) -> Result<Config, AppError> {
        self.config
            .as_deref()
            .map_or_else(|| Ok(Config::default()), load)
    }

    fn dialog(&self, id: &str) -> Result<DialogSettings, AppError> {
        let folder = self.folders.folder(id).ok_or_else(invalid)?;
        load(&folder.join(SETTINGS_FILE))
    }

    pub fn alias(
        config: &Path,
        folder: &Path,
        alias: &str,
    ) -> Result<Option<ConversationId>, AppError> {
        let config: Config = load(config)?;
        Ok(workspace(&config, Some(folder))
            .and_then(|(_, entry)| entry.aliases.get(alias).copied()))
    }

    pub(crate) fn chat(
        &self,
        id: &str,
        folder: Option<&Path>,
        saved: ChatSettings,
        request: Option<ChatSettings>,
    ) -> Result<ChatSettings, AppError> {
        let config = self.config()?;
        let mut settings = config.globals.chat;
        if let Some((_, workspace)) = workspace(&config, folder) {
            settings = merge(settings, workspace.chat);
            if let Some(dialog) = workspace.dialogs.get(id) {
                settings = merge(settings, dialog.chat);
            }
        }
        settings = merge(settings, saved);
        settings = merge(settings, self.dialog(id)?.chat);
        settings = merge(settings, request.unwrap_or_default());
        settings.validate()?;
        Ok(settings)
    }

    pub(crate) fn blocks(
        &self,
        id: &str,
        folder: Option<&Path>,
        tool: &str,
    ) -> Result<bool, AppError> {
        let config = self.config()?;
        let portable: PortableAccess = load(&self.portable_access)?;
        let workspace =
            workspace(&config, folder).and_then(|(id, _)| config.access.workspaces.get(id));
        Ok([
            Some(&config.access.global),
            workspace,
            config.access.dialogs.get(id),
            portable.dialogs.get(id),
        ]
        .into_iter()
        .flatten()
        .any(|rules| rules.blocked_tools.iter().any(|key| key == tool)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "0199aa11-2222-7111-8111-000000000001";
    const OTHER_ID: &str = "0199aa11-2222-7111-8111-000000000002";

    #[test]
    fn most_specific_workspace_and_dialog_settings_override_defaults_per_field() {
        let root = tempfile::tempdir().unwrap();
        let project = root.path().join("project");
        let child = project.join("nested");
        std::fs::create_dir_all(&child).unwrap();
        let folders = ConversationFolders::new(root.path().join("dialogs"));
        let dialog = folders.folder(ID).unwrap();
        std::fs::create_dir_all(&dialog).unwrap();
        std::fs::write(
            dialog.join(SETTINGS_FILE),
            "[chat]\nmaxOutputTokens = 600\n",
        )
        .unwrap();

        let path = root.path().join("config.toml");
        let parent = toml::Value::String(project.to_string_lossy().into_owned());
        let child_path = toml::Value::String(child.to_string_lossy().into_owned());
        std::fs::write(&path, format!(
            "[globals.chat]\ntemperature = 0.1\n[workspaces.parent]\npath = {parent}\n[workspaces.parent.chat]\ntopK = 2\n[workspaces.child]\npath = {child_path}\n[workspaces.child.chat]\ntopK = 4\n[workspaces.child.dialogs.{ID}.chat]\ntopP = 0.6\n[workspaces.child.aliases]\nreport = \"{ID}\"\n"
        )).unwrap();
        let scopes = CliScopes::new(folders, Some(path.clone()), root.path().join("access.toml"));
        let settings = scopes
            .chat(
                ID,
                Some(&child),
                ChatSettings {
                    temperature: Some(0.3),
                    ..ChatSettings::default()
                },
                Some(ChatSettings {
                    top_p: Some(0.8),
                    ..ChatSettings::default()
                }),
            )
            .unwrap();
        assert_eq!(
            settings,
            ChatSettings {
                temperature: Some(0.3),
                top_k: Some(4),
                top_p: Some(0.8),
                max_output_tokens: Some(600)
            }
        );
        assert_eq!(
            CliScopes::alias(&path, &child, "report").unwrap(),
            ConversationId::parse(ID)
        );
        assert_eq!(CliScopes::alias(&path, &project, "report").unwrap(), None);
    }

    #[test]
    fn portable_blocks_apply_in_both_apps_and_malformed_rules_fail_closed() {
        let root = tempfile::tempdir().unwrap();
        let access = root.path().join("access.toml");
        let config = root.path().join("config.toml");
        std::fs::write(&config, format!("[access]\nblocked_tools = [\"fs.apply\"]\n[access.dialogs.{ID}]\nblocked_tools = [\"skill.save\"]\n")).unwrap();
        std::fs::write(
            &access,
            format!("[dialogs.{ID}]\nblocked_tools = [\"shell.run\"]\n"),
        )
        .unwrap();
        let folders = ConversationFolders::new(root.path().join("dialogs"));
        let cli = CliScopes::new(folders.clone(), Some(config), access.clone());
        let desktop = CliScopes::new(folders, None, access.clone());
        for scopes in [&cli, &desktop] {
            assert!(scopes.blocks(ID, None, "shell.run").unwrap());
            assert!(!scopes.blocks(OTHER_ID, None, "shell.run").unwrap());
            assert!(!scopes.blocks(ID, None, "fs.read").unwrap());
        }
        assert!(cli.blocks(ID, None, "fs.apply").unwrap());
        assert!(cli.blocks(ID, None, "skill.save").unwrap());
        assert!(!desktop.blocks(ID, None, "fs.apply").unwrap());
        std::fs::write(&access, "broken").unwrap();
        assert_eq!(
            desktop.blocks(ID, None, "shell.run").unwrap_err().message,
            INVALID_SCOPES
        );
    }
}
