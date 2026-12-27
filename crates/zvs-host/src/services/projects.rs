use std::path::{Path, PathBuf};
use std::sync::Arc;

use zvs_contract::{
    AppError, AppErrorCode, ConversationDto, CreateProjectInput, MoveConversationInput, ProjectDto,
    ProjectFileDto, ProjectId, UpdateProjectInput, Validate, VectorSourceKind, VectorStoreId,
    WorkingFolderAccess,
};

use super::chat::{ChatService, STORE_NOT_FOUND};
use crate::data::schema::ProjectRow;
use crate::data::{DataError, Database, Repositories};
use crate::platform::clock::SharedClock;
use crate::platform::ids::new_id;
use crate::platform::picker::SharedPicker;
use crate::projects::ProjectFolders;
use crate::workspace::reachable;

pub const PROJECT_NOT_FOUND: &str = "Проект не найден";
pub const PROJECT_PICKER_UNAVAILABLE: &str = "Окно выбора файлов недоступно";

#[derive(Clone)]
pub struct ProjectService {
    database: Arc<Database>,
    clock: SharedClock,
    chat: ChatService,
    folders: ProjectFolders,
    picker: Option<SharedPicker>,
}

fn not_found() -> AppError {
    AppError::new(AppErrorCode::NotFound, PROJECT_NOT_FOUND)
}

fn folder_access(row: &ProjectRow) -> Option<WorkingFolderAccess> {
    row.folder.as_deref().map(|folder| {
        if !reachable(folder) {
            WorkingFolderAccess::Unreachable
        } else if row.folder_trusted {
            WorkingFolderAccess::Granted
        } else {
            WorkingFolderAccess::Missing
        }
    })
}

fn project_dto(row: ProjectRow) -> Result<ProjectDto, AppError> {
    let folder_access = folder_access(&row);
    Ok(ProjectDto {
        id: ProjectId::parse(&row.id).ok_or_else(not_found)?,
        name: row.name,
        description: row.description,
        instructions: row.instructions,
        folder: row.folder,
        folder_access,
        attached_store_ids: row
            .attached_store_ids
            .iter()
            .filter_map(|id| VectorStoreId::parse(id))
            .collect(),
        created_at: row.created_at,
        updated_at: row.updated_at,
    })
}

impl ProjectService {
    pub fn new(
        database: Arc<Database>,
        clock: SharedClock,
        chat: ChatService,
        folders: ProjectFolders,
        picker: Option<SharedPicker>,
    ) -> Self {
        Self {
            database,
            clock,
            chat,
            folders,
            picker,
        }
    }

