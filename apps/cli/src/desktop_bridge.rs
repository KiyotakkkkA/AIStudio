use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};

use serde_json::{Value, json};
use tokio::sync::{Mutex as AsyncMutex, mpsc};
use zvs_contract::{
    AccountFamily, AdapterFamily, AppError, AppErrorCode, ProviderId, ProviderSummaryDto,
};

use crate::link::{Incoming, PipeLink};

#[derive(Default)]
struct Routes {
    providers: HashSet<ProviderId>,
    dialogs: HashSet<String>,
    runs: HashMap<String, zvs_contract::StreamId>,
}

pub(crate) struct DesktopBridge {
    link: AsyncMutex<Option<PipeLink>>,
    routes: Arc<Mutex<Routes>>,
    incoming: mpsc::UnboundedSender<Incoming>,
    cache: PathBuf,
    root: PathBuf,
    catalog: Mutex<HashMap<ProviderId, zvs_contract::ProviderDto>>,
}

fn value_id<'a>(payload: &'a Value, field: &str) -> Option<&'a str> {
    payload.get(field).and_then(Value::as_str)
}

impl DesktopBridge {
    pub(crate) fn new(incoming: mpsc::UnboundedSender<Incoming>, root: PathBuf) -> Arc<Self> {
        let cache = root.join("desktop-models.json");
        let catalog: HashMap<ProviderId, zvs_contract::ProviderDto> = std::fs::read(&cache)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let routes = Routes {
            providers: catalog.keys().copied().collect(),
            ..Routes::default()
        };
        Arc::new(Self {
            link: AsyncMutex::default(),
            routes: Arc::new(Mutex::new(routes)),
            incoming,
            cache,
            root,
            catalog: Mutex::new(catalog),
        })
    }

    fn save_mcp(&self, result: &Value) -> Result<(), AppError> {
        let server: zvs_contract::McpServerDto = serde_json::from_value(result.clone())
            .map_err(|_| AppError::new(AppErrorCode::Unknown, crate::copy::BOOT_FAILED))?;
        let settings = zvs_contract::CreateMcpServerInput {
            name: server.name,
            namespace: Some(server.namespace.clone()),
            transport: server.transport,
            command: server.command.map(Some),
            args: Some(server.args),
            env: Some(server.env),
            url: server.url.map(Some),
            headers: Some(server.headers),
            enabled: Some(server.enabled),
            startup: Some(server.startup),
        };
        let value = toml::Value::try_from(settings)
            .map_err(|_| AppError::new(AppErrorCode::Unknown, crate::copy::BOOT_FAILED))?;
        crate::boot::update_config(&self.root, |config| {
            config.mcp.insert(server.namespace, value);
        })
        .map_err(|_| AppError::new(AppErrorCode::Unknown, crate::copy::BOOT_FAILED))
    }

    pub(crate) async fn restore_mcp(
        &self,
        host: &zvs_host::cli::local::LocalHost,
    ) -> Result<(), AppError> {
        let config = crate::boot::load_config(&self.root)
            .map_err(|_| AppError::new(AppErrorCode::Unknown, crate::copy::BOOT_FAILED))?;
        let known: Vec<zvs_contract::McpServerDto> =
            serde_json::from_value(host.call("mcp.list", Value::Null).await?)
                .map_err(|_| AppError::new(AppErrorCode::Unknown, crate::copy::BOOT_FAILED))?;
        for (key, value) in config.mcp {
            if !value.is_table() || known.iter().any(|server| server.namespace == key) {
                continue;
            }
            let mut input: zvs_contract::CreateMcpServerInput = value.try_into().map_err(|_| {
                AppError::new(AppErrorCode::ValidationFailed, crate::copy::BOOT_FAILED)
            })?;
            input.namespace = Some(key);
            let server = host.call("cli.mcp.create", json!(input)).await?;
            self.save_mcp(&server)?;
        }
        Ok(())
    }

