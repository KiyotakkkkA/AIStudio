use std::sync::Arc;

use zvs_contract::{
    AppError, AppErrorCode, ClearMemoryInput, ConversationId, CreateMemoryInput,
    MEMORY_ACCOUNT_MAX, MEMORY_CONVERSATION_MAX, MEMORY_PROJECT_MAX, MemoryChatDto, MemoryDto,
    MemoryId, MemoryProjectDto, MemoryScope, MemorySource, MoveMemoryInput, ProjectId,
    UpdateMemoryInput, Validate, check_memory_content,
};

use super::chat::CONVERSATION_NOT_FOUND;
use super::projects::PROJECT_NOT_FOUND;
use crate::data::schema::{ConversationRow, MemoryRow, ProjectRow};
use crate::data::{DataError, Database, Repositories};
use crate::platform::clock::SharedClock;
use crate::platform::ids::new_id;

pub const MEMORY_ENABLED_KEY: &str = "memory.enabled";
pub const MEMORY_MODEL_KEY: &str = "memory.model";
pub const MEMORY_NOT_FOUND: &str = "Запись памяти не найдена";
pub const ACCOUNT_MEMORY_FULL: &str = "Достигнут лимит записей общей памяти";
pub const PROJECT_MEMORY_FULL: &str = "Достигнут лимит записей памяти проекта";
pub const CONVERSATION_MEMORY_FULL: &str = "Достигнут лимит записей памяти диалога";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MemorySwitches {
    pub enabled: bool,
    pub model: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct MemorySnapshot {
    pub project_id: Option<String>,
    pub account: Vec<MemoryRow>,
    pub project: Vec<MemoryRow>,
    pub conversation: Vec<MemoryRow>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SavedMemory {
    pub row: MemoryRow,
    pub created: bool,
}

#[derive(Clone)]
pub struct MemoryService {
    database: Arc<Database>,
    clock: SharedClock,
}

pub fn normalise(content: &str) -> String {
    content.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn same_fact(left: &str, right: &str) -> bool {
    left.to_lowercase() == right.to_lowercase()
}

fn not_found() -> AppError {
    AppError::new(AppErrorCode::NotFound, MEMORY_NOT_FOUND)
}

fn chat_dto(row: &ConversationRow) -> Option<MemoryChatDto> {
    ConversationId::parse(&row.id).map(|id| MemoryChatDto {
        id,
        title: row.title.clone(),
    })
}

fn project_dto(row: &ProjectRow) -> Option<MemoryProjectDto> {
    ProjectId::parse(&row.id).map(|id| MemoryProjectDto {
        id,
        name: row.name.clone(),
    })
}

fn memory_dto(
    row: MemoryRow,
    conversations: &[ConversationRow],
    projects: &[ProjectRow],
) -> Result<MemoryDto, AppError> {
    let conversation = row.conversation_id.as_deref().and_then(|owner| {
        conversations
            .iter()
            .find(|conversation| conversation.id == owner)
            .and_then(chat_dto)
    });
    let project = row.project_id.as_deref().and_then(|owner| {
        projects
            .iter()
            .find(|project| project.id == owner)
            .and_then(project_dto)
    });
    if (row.scope == MemoryScope::Conversation && conversation.is_none())
        || (row.scope == MemoryScope::Project && project.is_none())
    {
        return Err(not_found());
    }
    Ok(MemoryDto {
        id: MemoryId::parse(&row.id).ok_or_else(not_found)?,
        scope: row.scope,
        conversation,
        project,
        content: row.content,
        source: row.source,
        created_at: row.created_at,
        updated_at: row.updated_at,
    })
}

fn scope_rows(
    repositories: &Repositories<'_>,
    scope: MemoryScope,
    owner: Option<&str>,
) -> Result<Vec<MemoryRow>, DataError> {
    let missing = |message: &str| AppError::new(AppErrorCode::NotFound, message);
    match scope {
        MemoryScope::Account => Ok(repositories.memory.list_account()?),
        MemoryScope::Project => {
            let id = owner.ok_or_else(|| missing(PROJECT_NOT_FOUND))?;
            if repositories.projects.get(id)?.is_none() {
                return Err(missing(PROJECT_NOT_FOUND).into());
            }
            Ok(repositories.memory.list_project(id)?)
        }
        MemoryScope::Conversation => {
            let id = owner.ok_or_else(|| missing(CONVERSATION_NOT_FOUND))?;
            if repositories.chat.get(id)?.is_none() {
                return Err(missing(CONVERSATION_NOT_FOUND).into());
            }
            Ok(repositories.memory.list_conversation(id)?)
        }
    }
}

fn check_room(scope: MemoryScope, used: usize) -> Result<(), AppError> {
    let (cap, full) = match scope {
        MemoryScope::Account => (MEMORY_ACCOUNT_MAX, ACCOUNT_MEMORY_FULL),
        MemoryScope::Project => (MEMORY_PROJECT_MAX, PROJECT_MEMORY_FULL),
        MemoryScope::Conversation => (MEMORY_CONVERSATION_MAX, CONVERSATION_MEMORY_FULL),
    };
    if used >= cap {
        Err(AppError::new(AppErrorCode::Conflict, full))
    } else {
        Ok(())
    }
}

fn owner(conversation: Option<ConversationId>, project: Option<ProjectId>) -> Option<String> {
    conversation
        .map(|id| id.to_string())
        .or_else(|| project.map(|id| id.to_string()))
}

impl MemoryService {
    pub fn new(database: Arc<Database>, clock: SharedClock) -> Self {
        Self { database, clock }
    }

    fn read<T>(
        &self,
        work: impl FnOnce(&Repositories<'_>) -> Result<T, DataError>,
    ) -> Result<T, AppError> {
        self.database
            .with_connection(|connection| work(&Repositories::new(connection)))
    }

    fn dto(&self, row: MemoryRow) -> Result<MemoryDto, AppError> {
        let (conversation, project) = self.read(|repositories| {
            Ok((
                match row.conversation_id.as_deref() {
                    Some(id) => repositories.chat.get(id)?,
                    None => None,
                },
                match row.project_id.as_deref() {
                    Some(id) => repositories.projects.get(id)?,
                    None => None,
                },
            ))
        })?;
        memory_dto(row, conversation.as_slice(), project.as_slice())
    }

    pub fn switches(&self) -> Result<MemorySwitches, AppError> {
        self.read(|repositories| {
            let flag = |key: &str| -> Result<bool, DataError> {
                Ok(repositories
                    .settings
                    .get(key)?
                    .and_then(|row| serde_json::from_str::<bool>(&row.value).ok())
                    .unwrap_or(true))
            };
            Ok(MemorySwitches {
                enabled: flag(MEMORY_ENABLED_KEY)?,
                model: flag(MEMORY_MODEL_KEY)?,
            })
        })
    }

    pub fn list(&self) -> Result<Vec<MemoryDto>, AppError> {
        let (rows, conversations, projects) = self.read(|repositories| {
            Ok((
                repositories.memory.list()?,
                repositories.chat.list()?,
                repositories.projects.list()?,
            ))
        })?;
        rows.into_iter()
            .map(|row| memory_dto(row, &conversations, &projects))
            .collect()
    }

    pub fn snapshot(&self, conversation_id: &str) -> Result<MemorySnapshot, AppError> {
        let project = self.read(|repositories| {
            Ok(repositories
                .projects
                .of_conversation(conversation_id)?
                .map(|project| project.id))
        })?;
        self.snapshot_in(conversation_id, project)
    }

    pub fn snapshot_in(
        &self,
        conversation_id: &str,
        project_id: Option<String>,
    ) -> Result<MemorySnapshot, AppError> {
        self.read(|repositories| {
            Ok(MemorySnapshot {
                account: repositories.memory.list_account()?,
                project: match project_id.as_deref() {
                    Some(id) => repositories.memory.list_project(id)?,
                    None => Vec::new(),
                },
                conversation: repositories.memory.list_conversation(conversation_id)?,
                project_id,
            })
        })
    }

    pub fn create(&self, input: &CreateMemoryInput) -> Result<MemoryDto, AppError> {
        input.validate()?;
        let owner = owner(input.conversation_id, input.project_id);
        let saved = self.save(
            input.scope,
            owner.as_deref(),
            &input.content,
            MemorySource::User,
        )?;
        self.dto(saved.row)
    }

    pub fn save(
        &self,
        scope: MemoryScope,
        owner: Option<&str>,
        content: &str,
        source: MemorySource,
    ) -> Result<SavedMemory, AppError> {
        let content = normalise(content);
        check_memory_content("content", &content)?;
        let now = self.clock.now();
        self.database.transaction(|transaction| {
            let repositories = Repositories::new(transaction);
            let existing = scope_rows(&repositories, scope, owner)?;
            if let Some(duplicate) = existing
                .iter()
                .find(|row| same_fact(&row.content, &content))
            {
                let row = repositories
                    .memory
                    .update_content(&duplicate.id, &duplicate.content, now)?
                    .ok_or_else(not_found)?;
                return Ok(SavedMemory {
                    row,
                    created: false,
                });
            }
            check_room(scope, existing.len())?;
            let owned = |kind| owner.filter(|_| scope == kind).map(str::to_owned);
            let row = repositories.memory.create(&MemoryRow {
                id: new_id().hyphenated().to_string(),
                scope,
                conversation_id: owned(MemoryScope::Conversation),
                project_id: owned(MemoryScope::Project),
                content: content.clone(),
                source,
                created_at: now,
                updated_at: now,
            })?;
            Ok(SavedMemory { row, created: true })
        })
    }

    pub fn relocate(
        &self,
        id: &str,
        scope: MemoryScope,
        owner: Option<&str>,
    ) -> Result<MemoryRow, AppError> {
        let now = self.clock.now();
        self.database.transaction(|transaction| {
            let repositories = Repositories::new(transaction);
            let row = repositories.memory.find(id)?.ok_or_else(not_found)?;
            let existing = scope_rows(&repositories, scope, owner)?;
            if existing.iter().any(|other| other.id == row.id) {
                return Ok(row);
            }
            if let Some(duplicate) = existing
                .iter()
                .find(|other| same_fact(&other.content, &row.content))
            {
                repositories.memory.remove(&row.id)?;
                return Ok(repositories
                    .memory
                    .update_content(&duplicate.id, &duplicate.content, now)?
                    .ok_or_else(not_found)?);
            }
            check_room(scope, existing.len())?;
            Ok(repositories
                .memory
                .move_to(id, scope, owner, now)?
                .ok_or_else(not_found)?)
        })
    }

    pub fn move_fact(&self, input: &MoveMemoryInput) -> Result<MemoryDto, AppError> {
        input.validate()?;
        let owner = owner(input.conversation_id, input.project_id);
        let row = self.relocate(&input.id.to_string(), input.scope, owner.as_deref())?;
        self.dto(row)
    }

    pub fn update(&self, input: &UpdateMemoryInput) -> Result<MemoryDto, AppError> {
        input.validate()?;
        let row = self.rewrite(&input.id.to_string(), &input.content)?;
        self.dto(row)
    }

    pub fn rewrite(&self, id: &str, content: &str) -> Result<MemoryRow, AppError> {
        let content = normalise(content);
        check_memory_content("content", &content)?;
        let now = self.clock.now();
        self.read(|repositories| Ok(repositories.memory.update_content(id, &content, now)?))?
            .ok_or_else(not_found)
    }

    pub fn remove(&self, id: &str) -> Result<(), AppError> {
        if self.read(|repositories| Ok(repositories.memory.remove(id)?))? {
            Ok(())
        } else {
            Err(not_found())
        }
    }

    pub fn clear(&self, input: &ClearMemoryInput) -> Result<(), AppError> {
        input.validate()?;
        self.read(|repositories| {
            match (input.conversation_id, input.project_id) {
                (Some(id), _) => repositories.memory.clear_conversation(&id.to_string())?,
                (None, Some(id)) => repositories.memory.clear_project(&id.to_string())?,
                (None, None) => repositories.memory.clear_account()?,
            };
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests;
