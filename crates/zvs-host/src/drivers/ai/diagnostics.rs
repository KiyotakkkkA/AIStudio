use std::future::Future;
use std::sync::Arc;
use std::task::Poll;

use async_trait::async_trait;
use futures::StreamExt;
use futures::stream::BoxStream;
use serde_json::{Value, json};
use tokio::time::Instant;
use tokio_util::sync::CancellationToken;
use zvs_contract::{AppError, ProviderUsageDto};

use super::capabilities::AdapterCapabilities;
use super::errors::is_cancellation;
use super::ports::{
    AiDriver, DeltaStream, DiscoveredModel, EmbeddingDriver, GenerateRequest, GenerateResult,
    GeneratedImage, ImageDriver, ImageRequest, SharedEmbeddingDriver, SharedImageDriver,
    SharedTextDriver, TextGenerationDriver,
};
use super::transport::{ByteStream, RequestSpec, SharedTransport, Transport, TransportResponse};
use crate::data::schema::ProviderRow;
use crate::platform::ids::new_id;
use crate::platform::logger::{ExtendedLogger, Field, LogLevel, SharedLogger, redact_text};

pub(crate) const FAILURE_MESSAGE: &str = "Provider operation failed";
const GENERATION_STARTED: &str = "Provider generation started";
const GENERATION_FINISHED: &str = "Provider generation finished";

#[derive(Clone)]
pub(crate) struct ProviderDiagnostics {
    logger: SharedLogger,
    provider_id: String,
    adapter: String,
    extended: Option<ExtendedLogger>,
}

impl ProviderDiagnostics {
    pub(crate) fn new(row: &ProviderRow, logger: &SharedLogger) -> Self {
        Self {
            logger: logger.clone(),
            provider_id: row.id.clone(),
            adapter: row.adapter.clone(),
            extended: None,
        }
    }

    pub(crate) fn with_extended(mut self, extended: &Option<ExtendedLogger>) -> Self {
        self.extended.clone_from(extended);
        self
    }

    pub(crate) fn failure(
        &self,
        operation: &str,
        started: Instant,
        error: &AppError,
        context: &[Field<'_>],
    ) {
        if is_cancellation(error) {
            return;
        }
        let mut fields = vec![
            ("providerId", json!(self.provider_id)),
            ("adapter", json!(self.adapter)),
            ("operation", json!(operation)),
            ("elapsedMs", json!(elapsed_ms(started))),
            ("code", json!(error.code)),
        ];
        fields.extend_from_slice(context);
        if let Some(details) = &error.details {
            for key in ["status", "timeoutSeconds", "retryAfter"] {
                if let Some(value) = details.get(key).filter(|value| value.is_number()) {
                    fields.push((key, value.clone()));
                }
            }
            for key in ["reason", "attempt", "syscall", "vendorCode"] {
                if let Some(code) = details.get(key).and_then(Value::as_str).filter(|code| {
                    !code.is_empty()
                        && code.len() <= 64
                        && code.bytes().all(|byte| {
                            byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.')
                        })
                }) {
                    fields.push((key, json!(redact_text(code))));
                }
            }
            if let Some(code) = details.get("vendorCode").and_then(Value::as_i64) {
                fields.push(("vendorCode", json!(code)));
            }
        }
        self.logger
            .log(LogLevel::Warn, "providers", FAILURE_MESSAGE, &fields);
    }

    async fn run<T>(
        &self,
        operation: &str,
        fields: &[Field<'_>],
        future: impl Future<Output = Result<T, AppError>>,
    ) -> Result<T, AppError> {
        let started = Instant::now();
        future.await.inspect_err(|error| {
            self.failure(operation, started, error, fields);
        })
    }

    fn stream<T: 'static>(
        &self,
        operation: &'static str,
        started: Instant,
        mut fields: Vec<Field<'static>>,
        mut stream: BoxStream<'static, Result<T, AppError>>,
        mut trace: Option<GenerationTrace>,
    ) -> BoxStream<'static, Result<T, AppError>> {
        let diagnostics = self.clone();
        let mut received = 0_u64;
        let mut reported = false;
        futures::stream::poll_fn(move |cx| {
            let next = stream.as_mut().poll_next(cx);
            match &next {
                Poll::Ready(Some(Ok(_))) => {
                    received += 1;
                    if let Some(trace) = &mut trace
                        && trace.first_item_ms.is_none()
                    {
                        trace.first_item_ms = Some(elapsed_ms(started));
                    }
                }
                Poll::Ready(Some(Err(error))) if !reported && !is_cancellation(error) => {
                    reported = true;
                    fields.push(("itemsReceived", json!(received)));
                    diagnostics.failure(operation, started, error, &fields);
                }
                _ => {}
            }
            if let Poll::Ready(item) = &next
                && let Some(active) = &mut trace
            {
                active.items_received = received;
                match item {
                    Some(Err(error)) => active.finish(Some(error)),
                    None => active.finish(None),
                    Some(Ok(_)) => return next,
                }
                drop(trace.take());
            }
            next
        })
        .boxed()
    }

