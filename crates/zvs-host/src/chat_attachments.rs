use std::path::{Path, PathBuf};

use zvs_contract::attachments::{AttachmentImageIssue, ChatAttachmentsDto, FileAttachmentDto};
use zvs_contract::{AppError, AppErrorCode, DocumentKind, IMAGES_MAX, Validate};

use crate::artifacts::ArtifactStore;
use crate::conversations::ATTACHMENTS_DIR;
use crate::documents::service::read_source;
use crate::documents::{DOCUMENT_OPEN_MAX, Detection, DocumentService, detect};
use crate::images::ImageLoader;
use crate::platform::long_path::extended;
use crate::workspace::canonical;

pub(crate) const ATTACHMENT_UNAVAILABLE: &str = "Не удалось открыть вложение";
const ATTACHMENT_IMPORT_FAILED: &str = "Не удалось прикрепить файл";

fn unavailable() -> AppError {
    AppError::new(AppErrorCode::NotFound, ATTACHMENT_UNAVAILABLE)
}

pub(crate) fn folder(store: &ArtifactStore, owner: &str) -> Option<PathBuf> {
    crate::conversations::is_owner(owner)
        .then(|| store.root().join(owner).join(ATTACHMENTS_DIR).join("files"))
}

fn path_in(folder: &Path, file: &FileAttachmentDto) -> PathBuf {
    folder.join(file.id.to_string()).join(&file.name)
}

pub(crate) fn resolve(
    store: &ArtifactStore,
    owner: &str,
    file: &FileAttachmentDto,
) -> Result<PathBuf, AppError> {
    file.validate()?;
    let folder = folder(store, owner).ok_or_else(unavailable)?;
    let root = canonical(&extended(store.root())).map_err(|_| unavailable())?;
    let tail = folder
        .strip_prefix(store.root())
        .map_err(|_| unavailable())?;
    let expected = path_in(&root.join(tail), file);
    let path = canonical(&extended(&expected)).map_err(|_| unavailable())?;
    if path != expected || !extended(&path).is_file() {
        return Err(unavailable());
    }
    Ok(path)
}

pub(crate) fn with_paths(
    mut content: String,
    folder: Option<&Path>,
    files: &[FileAttachmentDto],
) -> String {
    if let Some(folder) = folder {
        for file in files {
            if !content.is_empty() {
                content.push('\n');
            }
            content.push_str("Attachment: ");
            content.push_str(
                &path_in(folder, file)
                    .to_string_lossy()
                    .replace(std::path::MAIN_SEPARATOR, "/"),
            );
        }
    }
    content
}

pub(crate) fn import(
    loader: &ImageLoader,
    documents: &DocumentService,
    owner: &str,
    paths: &[String],
    supports_images: bool,
    image_count: usize,
) -> Result<ChatAttachmentsDto, AppError> {
    let mut result = ChatAttachmentsDto::default();
    if paths.is_empty() {
        return Ok(result);
    }
    let store = loader.store();
    let folder = folder(store, owner).ok_or_else(unavailable)?;
    let save_error = || AppError::new(AppErrorCode::Unknown, ATTACHMENT_IMPORT_FAILED);
    let mut image_paths = Vec::new();
    let mut written = Vec::new();
    let imported = (|| {
        for path in paths {
            let source = documents.resolve_user_path(path)?;
            let bytes = read_source(source.clone(), DOCUMENT_OPEN_MAX)?;
            if matches!(detect(&source, &bytes)?, Detection::Native(kind) if kind.kind == DocumentKind::Image)
            {
                if !supports_images {
                    result.image_issue = Some(AttachmentImageIssue::UnsupportedProvider);
                } else if image_count + image_paths.len() >= IMAGES_MAX {
                    result.image_issue = Some(AttachmentImageIssue::Limit);
                } else {
                    image_paths.push(source.to_string_lossy().into_owned());
                }
                continue;
            }
            let name = source
                .file_name()
                .and_then(|name| name.to_str())
                .ok_or_else(save_error)?;
            let file = FileAttachmentDto {
                id: uuid::Uuid::new_v4(),
                name: name.to_owned(),
            };
            file.validate()?;
            let target = path_in(&folder, &file);
            let directory = target.parent().ok_or_else(save_error)?;
            let owner_folder = folder
                .parent()
                .and_then(Path::parent)
                .ok_or_else(save_error)?;
            crate::chat_files::within_quota(
                owner_folder,
                &[(target.clone(), Some(bytes.len() as u64))],
            )?;
            loader.folder(owner)?;
            match std::fs::create_dir(extended(&folder)) {
                Ok(()) => {}
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(_) => return Err(save_error()),
            }
            let root = canonical(&extended(store.root())).map_err(|_| save_error())?;
            let tail = folder
                .strip_prefix(store.root())
                .map_err(|_| save_error())?;
            if canonical(&extended(&folder)).map_err(|_| save_error())? != root.join(tail) {
                return Err(save_error());
            }
            std::fs::create_dir(extended(directory)).map_err(|_| save_error())?;
            written.push(target.clone());
            std::fs::write(extended(&target), bytes).map_err(|_| save_error())?;
            result.files.push(file);
        }
        if !image_paths.is_empty() {
            result.images = loader.import(owner, &image_paths)?;
        }
        Ok(result)
    })();
    if imported.is_err() {
        for path in written {
            let _ = std::fs::remove_file(extended(&path));
            if let Some(directory) = path.parent() {
                let _ = std::fs::remove_dir(extended(directory));
            }
        }
    }
    imported
}
