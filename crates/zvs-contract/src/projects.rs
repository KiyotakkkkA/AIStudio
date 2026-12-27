use serde::{Deserialize, Serialize};

use crate::chat::ATTACHED_STORES_MAX;
use crate::errors::AppError;
use crate::folders::{WorkingFolderAccess, check_folder_path};
use crate::ids::{ConversationId, ProjectId, VectorStoreId};
use crate::primitives::Timestamp;
use crate::validate::{Validate, check, invalid, no_refinements};

pub const PROJECT_NAME_MAX: usize = 100;
pub const PROJECT_DESCRIPTION_MAX: usize = 500;
pub const PROJECT_INSTRUCTIONS_MAX: usize = 16_000;
pub const PROJECT_FILES_MAX: usize = 200;
pub const PROJECT_FILE_NAME_MAX: usize = 200;

pub fn is_project_file_name(name: &str) -> bool {
    !name.trim().is_empty()
        && name.encode_utf16().count() <= PROJECT_FILE_NAME_MAX
        && !name.starts_with(['.', ' '])
        && !name.ends_with(['.', ' '])
        && !name
            .chars()
            .any(|character| character.is_control() || "<>\"|?*:/\\".contains(character))
}

pub(crate) fn check_file_name(field: &str, name: &str) -> Result<(), AppError> {
    if is_project_file_name(name) {
        Ok(())
    } else {
        Err(invalid(field, "fileName"))
    }
}

fn check_stores(stores: &[VectorStoreId]) -> Result<(), AppError> {
    if stores.len() > ATTACHED_STORES_MAX {
        Err(invalid("attachedStoreIds", "max"))
    } else {
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDto {
    pub id: ProjectId,
    pub name: String,
    pub description: String,
    pub instructions: String,
    #[serde(deserialize_with = "crate::wire::nullable")]
    pub folder: Option<String>,
    #[serde(deserialize_with = "crate::wire::nullable")]
    pub folder_access: Option<WorkingFolderAccess>,
    pub attached_store_ids: Vec<VectorStoreId>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

impl Validate for ProjectDto {
    fn validate(&self) -> Result<(), AppError> {
        check::trimmed_name("name", &self.name, PROJECT_NAME_MAX)?;
        check::max_len("description", &self.description, PROJECT_DESCRIPTION_MAX)?;
        check::max_len("instructions", &self.instructions, PROJECT_INSTRUCTIONS_MAX)?;
        if let Some(folder) = &self.folder {
            check_folder_path("folder", folder)?;
        }
        if self.folder.is_some() != self.folder_access.is_some() {
            return Err(invalid("folderAccess", "folderAccess"));
        }
        check_stores(&self.attached_store_ids)?;
        check::timestamp("createdAt", self.created_at)?;
        check::timestamp("updatedAt", self.updated_at)
    }
}

pub type ProjectsListOutput = Vec<ProjectDto>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRef {
    pub id: ProjectId,
}

no_refinements!(ProjectRef);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectInput {
    pub name: String,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub description: Option<String>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub instructions: Option<String>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub folder: Option<String>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub attached_store_ids: Option<Vec<VectorStoreId>>,
}

impl CreateProjectInput {
    pub fn new(name: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            description: None,
            instructions: None,
            folder: None,
            attached_store_ids: None,
        }
    }
}

impl Validate for CreateProjectInput {
    fn validate(&self) -> Result<(), AppError> {
        check::trimmed_name("name", &self.name, PROJECT_NAME_MAX)?;
        check_texts(self.description.as_deref(), self.instructions.as_deref())?;
        if let Some(folder) = &self.folder {
            check_folder_path("folder", folder)?;
        }
        check_stores(self.attached_store_ids.as_deref().unwrap_or_default())
    }
}

fn check_texts(description: Option<&str>, instructions: Option<&str>) -> Result<(), AppError> {
    if let Some(description) = description {
        check::max_len("description", description, PROJECT_DESCRIPTION_MAX)?;
    }
    if let Some(instructions) = instructions {
        check::max_len("instructions", instructions, PROJECT_INSTRUCTIONS_MAX)?;
    }
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProjectInput {
    pub id: ProjectId,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub name: Option<String>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub description: Option<String>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub instructions: Option<String>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::optional_nullable"
    )]
    pub folder: Option<Option<String>>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub attached_store_ids: Option<Vec<VectorStoreId>>,
}

impl UpdateProjectInput {
    pub const fn new(id: ProjectId) -> Self {
        Self {
            id,
            name: None,
            description: None,
            instructions: None,
            folder: None,
            attached_store_ids: None,
        }
    }
}

impl Validate for UpdateProjectInput {
    fn validate(&self) -> Result<(), AppError> {
        if let Some(name) = &self.name {
            check::trimmed_name("name", name, PROJECT_NAME_MAX)?;
        }
        check_texts(self.description.as_deref(), self.instructions.as_deref())?;
        if let Some(Some(folder)) = &self.folder {
            check_folder_path("folder", folder)?;
        }
        check_stores(self.attached_store_ids.as_deref().unwrap_or_default())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveConversationInput {
    pub conversation_id: ConversationId,
    #[serde(deserialize_with = "crate::wire::nullable")]
    pub project_id: Option<ProjectId>,
}

no_refinements!(MoveConversationInput);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFileDto {
    pub name: String,
    pub size: u64,
    pub modified_at: Timestamp,
}

impl Validate for ProjectFileDto {
    fn validate(&self) -> Result<(), AppError> {
        check_file_name("name", &self.name)?;
        check::safe_integer("size", self.size)?;
        check::timestamp("modifiedAt", self.modified_at)
    }
}

pub type ProjectFilesOutput = Vec<ProjectFileDto>;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFileRef {
    pub id: ProjectId,
    pub name: String,
}

impl Validate for ProjectFileRef {
    fn validate(&self) -> Result<(), AppError> {
        check_file_name("name", &self.name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn project_files_are_flat_names() {
        for good in ["brief.pdf", "План работ.docx", "README"] {
            assert!(is_project_file_name(good), "{good}");
        }
        for bad in ["", " ", "../a.md", "a/b.md", "a\\b.md", ".env", "a.", "c:a"] {
            assert!(!is_project_file_name(bad), "{bad}");
        }
    }

    #[test]
    fn an_update_tells_a_kept_folder_from_a_removed_one() {
        let id = "0199aa11-9999-7111-8111-111111111111";
        let kept: UpdateProjectInput =
            serde_json::from_value(serde_json::json!({ "id": id })).expect("parses");
        assert_eq!(kept.folder, None);
        let removed: UpdateProjectInput =
            serde_json::from_value(serde_json::json!({ "id": id, "folder": null }))
                .expect("parses");
        assert_eq!(removed.folder, Some(None));
    }
}