    fn generation(
        &self,
        operation: &'static str,
        started: Instant,
        request_fields: impl FnOnce() -> Vec<Field<'static>>,
    ) -> Option<GenerationTrace> {
        let extended = self.extended.as_ref()?;
        let mut fields = Vec::new();
        let emitted = extended.log(LogLevel::Info, "providers", GENERATION_STARTED, || {
            fields = vec![
                ("providerId", json!(self.provider_id)),
                ("adapter", json!(self.adapter)),
                ("operation", json!(operation)),
                ("generationId", json!(new_id().to_string())),
            ];
            let mut event = fields.clone();
            event.extend(request_fields());
            event
        });
        emitted.then(|| GenerationTrace {
            logger: extended.clone(),
            fields,
            started,
            first_item_ms: None,
            items_received: 0,
            outcome: "dropped",
        })
    }

    async fn run_generation<T>(
        &self,
        operation: &'static str,
        request_fields: impl FnOnce() -> Vec<Field<'static>>,
        future: impl Future<Output = Result<T, AppError>>,
    ) -> Result<T, AppError> {
        let mut trace = self.generation(operation, Instant::now(), request_fields);
        let result = self.run(operation, &[], future).await;
        if let Some(trace) = &mut trace {
            trace.finish(result.as_ref().err());
        }
        result
    }

    pub(crate) fn driver(&self, driver: AiDriver) -> AiDriver {
        AiDriver {
            text: driver.text.map(|inner| Arc::new(self.wrap(inner)) as _),
            embedding: driver
                .embedding
                .map(|inner| Arc::new(self.wrap(inner)) as _),
            image: driver.image.map(|inner| Arc::new(self.wrap(inner)) as _),
        }
    }

    pub(crate) fn transport(&self, inner: SharedTransport) -> SharedTransport {
        Arc::new(self.wrap(inner))
    }

    fn wrap<T>(&self, inner: T) -> Observed<T> {
        Observed {
            inner,
            diagnostics: self.clone(),
        }
    }
}

fn elapsed_ms(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}

struct GenerationTrace {
    logger: ExtendedLogger,
    fields: Vec<Field<'static>>,
    started: Instant,
    first_item_ms: Option<u64>,
    items_received: u64,
    outcome: &'static str,
}

impl GenerationTrace {
    fn finish(&mut self, error: Option<&AppError>) {
        self.outcome = match error {
            None => "completed",
            Some(error) if is_cancellation(error) => "cancelled",
            Some(_) => "failed",
        };
    }
}

impl Drop for GenerationTrace {
    fn drop(&mut self) {
        self.logger
            .log(LogLevel::Info, "providers", GENERATION_FINISHED, || {
                let mut fields = std::mem::take(&mut self.fields);
                fields.extend([
                    ("elapsedMs", json!(elapsed_ms(self.started))),
                    ("outcome", json!(self.outcome)),
                    ("itemsReceived", json!(self.items_received)),
                ]);
                if let Some(ms) = self.first_item_ms {
                    fields.push(("firstItemMs", json!(ms)));
                }
                fields
            });
    }
}

fn text_request_fields(request: &GenerateRequest) -> Vec<Field<'static>> {
    vec![
        ("messageCount", json!(request.messages.len())),
        ("toolCount", json!(request.tools.len())),
        ("maxOutputTokens", json!(request.max_output_tokens)),
    ]
}

struct Observed<T> {
    inner: T,
    diagnostics: ProviderDiagnostics,
}

#[async_trait]
impl TextGenerationDriver for Observed<SharedTextDriver> {
    fn capabilities(&self) -> AdapterCapabilities {
        self.inner.capabilities()
    }

    async fn usage(
        &self,
        cancel: &CancellationToken,
    ) -> Result<Option<ProviderUsageDto>, AppError> {
        self.diagnostics
            .run("usage", &[], self.inner.usage(cancel))
            .await
    }

    async fn generate(
        &self,
        request: &GenerateRequest,
        cancel: &CancellationToken,
    ) -> Result<GenerateResult, AppError> {
        self.diagnostics
            .run_generation(
                "generate-text",
                || text_request_fields(request),
                self.inner.generate(request, cancel),
            )
            .await
    }

    fn stream(&self, request: &GenerateRequest, cancel: &CancellationToken) -> DeltaStream {
        let started = Instant::now();
        let operation = "generate-text-stream";
        let trace = self
            .diagnostics
            .generation(operation, started, || text_request_fields(request));
        self.diagnostics.stream(
            operation,
            started,
            Vec::new(),
            self.inner.stream(request, cancel),
            trace,
        )
    }