    fn cached_provider(&self, id: ProviderId) -> Option<zvs_contract::ProviderDto> {
        let mut provider = self
            .catalog
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&id)?
            .clone();
        for model in &mut provider.models {
            model.available = false;
            model.unavailable_reason = Some(crate::copy::BROWSER_DISCONNECTED.to_owned());
        }
        Some(provider)
    }

    fn cache_provider(&self, provider: zvs_contract::ProviderDto) {
        let mut catalog = self.catalog.lock().unwrap_or_else(PoisonError::into_inner);
        catalog.insert(provider.summary.id, provider);
        if let Ok(bytes) = serde_json::to_vec(&*catalog) {
            let _ = crate::boot::write_private(&self.cache, &bytes);
        }
    }
    async fn vector_read<T: serde::de::DeserializeOwned>(
        &self,
        channel: &str,
        conversation: Option<&str>,
        store_id: &str,
        document_id: &str,
        indices: &[u64],
    ) -> Result<T, AppError> {
        let denied = || {
            AppError::new(
                AppErrorCode::PermissionDenied,
                zvs_host::cli::local::DESKTOP_REQUIRED,
            )
        };
        let conversation_id = conversation
            .and_then(zvs_contract::ConversationId::parse)
            .ok_or_else(denied)?;
        let store_id = zvs_contract::VectorStoreId::parse(store_id).ok_or_else(denied)?;
        let input = zvs_contract::CliVectorReadInput {
            conversation_id,
            chunks: zvs_contract::VectorChunksInput {
                store_id,
                document_id: document_id.to_owned(),
                indices: indices.to_vec(),
            },
        };
        let link = self.connection(false).await?;
        link.call_value("chat.conversations.get", json!({ "id": conversation_id }))
            .await?;
        let value = link.call_value(channel, json!(input)).await?;
        serde_json::from_value(value).map_err(|_| denied())
    }

    pub(crate) fn focus(&self) {
        if let Ok(link) = self.link.try_lock()
            && let Some(link) = &*link
        {
            link.focus_verification();
        }
    }

    async fn connection(&self, start: bool) -> Result<PipeLink, AppError> {
        let mut slot = self.link.lock().await;
        if let Some(link) = &*slot
            && !link.is_closed()
        {
            return Ok(link.clone());
        }
        let (link, mut events) = if start {
            crate::launch::connect_on_demand().await
        } else {
            crate::launch::connect().await
        }
        .map_err(|message| AppError::new(AppErrorCode::ProviderUnreachable, message))?;
        let link = link
            .into_pipe()
            .ok_or_else(|| AppError::new(AppErrorCode::Unknown, crate::copy::DISCONNECTED))?;
        *slot = Some(link.clone());
        let output = self.incoming.clone();
        let routes = self.routes.clone();
        tokio::spawn(async move {
            while let Some(event) = events.recv().await {
                if matches!(&event, Incoming::Closed) {
                    let streams = routes
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .runs
                        .drain()
                        .map(|(_, stream)| stream)
                        .collect();
                    let _ = output.send(Incoming::DesktopClosed(streams));
                    break;
                }
                if output.send(event).is_err() {
                    break;
                }
            }
        });
        Ok(link)
    }

    async fn providers(&self, payload: &Value) -> Result<Vec<ProviderSummaryDto>, AppError> {
        let link = self.connection(false).await?;
        let providers = link.call_value("providers.list", payload.clone()).await?;
        let mut providers: Vec<ProviderSummaryDto> = serde_json::from_value(providers)
            .map_err(|_| AppError::new(AppErrorCode::Unknown, crate::copy::DISCONNECTED))?;
        providers.retain(|provider| {
            matches!(
                provider.adapter,
                AdapterFamily::QwenWeb | AdapterFamily::ZaiWeb
            )
        });
        self.routes
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .providers
            .extend(providers.iter().map(|provider| provider.id));
        Ok(providers)
    }

    fn uses_desktop(&self, channel: &str, payload: &Value) -> bool {
        let routes = self.routes.lock().unwrap_or_else(PoisonError::into_inner);
        let provider = |key| {
            value_id(payload, key)
                .and_then(ProviderId::parse)
                .is_some_and(|id| routes.providers.contains(&id))
        };
        let dialog = |key| value_id(payload, key).is_some_and(|id| routes.dialogs.contains(id));
        let run = |key| value_id(payload, key).is_some_and(|id| routes.runs.contains_key(id));
        match channel {
            "cli.accounts.link" | "cli.accounts.cancelLink" => value_id(payload, "adapter")
                .and_then(|adapter| serde_json::from_value::<AccountFamily>(json!(adapter)).ok())
                .is_some_and(|family| {
                    matches!(family, AccountFamily::QwenWeb | AccountFamily::ZaiWeb)
                }),
            "vectorStores.list" | "chat.conversations.updateStores" => true,
            "providers.get" | "providers.usage" => provider("id"),
            "chat.conversations.create" | "chat.context" => provider("providerId"),
            "chat.send" => {
                provider("providerId")
                    || (payload.get("providerId").is_none_or(Value::is_null)
                        && dialog("conversationId"))
            }
            "chat.compact" | "chat.goal.stop" | "chat.goal.continue" | "chat.queue.list"
            | "chat.queue.add" | "chat.queue.edit" | "chat.queue.remove" | "chat.queue.flush" => {
                dialog("conversationId")
            }
            "chat.answer" | "chat.skip" => dialog("id"),
            "chat.cancel" | "runs.approve" | "runs.deny" | "folders.answer" => run("id"),
            "execPolicy.allowRule" | "cli.subagents.cancel" => run("runId"),
            "shells.list" => dialog("ownerId"),
            _ => false,
        }
    }

    pub(crate) async fn call(
        &self,
        host: &zvs_host::cli::local::LocalHost,
        channel: &str,
        payload: Value,
    ) -> Result<Value, AppError> {
        if channel == "providers.list" {
            let mut local = host.call(channel, payload.clone()).await?;
            let remote = match self.providers(&payload).await {
                Ok(remote) => remote,
                Err(_) => self
                    .catalog
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .values()
                    .map(|provider| provider.summary.clone())
                    .collect(),
            };
            if let Some(values) = local.as_array_mut() {
                values.extend(remote.into_iter().map(|provider| json!(provider)));
            }
            return Ok(local);
        }
        if channel == "providers.get" && self.uses_desktop(channel, &payload) {
            let id = value_id(&payload, "id").and_then(ProviderId::parse);
            let result = match self.connection(false).await {
                Ok(link) => link.call_value(channel, payload.clone()).await,
                Err(error) => Err(error),
            };
            return match result {
                Ok(value) => {
                    if let Ok(provider) = serde_json::from_value(value.clone()) {
                        self.cache_provider(provider);
                    }
                    Ok(value)
                }
                Err(error) => id
                    .and_then(|id| self.cached_provider(id))
                    .map(|provider| json!(provider))
                    .ok_or(error),
            };
        }
        if !self.uses_desktop(channel, &payload) {
            if channel == "chat.send"
                && let Some(id) = value_id(&payload, "conversationId")
            {
                let dialog = host
                    .call("chat.conversations.get", json!({ "id": id }))
                    .await?;
                if dialog
                    .get("attachedStoreIds")
                    .and_then(Value::as_array)
                    .is_some_and(|stores| !stores.is_empty())
                {
                    self.connection(true).await?;
                }
                self.routes
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .dialogs
                    .remove(id);
            }
            let result = host.call(channel, payload).await?;
            if channel == "cli.mcp.create" {
                self.save_mcp(&result)?;
            }
            return Ok(result);
        }
        let start = matches!(
            channel,
            "cli.accounts.link"
                | "vectorStores.list"
                | "chat.conversations.updateStores"
                | "chat.conversations.create"
                | "chat.send"
        );
        let link = self.connection(start).await?;
        let target = match channel {
            "chat.conversations.updateStores" => value_id(&payload, "id"),
            "chat.send" | "chat.compact" | "chat.goal.continue" => {
                value_id(&payload, "conversationId")
            }
            _ => None,
        };
        if let Some(id) = target {
            link.call_value("chat.conversations.get", json!({ "id": id }))
                .await?;
        }
        let result = link.call_value(channel, payload.clone()).await?;
        let mut routes = self.routes.lock().unwrap_or_else(PoisonError::into_inner);
        if channel == "chat.conversations.create"
            && let Some(id) = value_id(&result, "id")
        {
            routes.dialogs.insert(id.to_owned());
        }
        if matches!(channel, "chat.send" | "chat.compact" | "chat.goal.continue") {
            if let Some(dialog) = target {
                routes.dialogs.insert(dialog.to_owned());
            }
            if let Ok(run) = serde_json::from_value::<zvs_contract::RunHandleDto>(result.clone()) {
                routes.runs.insert(run.id.to_string(), run.stream_id);
            }
        }
        Ok(result)
    }
}

