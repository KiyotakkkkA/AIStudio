use std::sync::Arc;

use async_trait::async_trait;
use zvs_contract::{AppError, AppErrorCode, VectorSourceKind};

pub const SAVE_DIALOG_UNAVAILABLE: &str = "Окно сохранения файла недоступно";

#[derive(Default)]
pub enum ClipboardAttachments {
    #[default]
    Empty,
    Files(Vec<String>),
    Png(Vec<u8>),
}

#[async_trait]
pub trait PickerPort: Send + Sync {
    async fn pick(&self, kind: VectorSourceKind) -> Result<Vec<String>, AppError>;

    fn clipboard_attachments(&self) -> Result<ClipboardAttachments, AppError> {
        Ok(ClipboardAttachments::Empty)
    }

    async fn pick_executable(&self) -> Result<Option<String>, AppError> {
        Err(AppError::new(
            AppErrorCode::NotImplemented,
            "Окно выбора приложения недоступно",
        ))
    }

    async fn pick_pdfs(&self) -> Result<Vec<String>, AppError> {
        self.pick(VectorSourceKind::File).await
    }

    async fn save_as(&self, _suggested_name: &str) -> Result<Option<String>, AppError> {
        Err(AppError::new(
            AppErrorCode::NotImplemented,
            SAVE_DIALOG_UNAVAILABLE,
        ))
    }
}

pub type SharedPicker = Arc<dyn PickerPort>;