    async fn list_models(
        &self,
        cancel: &CancellationToken,
    ) -> Result<Vec<DiscoveredModel>, AppError> {
        self.diagnostics
            .run("list-text-models", &[], self.inner.list_models(cancel))
            .await
    }

    fn excluded_policy_check_tools(&self) -> &'static [&'static str] {
        self.inner.excluded_policy_check_tools()
    }
}

#[async_trait]
impl EmbeddingDriver for Observed<SharedEmbeddingDriver> {
    fn capabilities(&self) -> AdapterCapabilities {
        self.inner.capabilities()
    }

    async fn embed(
        &self,
        texts: &[String],
        model: &str,
        cancel: &CancellationToken,
    ) -> Result<Vec<Vec<f32>>, AppError> {
        self.diagnostics
            .run("embed", &[], self.inner.embed(texts, model, cancel))
            .await
    }

    fn dimensions(&self) -> Option<usize> {
        self.inner.dimensions()
    }

    async fn list_models(
        &self,
        cancel: &CancellationToken,
    ) -> Result<Vec<DiscoveredModel>, AppError> {
        self.diagnostics
            .run("list-embedding-models", &[], self.inner.list_models(cancel))
            .await
    }
}

#[async_trait]
impl ImageDriver for Observed<SharedImageDriver> {
    fn capabilities(&self) -> AdapterCapabilities {
        self.inner.capabilities()
    }

    async fn generate_images(
        &self,
        request: &ImageRequest,
        cancel: &CancellationToken,
    ) -> Result<Vec<GeneratedImage>, AppError> {
        self.diagnostics
            .run_generation(
                "generate-image",
                || {
                    vec![
                        ("imageCount", json!(request.count)),
                        ("width", json!(request.width)),
                        ("height", json!(request.height)),
                    ]
                },
                self.inner.generate_images(request, cancel),
            )
            .await
    }

    async fn list_models(
        &self,
        cancel: &CancellationToken,
    ) -> Result<Vec<DiscoveredModel>, AppError> {
        self.diagnostics
            .run("list-image-models", &[], self.inner.list_models(cancel))
            .await
    }
}

// Paths can contain model IDs or credentials. Emit only known route names.
fn request_fields(spec: &RequestSpec) -> Vec<Field<'static>> {
    let path = spec.path.split(['?', '#']).next().unwrap_or_default();
    let endpoint = match path.trim_end_matches('/').rsplit('/').next() {
        Some("models") => "models",
        Some("tags") => "tags",
        Some("completions") => "completions",
        Some("responses") => "responses",
        Some("messages") => "messages",
        Some("embeddings" | "embed") => "embeddings",
        Some("generations") => "generations",
        Some("new") if path.ends_with("/chats/new") => "chat-create",
        _ => "other",
    };
    vec![
        ("method", json!(spec.method.as_str())),
        ("endpoint", json!(endpoint)),
    ]
}

#[async_trait]
impl Transport for Observed<SharedTransport> {
    fn base_url(&self) -> &str {
        self.inner.base_url()
    }

    async fn put_object(
        &self,
        url: &str,
        headers: &[(String, String)],
        bytes: Arc<[u8]>,
        cancel: &CancellationToken,
    ) -> Result<(), AppError> {
        self.diagnostics
            .run(
                "upload-object",
                &[],
                self.inner.put_object(url, headers, bytes, cancel),
            )
            .await
    }

    async fn oauth_token(&self, cancel: &CancellationToken) -> Result<String, AppError> {
        self.diagnostics
            .run(
                "resolve-oauth-credential",
                &[],
                self.inner.oauth_token(cancel),
            )
            .await
    }

    async fn request(
        &self,
        spec: &RequestSpec,
        cancel: &CancellationToken,
    ) -> Result<TransportResponse, AppError> {
        self.diagnostics
            .run(
                "http-request",
                &request_fields(spec),
                self.inner.request(spec, cancel),
            )
            .await
    }