#[async_trait::async_trait]
impl zvs_host::kernel::VectorSearch for DesktopBridge {
    async fn search(
        &self,
        _store_id: &str,
        _query: &str,
        _options: zvs_host::services::vector_stores::VectorSearchOptions,
        _cancel: &tokio_util::sync::CancellationToken,
    ) -> Result<Vec<zvs_contract::VectorSearchHitDto>, AppError> {
        Err(AppError::new(
            AppErrorCode::PermissionDenied,
            zvs_host::cli::local::DESKTOP_REQUIRED,
        ))
    }

    async fn search_dialog(
        &self,
        conversation: Option<&str>,
        store_id: &str,
        query: &str,
        options: zvs_host::services::vector_stores::VectorSearchOptions,
        cancel: &tokio_util::sync::CancellationToken,
    ) -> Result<Vec<zvs_contract::VectorSearchHitDto>, AppError> {
        let denied = || {
            AppError::new(
                AppErrorCode::PermissionDenied,
                zvs_host::cli::local::DESKTOP_REQUIRED,
            )
        };
        let conversation_id = conversation
            .and_then(zvs_contract::ConversationId::parse)
            .ok_or_else(denied)?;
        let store_id = zvs_contract::VectorStoreId::parse(store_id).ok_or_else(denied)?;
        let input = zvs_contract::CliVectorSearchInput {
            conversation_id,
            search: zvs_contract::VectorSearchInput {
                k: options.k,
                min_score: options.min_score,
                mode: options.mode,
                ..zvs_contract::VectorSearchInput::new(store_id, query)
            },
        };
        tokio::select! {
            () = cancel.cancelled() => Err(AppError::new(AppErrorCode::RunCancelled, crate::copy::CANCELLED)),
            result = async {
                let link = self.connection(false).await?;
                link.call_value("chat.conversations.get", json!({ "id": conversation_id })).await?;
                let hits = link.call_value("cli.vectors.search", json!(input)).await?;
                serde_json::from_value(hits).map_err(|_| denied())
            } => result,
        }
    }

