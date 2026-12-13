use serde::{Deserialize, Serialize};

use crate::validate::{Validate, check, invalid};
use crate::{AppError, ConversationId, ImageAttachmentDto, ProviderId};

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileAttachmentDto {
    #[cfg_attr(feature = "schema", schemars(with = "String"))]
    #[serde(with = "crate::ids::wire_uuid")]
    pub id: uuid::Uuid,
    pub name: String,
}

impl Validate for FileAttachmentDto {
    fn validate(&self) -> Result<(), AppError> {
        check::non_empty("name", &self.name)?;
        check::max_len("name", &self.name, 255)?;
        if matches!(self.name.as_str(), "." | "..")
            || self.name.contains(['/', '\\', ':'])
            || self.name.chars().any(char::is_control)
            || self.name.ends_with(['.', ' '])
        {
            return Err(invalid("name", "fileName"));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatAttachmentInput {
    pub id: ConversationId,
    pub provider_id: ProviderId,
    pub image_count: usize,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub paths: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<AttachmentSource>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AttachmentSource {
    Clipboard,
}

impl Validate for ChatAttachmentInput {
    fn validate(&self) -> Result<(), AppError> {
        if self.source.is_some() && !self.paths.is_empty() {
            return Err(invalid("source", "exclusive"));
        }
        if self.image_count > crate::IMAGES_MAX {
            return Err(invalid("imageCount", "maximum"));
        }
        for path in &self.paths {
            check::non_empty("paths", path)?;
            check::max_len("paths", path, crate::DOCUMENT_PATH_MAX)?;
            if path.contains('\0') {
                return Err(invalid("paths", "path"));
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatAttachmentsDto {
    pub images: Vec<ImageAttachmentDto>,
    pub files: Vec<FileAttachmentDto>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_issue: Option<AttachmentImageIssue>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AttachmentImageIssue {
    UnsupportedProvider,
    Limit,
}

impl Validate for ChatAttachmentsDto {
    fn validate(&self) -> Result<(), AppError> {
        crate::images::validate_images(&self.images)?;
        self.files.validate()
    }
}