    async fn stream(
        &self,
        spec: &RequestSpec,
        cancel: &CancellationToken,
    ) -> Result<ByteStream, AppError> {
        let started = Instant::now();
        let fields = request_fields(spec);
        let stream = self
            .diagnostics
            .run("http-stream-open", &fields, self.inner.stream(spec, cancel))
            .await?;
        Ok(self
            .diagnostics
            .stream("http-stream-read", started, fields, stream, None))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::drivers::ai::errors::cancelled;
    use crate::drivers::ai::mock::FakeTextDriver;
    use crate::drivers::ai::ports::{ChatMessage, TextDelta};
    use crate::platform::clock::FakeClock;
    use crate::services::SettingService;
    use crate::services::settings::EXTENDED_DIAGNOSTICS_SETTING_KEY;
    use crate::testing::{MemoryLogger, temporary_database};
    use zvs_contract::AppErrorCode;

    #[tokio::test]
    async fn generation_preserves_partial_output_and_ignores_cancellation_in_diagnostics() {
        let logger = MemoryLogger::shared();
        let diagnostics = ProviderDiagnostics {
            logger: logger.clone(),
            provider_id: "provider-id".to_owned(),
            adapter: "test-adapter".to_owned(),
            extended: None,
        };
        let failure = AppError::new(AppErrorCode::ProviderUnreachable, "private vendor response")
            .with_detail("syscall", "ECONNRESET")
            .with_detail("vendorCode", "upstream_reset")
            .with_detail("vendorMessage", "private vendor response");
        let request = GenerateRequest::new("model", vec![ChatMessage::user("private prompt")]);
        let cancel = CancellationToken::new();
        for error in [failure.clone(), cancelled()] {
            let driver = diagnostics
                .driver(AiDriver {
                    text: Some(Arc::new(
                        FakeTextDriver::with_deltas(&["private output"])
                            .failing_after(1, error.clone()),
                    )),
                    ..AiDriver::default()
                })
                .text
                .expect("text driver");
            let mut stream = driver.stream(&request, &cancel);
            assert!(matches!(
                stream.next().await,
                Some(Ok(TextDelta::Content { text, .. })) if text == "private output"
            ));
            let actual = stream.next().await.expect("one error").expect_err("fails");
            assert_eq!(actual.code, error.code);
            assert_eq!(actual.message, error.message);
            assert_eq!(actual.details, error.details);
            assert!(stream.next().await.is_none());
        }
        let entries = logger.matching(FAILURE_MESSAGE);
        assert_eq!(entries.len(), 1);
        assert_eq!(
            entries[0].fields["operation"],
            json!("generate-text-stream")
        );
        assert_eq!(entries[0].fields["itemsReceived"], json!(1));
        assert_eq!(entries[0].fields["syscall"], json!("ECONNRESET"));
        assert_eq!(entries[0].fields["vendorCode"], json!("upstream_reset"));
        assert!(!format!("{entries:?}").contains("private"));
    }

    #[test]
    fn routes_never_log_queries_or_unrecognised_path_segments() {
        let known = RequestSpec::get("/account-id/models/?token=secret");
        assert_eq!(request_fields(&known)[1], ("endpoint", json!("models")));
        let unknown = RequestSpec::get("/account-id/unrecognised?token=secret");
        assert_eq!(request_fields(&unknown)[1], ("endpoint", json!("other")));
    }

    #[tokio::test]
    async fn extended_generation_logs_follow_the_setting_on_an_existing_driver() {
        let database = temporary_database();
        let settings = SettingService::new(database.shared(), Arc::new(FakeClock::default()));
        let logger = MemoryLogger::shared();
        let driver = ProviderDiagnostics {
            logger: logger.clone(),
            provider_id: "provider-id".to_owned(),
            adapter: "test-adapter".to_owned(),
            extended: Some(ExtendedLogger::new(logger.clone(), {
                let settings = settings.clone();
                move || settings.extended_diagnostics_enabled()
            })),
        }
        .driver(AiDriver {
            text: Some(Arc::new(FakeTextDriver::with_deltas(&["private output"]))),
            ..AiDriver::default()
        })
        .text
        .expect("text driver");
        let request = GenerateRequest::new("model", vec![ChatMessage::user("private prompt")]);
        let cancel = CancellationToken::new();
        for value in [Value::Null, json!(true), json!(false)] {
            if !value.is_null() {
                settings
                    .set(EXTENDED_DIAGNOSTICS_SETTING_KEY, &value)
                    .expect("saves setting");
            }
            let deltas = driver.stream(&request, &cancel).collect::<Vec<_>>().await;
            assert_eq!(deltas.len(), 1);
        }
        let started = logger.matching(GENERATION_STARTED);
        let finished = logger.matching(GENERATION_FINISHED);
        assert_eq!(started.len(), 1);
        assert_eq!(finished.len(), 1);
        assert_eq!(started[0].fields["extended"], json!(true));
        assert_eq!(started[0].fields["messageCount"], json!(1));
        assert_eq!(
            started[0].fields["generationId"],
            finished[0].fields["generationId"]
        );
        assert_eq!(finished[0].fields["outcome"], json!("completed"));
        assert_eq!(finished[0].fields["itemsReceived"], json!(1));
        assert!(finished[0].fields["firstItemMs"].is_number());
        assert!(!format!("{started:?}{finished:?}").contains("private"));
    }
}
