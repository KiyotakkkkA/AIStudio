use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use zvs_contract::{
    AppError, AppErrorCode, NOTES_FOLDER, PROJECT_FILES_MAX, ProjectFileDto, Timestamp,
    is_project_file_name,
};

use crate::chat_files::within_quota;
use crate::conversations::{ConversationFolders, unique_name};
use crate::data::schema::ProjectRow;
use crate::data::{Database, Repositories};
use crate::platform::long_path::extended;

pub const PROJECTS_DIR: &str = "projects";
pub const PROJECT_FILES_DIR: &str = "files";

pub const PROJECT_FOLDER_FAILED: &str = "Не удалось открыть папку проекта";
pub const PROJECT_FILE_FAILED: &str = "Не удалось добавить файл в проект";
pub const PROJECT_FILE_NAME: &str = "Имя файла содержит недопустимые символы";
pub const PROJECT_FILE_KIND: &str = "В проект добавляются только файлы";
pub const PROJECT_FILE_MISSING: &str = "Файл проекта не найден";
pub const PROJECT_FILES_FULL: &str = "Достигнут предел количества или размера файлов проекта";

#[derive(Clone)]
pub struct ProjectFolders {
    database: Arc<Database>,
    folders: ConversationFolders,
}

impl ProjectFolders {
    pub fn new(database: Arc<Database>, root: PathBuf) -> Self {
        Self {
            database,
            folders: ConversationFolders::new(root),
        }
    }

    pub const fn folders(&self) -> &ConversationFolders {
        &self.folders
    }

    pub fn of(&self, conversation: &str) -> Result<Option<ProjectRow>, AppError> {
        self.database.with_connection(|connection| {
            Ok(Repositories::new(connection)
                .projects
                .of_conversation(conversation)?)
        })
    }

    pub fn work(&self, project: &str) -> Option<PathBuf> {
        self.folders.work(project)
    }

    fn files_folder(&self, project: &str) -> Result<PathBuf, AppError> {
        self.ensure(project)
            .map(|work| work.join(PROJECT_FILES_DIR))
    }

    pub fn ensure(&self, project: &str) -> Result<PathBuf, AppError> {
        let work = self
            .work(project)
            .ok_or_else(|| AppError::new(AppErrorCode::ValidationFailed, PROJECT_FOLDER_FAILED))?;
        for name in [PROJECT_FILES_DIR, NOTES_FOLDER] {
            std::fs::create_dir_all(extended(&work.join(name))).map_err(|error| {
                AppError::new(AppErrorCode::NativeError, PROJECT_FOLDER_FAILED)
                    .with_detail("raw", error.to_string())
            })?;
        }
        Ok(work)
    }