    fn has_chunks(&self) -> bool {
        true
    }

    async fn chunks_dialog(
        &self,
        conversation: Option<&str>,
        store_id: &str,
        document_id: &str,
        indices: &[u64],
    ) -> Result<Vec<zvs_contract::VectorChunkDto>, AppError> {
        let mut chunks = Vec::new();
        for batch in indices.chunks(zvs_contract::vector_stores::CHUNK_INDICES_MAX) {
            let mut result = self
                .vector_read(
                    "cli.vectors.chunks",
                    conversation,
                    store_id,
                    document_id,
                    batch,
                )
                .await?;
            chunks.append(&mut result);
        }
        Ok(chunks)
    }

    async fn document_dialog(
        &self,
        conversation: Option<&str>,
        store_id: &str,
        document_id: &str,
    ) -> Result<Option<zvs_contract::VectorDocumentDto>, AppError> {
        self.vector_read(
            "cli.vectors.document",
            conversation,
            store_id,
            document_id,
            &[],
        )
        .await
    }

    async fn list(&self) -> Result<Vec<zvs_contract::VectorStoreDto>, AppError> {
        let link = self.connection(false).await?;
        let stores = link.call_value("vectorStores.list", Value::Null).await?;
        serde_json::from_value(stores)
            .map_err(|_| AppError::new(AppErrorCode::Unknown, crate::copy::DISCONNECTED))
    }
}
