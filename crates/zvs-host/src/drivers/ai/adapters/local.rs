use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use futures::{StreamExt, TryStreamExt, stream};
use serde_json::json;
use tokio_util::sync::CancellationToken;
use zvs_contract::{AdapterFamily, AppError, AppErrorCode, DownloadItemKind, ModelCapability};

use super::OPENAI_COMPATIBLE_CAPABILITIES;
use crate::downloads::curated::provider_models;
use crate::drivers::ai::capabilities::AdapterCapabilities;
use crate::drivers::ai::errors::cancelled;
use crate::drivers::ai::ports::{
    DeltaStream, DiscoveredModel, EmbeddingDriver, GenerateRequest, GenerateResult, SharedTextDriver,
    TextGenerationDriver,
};
use crate::platform::logger::{LogLevel, SharedLogger};
use crate::platform::paths::DownloadKind;

pub const LOCAL_CAPABILITIES: AdapterCapabilities = AdapterCapabilities {
    family: AdapterFamily::Local,
    ..OPENAI_COMPATIBLE_CAPABILITIES
};

pub const NO_ENGINE_MESSAGE: &str = "Локальный движок эмбеддингов не подключён";

#[async_trait]
pub trait LocalModelEngine: Send + Sync {
    async fn text_driver(
        &self,
        _model: &str,
        _cancel: &CancellationToken,
    ) -> Result<SharedTextDriver, AppError> {
        Err(no_text_engine())
    }

    async fn embed(
        &self,
        model_name: &str,
        texts: &[String],
        cancel: &CancellationToken,
    ) -> Result<Vec<Vec<f32>>, AppError>;
}

fn no_text_engine() -> AppError {
    AppError::new(
        AppErrorCode::Conflict,
        "Локальный движок генерации не подключён",
    )
}

pub type SharedModelStore = Arc<FileSystemModelStore>;
pub type SharedModelEngine = Arc<dyn LocalModelEngine>;

pub struct FileSystemModelStore {
    root: PathBuf,
}

impl FileSystemModelStore {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    async fn list(
        &self,
        kind: DownloadItemKind,
        cancel: &CancellationToken,
    ) -> Result<Vec<DiscoveredModel>, AppError> {
        let folder = match kind {
            DownloadItemKind::Embedding => DownloadKind::Embedding,
            DownloadItemKind::Model => DownloadKind::Model,
            _ => return Ok(Vec::new()),
        };
        let directory = folder.dir(&self.root);
        let mut found = Vec::new();
        for item in provider_models(kind) {
            if cancel.is_cancelled() {
                return Err(cancelled());
            }
            let path = directory.join(&item.file_name);
            let Ok(metadata) = tokio::fs::symlink_metadata(&path).await else {
                continue;
            };
            if metadata.is_file() {
                let context_window = if kind == DownloadItemKind::Model {
                    crate::runtimes::gguf::context_window(&path).await.map(i64::from)
                } else {
                    None
                };
                found.push(DiscoveredModel {
                    context_window,
                    display_name: item.display_name,
                    family: Some("gguf".to_owned()),
                    capabilities: if kind == DownloadItemKind::Model {
                        vec![ModelCapability::Streaming, ModelCapability::Tools]
                    } else {
                        Vec::new()
                    },
                    size_bytes: i64::try_from(metadata.len()).ok(),
                    ..DiscoveredModel::named(item.file_name)
                });
            }
        }
        Ok(found)
    }
}

#[derive(Clone)]
pub struct LocalAdapter {
    store: SharedModelStore,
    engine: Option<SharedModelEngine>,
    logger: SharedLogger,
}

impl LocalAdapter {
    pub fn new(
        store: SharedModelStore,
        engine: Option<SharedModelEngine>,
        logger: SharedLogger,
    ) -> Self {
        Self {
            store,
            engine,
            logger,
        }
    }

    async fn text_driver(
        &self,
        model: &str,
        cancel: &CancellationToken,
    ) -> Result<SharedTextDriver, AppError> {
        if cancel.is_cancelled() {
            return Err(cancelled());
        }
        self.engine
            .as_ref()
            .ok_or_else(no_text_engine)?
            .text_driver(model, cancel)
            .await
    }
}