    pub fn files(&self, project: &str) -> Vec<ProjectFileDto> {
        let Some(folder) = self.work(project).map(|work| work.join(PROJECT_FILES_DIR)) else {
            return Vec::new();
        };
        let Ok(entries) = std::fs::read_dir(extended(&folder)) else {
            return Vec::new();
        };
        let mut files: Vec<ProjectFileDto> = entries
            .flatten()
            .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()))
            .filter_map(|entry| {
                let name = entry.file_name().to_string_lossy().into_owned();
                let metadata = entry.metadata().ok()?;
                is_project_file_name(&name).then(|| ProjectFileDto {
                    name,
                    size: metadata.len(),
                    modified_at: modified(&metadata),
                })
            })
            .collect();
        files.sort_by_key(|file| file.name.to_lowercase());
        files
    }

    pub fn import(
        &self,
        project: &str,
        sources: &[PathBuf],
    ) -> Result<Vec<ProjectFileDto>, AppError> {
        let folder = self.files_folder(project)?;
        let existing = self.files(project);
        let mut taken: HashSet<String> = existing
            .iter()
            .map(|file| file.name.to_lowercase())
            .collect();
        let mut planned: Vec<(PathBuf, PathBuf)> = Vec::with_capacity(sources.len());
        let mut sizes = Vec::with_capacity(sources.len());
        for source in sources {
            let refused = |message: &str| {
                AppError::new(AppErrorCode::ValidationFailed, message)
                    .with_detail("path", source.to_string_lossy().into_owned())
            };
            let metadata =
                std::fs::metadata(extended(source)).map_err(|error| failed(source, &error))?;
            if !metadata.is_file() {
                return Err(refused(PROJECT_FILE_KIND));
            }
            let name = source
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_default();
            let name = unique_name(&name, &mut taken);
            if !is_project_file_name(&name) {
                return Err(refused(PROJECT_FILE_NAME));
            }
            let target = folder.join(name);
            sizes.push((target.clone(), Some(metadata.len())));
            planned.push((source.clone(), target));
        }
        let full = || AppError::new(AppErrorCode::LimitExceeded, PROJECT_FILES_FULL);
        if existing.len() + planned.len() > PROJECT_FILES_MAX {
            return Err(full());
        }
        let work = folder.parent().unwrap_or(&folder);
        within_quota(work, &sizes).map_err(|_| full())?;
        for (index, (source, target)) in planned.iter().enumerate() {
            if let Err(error) = std::fs::copy(extended(source), extended(target)) {
                for (_, copied) in &planned[..=index] {
                    let _ = std::fs::remove_file(extended(copied));
                }
                return Err(failed(source, &error));
            }
        }
        Ok(self.files(project))
    }

    pub fn file(&self, project: &str, name: &str) -> Result<PathBuf, AppError> {
        self.work(project)
            .filter(|_| is_project_file_name(name))
            .map(|work| work.join(PROJECT_FILES_DIR).join(name))
            .filter(|path| extended(path).is_file())
            .ok_or_else(|| AppError::new(AppErrorCode::NotFound, PROJECT_FILE_MISSING))
    }

    pub fn remove_file(&self, project: &str, name: &str) -> Result<(), AppError> {
        let missing = || AppError::new(AppErrorCode::NotFound, PROJECT_FILE_MISSING);
        let path = self.file(project, name)?;
        std::fs::remove_file(extended(&path)).map_err(|error| match error.kind() {
            std::io::ErrorKind::NotFound => missing(),
            _ => AppError::new(AppErrorCode::NativeError, PROJECT_FOLDER_FAILED)
                .with_detail("raw", error.to_string()),
        })
    }

    pub fn remove(&self, project: &str) {
        self.folders.remove(project);
    }
}

fn failed(source: &Path, error: &std::io::Error) -> AppError {
    AppError::new(AppErrorCode::NativeError, PROJECT_FILE_FAILED)
        .with_detail("path", source.to_string_lossy().into_owned())
        .with_detail("raw", error.to_string())
}

fn modified(metadata: &std::fs::Metadata) -> Timestamp {
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .and_then(|elapsed| Timestamp::try_from(elapsed.as_millis()).ok())
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{temporary_database, temporary_directory};

    const PROJECT: &str = "0199aa11-9999-7111-8111-111111111111";

    #[test]
    fn imported_files_are_copies_with_distinct_names() {
        let root = temporary_directory("projects-");
        let database = temporary_database();
        let projects = ProjectFolders::new(database.shared(), root.path().join("projects"));
        let source = root.path().join("brief.md");
        std::fs::write(&source, "first").expect("writes");
        assert!(projects.files(PROJECT).is_empty());
        projects
            .import(PROJECT, std::slice::from_ref(&source))
            .expect("imports");
        std::fs::write(&source, "second").expect("writes");
        let files = projects
            .import(PROJECT, std::slice::from_ref(&source))
            .expect("imports again");
        assert_eq!(
            files
                .iter()
                .map(|file| (file.name.as_str(), file.size))
                .collect::<Vec<_>>(),
            [("brief (2).md", 6), ("brief.md", 5)]
        );
        assert!(
            projects
                .file(PROJECT, "brief.md")
                .expect("a file")
                .is_file()
        );
        for name in ["../notes/a.md", "absent.md"] {
            assert_eq!(
                projects.file(PROJECT, name).expect_err("no file").message,
                PROJECT_FILE_MISSING
            );
        }
        projects.remove_file(PROJECT, "brief.md").expect("removes");
        assert!(source.is_file());
        assert_eq!(
            projects
                .remove_file(PROJECT, "../notes/a.md")
                .expect_err("a nested name")
                .message,
            PROJECT_FILE_MISSING
        );
        assert_eq!(
            projects
                .import(PROJECT, &[root.path().to_path_buf()])
                .expect_err("a folder")
                .message,
            PROJECT_FILE_KIND
        );
        projects.remove(PROJECT);
        assert!(projects.files(PROJECT).is_empty());
    }
}