    fn read<T>(
        &self,
        work: impl FnOnce(&Repositories<'_>) -> Result<T, DataError>,
    ) -> Result<T, AppError> {
        self.database
            .with_connection(|connection| work(&Repositories::new(connection)))
    }

    fn row(&self, id: &ProjectId) -> Result<ProjectRow, AppError> {
        self.read(|repositories| Ok(repositories.projects.get(&id.to_string())?))?
            .ok_or_else(not_found)
    }

    fn folder(&self, path: &str) -> Result<String, AppError> {
        self.chat
            .folders()
            .working_folder(Path::new(path))
            .map(|folder| folder.to_string_lossy().into_owned())
    }

    fn stores(&self, ids: &[VectorStoreId]) -> Result<Vec<String>, AppError> {
        let mut kept: Vec<String> = Vec::with_capacity(ids.len());
        for id in ids {
            let id = id.to_string();
            if self
                .read(|repositories| Ok(repositories.vector_stores.find_by_id(&id)?))?
                .is_none()
            {
                return Err(AppError::new(AppErrorCode::NotFound, STORE_NOT_FOUND));
            }
            if !kept.contains(&id) {
                kept.push(id);
            }
        }
        Ok(kept)
    }

    fn save(&self, row: &ProjectRow) -> Result<ProjectDto, AppError> {
        self.read(|repositories| Ok(repositories.projects.save(row)?))
            .and_then(project_dto)
    }

    pub fn list(&self) -> Result<Vec<ProjectDto>, AppError> {
        self.read(|repositories| Ok(repositories.projects.list()?))?
            .into_iter()
            .map(project_dto)
            .collect()
    }

    pub fn create(&self, input: &CreateProjectInput) -> Result<ProjectDto, AppError> {
        input.validate()?;
        let now = self.clock.now();
        self.save(&ProjectRow {
            id: new_id().hyphenated().to_string(),
            name: input.name.trim().to_owned(),
            description: input.description.clone().unwrap_or_default(),
            instructions: input.instructions.clone().unwrap_or_default(),
            folder: input
                .folder
                .as_deref()
                .map(|path| self.folder(path))
                .transpose()?,
            folder_trusted: true,
            attached_store_ids: self
                .stores(input.attached_store_ids.as_deref().unwrap_or_default())?,
            created_at: now,
            updated_at: now,
        })
    }

    pub fn update(&self, input: &UpdateProjectInput) -> Result<ProjectDto, AppError> {
        input.validate()?;
        let mut row = self.row(&input.id)?;
        if let Some(name) = &input.name {
            row.name = name.trim().to_owned();
        }
        if let Some(description) = &input.description {
            row.description.clone_from(description);
        }
        if let Some(instructions) = &input.instructions {
            row.instructions.clone_from(instructions);
        }
        let mut followers = Vec::new();
        if let Some(folder) = &input.folder {
            if let Some(previous) = &row.folder
                && folder_access(&row) != Some(WorkingFolderAccess::Granted)
            {
                followers = self.chat.followers(&row.id, previous)?;
            }
            row.folder_trusted = true;
            row.folder = folder
                .as_deref()
                .map(|path| self.folder(path))
                .transpose()?;
        }
        if let Some(stores) = &input.attached_store_ids {
            row.attached_store_ids = self.stores(stores)?;
        }
        row.updated_at = self.clock.now();
        let saved = self.save(&row)?;
        self.chat.follow_project(&followers, &row)?;
        Ok(saved)
    }

    pub fn remove(&self, id: &ProjectId) -> Result<(), AppError> {
        let row = self.row(id)?;
        self.chat.detach_project(&row)?;
        self.read(|repositories| Ok(repositories.projects.remove(&row.id)?))?;
        self.folders.remove(&row.id);
        Ok(())
    }

    pub fn move_conversation(
        &self,
        input: &MoveConversationInput,
    ) -> Result<ConversationDto, AppError> {
        let target = input.project_id.map(|id| self.row(&id)).transpose()?;
        self.chat
            .move_to_project(&input.conversation_id, target.as_ref())
    }

    pub fn files(&self, id: &ProjectId) -> Result<Vec<ProjectFileDto>, AppError> {
        let row = self.row(id)?;
        Ok(self.folders.files(&row.id))
    }

    pub async fn add_files(&self, id: &ProjectId) -> Result<Vec<ProjectFileDto>, AppError> {
        let row = self.row(id)?;
        let picker = self.picker.as_ref().ok_or_else(|| {
            AppError::new(AppErrorCode::NotImplemented, PROJECT_PICKER_UNAVAILABLE)
        })?;
        let sources: Vec<PathBuf> = picker
            .pick(VectorSourceKind::File)
            .await?
            .into_iter()
            .map(PathBuf::from)
            .collect();
        let folders = self.folders.clone();
        tokio::task::spawn_blocking(move || {
            if sources.is_empty() {
                Ok(folders.files(&row.id))
            } else {
                folders.import(&row.id, &sources)
            }
        })
        .await
        .map_err(|_| {
            AppError::new(
                AppErrorCode::NativeError,
                crate::projects::PROJECT_FILE_FAILED,
            )
        })?
    }

    pub fn remove_file(&self, id: &ProjectId, name: &str) -> Result<(), AppError> {
        let row = self.row(id)?;
        self.folders.remove_file(&row.id, name)
    }
}

#[cfg(test)]
mod tests;