#[async_trait]
impl TextGenerationDriver for LocalAdapter {
    fn capabilities(&self) -> AdapterCapabilities {
        LOCAL_CAPABILITIES
    }

    async fn generate(
        &self,
        request: &GenerateRequest,
        cancel: &CancellationToken,
    ) -> Result<GenerateResult, AppError> {
        self.text_driver(&request.model, cancel)
            .await?
            .generate(request, cancel)
            .await
    }

    fn stream(&self, request: &GenerateRequest, cancel: &CancellationToken) -> DeltaStream {
        let adapter = self.clone();
        let request = request.clone();
        let cancel = cancel.clone();
        stream::once(async move {
            let driver = adapter.text_driver(&request.model, &cancel).await?;
            Ok::<_, AppError>(driver.stream(&request, &cancel))
        })
        .try_flatten()
        .boxed()
    }

    async fn list_models(
        &self,
        cancel: &CancellationToken,
    ) -> Result<Vec<DiscoveredModel>, AppError> {
        self.store.list(DownloadItemKind::Model, cancel).await
    }
}

#[async_trait]
impl EmbeddingDriver for LocalAdapter {
    fn capabilities(&self) -> AdapterCapabilities {
        LOCAL_CAPABILITIES
    }

    async fn embed(
        &self,
        texts: &[String],
        model: &str,
        cancel: &CancellationToken,
    ) -> Result<Vec<Vec<f32>>, AppError> {
        if cancel.is_cancelled() {
            return Err(cancelled());
        }
        let Some(engine) = &self.engine else {
            return Err(AppError::new(AppErrorCode::Conflict, NO_ENGINE_MESSAGE)
                .with_detail("family", "local")
                .with_detail("model", model)
                .with_detail("texts", texts.len()));
        };
        engine.embed(model, texts, cancel).await
    }

    fn dimensions(&self) -> Option<usize> {
        None
    }

    async fn list_models(
        &self,
        cancel: &CancellationToken,
    ) -> Result<Vec<DiscoveredModel>, AppError> {
        let models = self.store.list(DownloadItemKind::Embedding, cancel).await?;
        self.logger.log(
            LogLevel::Debug,
            "ai",
            "Listed the local model files",
            &[("count", json!(models.len()))],
        );
        Ok(models)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;
    use crate::platform::logger::silent_logger;
    use crate::testing::{TemporaryDirectory, temporary_directory};

    fn put(workspace: &TemporaryDirectory, folder: &str, name: &str, bytes: usize) {
        let directory = workspace.join(folder);
        std::fs::create_dir_all(&directory).expect("a folder");
        std::fs::write(directory.join(name), vec![0_u8; bytes]).expect("a file");
    }

    fn store(workspace: &TemporaryDirectory) -> SharedModelStore {
        Arc::new(FileSystemModelStore::new(workspace.path()))
    }

    #[derive(Default)]
    struct RecordingEngine(Mutex<Vec<(String, Vec<String>)>>);

    #[async_trait]
    impl LocalModelEngine for RecordingEngine {
        async fn embed(
            &self,
            model_name: &str,
            texts: &[String],
            _cancel: &CancellationToken,
        ) -> Result<Vec<Vec<f32>>, AppError> {
            self.0
                .lock()
                .expect("calls")
                .push((model_name.to_owned(), texts.to_vec()));
            Ok(vec![vec![1.0, 0.0]])
        }
    }

    #[tokio::test]
    async fn discovery_only_lists_installed_entries_for_the_requested_category() {
        let workspace = temporary_directory("local-models-");
        put(&workspace, "embeddings", "bge-m3-FP16.gguf", 64);
        put(&workspace, "models", "bge-reranker-v2-m3-FP16.gguf", 32);
        std::fs::write(
            workspace.join("models").join("Qwen3.5-9B-Q4_K_M.gguf"),
            crate::runtimes::gguf::tests::fixture(262_144),
        )
        .expect("writes metadata");
        put(&workspace, "models", "Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf", 16);
        put(&workspace, "models", "ggml-small-q8_0.bin", 8);
        put(&workspace, "embeddings", "unknown.gguf", 8);
        let adapter = LocalAdapter::new(store(&workspace), None, silent_logger());
        let cancel = CancellationToken::new();
        let text = TextGenerationDriver::list_models(&adapter, &cancel)
            .await
            .expect("lists generation models");
        let vectors = EmbeddingDriver::list_models(&adapter, &cancel)
            .await
            .expect("lists embeddings");
        assert_eq!(text.len(), 1);
        assert_eq!(text[0].external_id, "Qwen3.5-9B-Q4_K_M.gguf");
        assert_eq!(text[0].context_window, Some(262_144));
        assert_eq!(vectors.len(), 1);
        assert_eq!(vectors[0].context_window, None);
        assert_eq!(vectors[0].external_id, "bge-m3-FP16.gguf");
        assert_eq!(vectors[0].size_bytes, Some(64));
    }

    #[tokio::test]
    async fn a_missing_downloads_folder_is_an_empty_list_not_a_failure() {
        let workspace = temporary_directory("local-models-");
        assert!(
            store(&workspace)
                .list(DownloadItemKind::Embedding, &CancellationToken::new())
                .await
                .expect("lists")
                .is_empty()
        );
    }

    #[tokio::test]
    async fn a_misplaced_embedding_is_not_discovered_in_the_generation_folder() {
        let workspace = temporary_directory("local-models-");
        put(&workspace, "models", "bge-m3-FP16.gguf", 16);
        for kind in [DownloadItemKind::Embedding, DownloadItemKind::Model] {
            let models = store(&workspace)
                .list(kind, &CancellationToken::new())
                .await
                .expect("lists");
            assert!(models.is_empty());
        }
    }

    #[tokio::test]
    async fn a_cancelled_listing_stops() {
        let workspace = temporary_directory("local-models-");
        put(&workspace, "models", "a.gguf", 1);
        let cancel = CancellationToken::new();
        cancel.cancel();
        let error = store(&workspace)
            .list(DownloadItemKind::Model, &cancel)
            .await
            .expect_err("cancelled");
        assert_eq!(error.code, AppErrorCode::RunCancelled);
    }

    #[tokio::test]
    async fn the_local_adapter_discovers_models_and_refuses_to_embed_until_an_engine_exists() {
        let workspace = temporary_directory("local-models-");
        put(&workspace, "embeddings", "bge-m3-FP16.gguf", 16);
        let adapter = LocalAdapter::new(store(&workspace), None, silent_logger());
        assert_eq!(EmbeddingDriver::capabilities(&adapter), LOCAL_CAPABILITIES);
        assert_eq!(adapter.dimensions(), None);
        assert_eq!(
            EmbeddingDriver::list_models(&adapter, &CancellationToken::new())
                .await
                .expect("lists")
                .len(),
            1
        );
        let error = adapter
            .embed(
                &["привет".to_owned()],
                "bge-m3-FP16.gguf",
                &CancellationToken::new(),
            )
            .await
            .expect_err("refuses");
        assert_eq!(error.code, AppErrorCode::Conflict);
        assert_eq!(error.message, NO_ENGINE_MESSAGE);
        assert_eq!(
            error.details.map(serde_json::Value::Object),
            Some(json!({ "family": "local", "model": "bge-m3-FP16.gguf", "texts": 1 }))
        );
    }

    #[tokio::test]
    async fn with_an_engine_attached_the_adapter_hands_the_model_name_straight_to_it() {
        let workspace = temporary_directory("local-models-");
        put(&workspace, "embeddings", "bge-m3-FP16.gguf", 16);
        let engine = Arc::new(RecordingEngine::default());
        let adapter =
            LocalAdapter::new(store(&workspace), Some(engine.clone()), silent_logger());
        let vectors = adapter
            .embed(
                &["привет".to_owned()],
                "bge-m3-FP16.gguf",
                &CancellationToken::new(),
            )
            .await
            .expect("embeds");
        assert_eq!(vectors, [vec![1.0, 0.0]]);
        assert_eq!(
            *engine.0.lock().expect("calls"),
            [("bge-m3-FP16.gguf".to_owned(), vec!["привет".to_owned()])]
        );
        let cancel = CancellationToken::new();
        cancel.cancel();
        assert_eq!(
            adapter
                .embed(&["x".to_owned()], "m", &cancel)
                .await
                .expect_err("cancelled")
                .code,
            AppErrorCode::RunCancelled
        );
    }

}
