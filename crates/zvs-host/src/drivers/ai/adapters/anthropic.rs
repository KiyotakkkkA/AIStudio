use std::collections::{HashMap, HashSet, VecDeque};

use async_trait::async_trait;
use base64::{Engine, engine::general_purpose::STANDARD};
use futures::{StreamExt, stream};
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use url::Url;
use zvs_contract::{AdapterFamily, AppError, AuthMode, ModelCapability, ToolMode};

use super::wire::{decode, first_number, first_string, open_frames};
use crate::drivers::ai::capabilities::{AdapterCapabilities, Honours};
use crate::drivers::ai::errors::request_failed;
use crate::drivers::ai::ports::{
    ChatRole, DeltaStream, DiscoveredModel, FinishReason, GenerateRequest, GenerateResult,
    TextDelta, TextGenerationDriver, TokenUsage, ToolCall,
};
use crate::drivers::ai::sse::{FrameStream, sse_data};
use crate::drivers::ai::transport::{RequestSpec, SharedTransport};

pub const ANTHROPIC_CAPABILITIES: AdapterCapabilities = AdapterCapabilities {
    family: AdapterFamily::Anthropic,
    auth_modes: &[AuthMode::Api],
    streaming: true,
    live_model_list: true,
    embedding: false,
    image: false,
    honours: Honours::ALL,
    tools: ToolMode::Native,
};

pub struct AnthropicAdapter {
    transport: SharedTransport,
    add_version_path: bool,
    cache: bool,
}

impl AnthropicAdapter {
    pub fn new(transport: SharedTransport) -> Self {
        let url = Url::parse(transport.base_url()).ok();
        Self {
            add_version_path: url
                .as_ref()
                .is_some_and(|url| url.path().trim_matches('/').is_empty()),
            cache: url.as_ref().is_some_and(|url| {
                url.scheme() == "https" && url.host_str() == Some("api.anthropic.com")
            }),
            transport,
        }
    }

    fn messages(&self, request: &GenerateRequest, stream: bool) -> RequestSpec {
        let path = if self.add_version_path {
            "v1/messages"
        } else {
            "messages"
        };
        RequestSpec::post(path, body(request, stream, self.cache))
            .with_header("anthropic-version", "2023-06-01")
    }
}

fn body(request: &GenerateRequest, stream: bool, cache: bool) -> Value {
    let mut system = request
        .system
        .iter()
        .map(String::as_str)
        .collect::<Vec<_>>();
    let mut messages: Vec<(&str, Vec<Value>)> = Vec::new();
    for message in &request.messages {
        if message.role == ChatRole::System {
            system.push(&message.content);
            continue;
        }
        let mut content = Vec::new();
        let role = match message.role {
            ChatRole::Tool => {
                content.push(
                    json!({ "type": "tool_result", "tool_use_id": message.tool_call_id,
                    "content": message.content }),
                );
                "user"
            }
            role => {
                if !message.content.is_empty() {
                    content.push(json!({ "type": "text", "text": message.content }));
                }
                content.extend(message.images.iter().filter(|image| !image.bytes.is_empty()).map(|image| {
                    json!({ "type": "image", "source": { "type": "base64",
                        "media_type": image.attachment.mime_type, "data": STANDARD.encode(&image.bytes) } })
                }));
                content.extend(message.tool_calls.iter().map(|call| {
                    let input = serde_json::from_str::<Value>(&call.arguments)
                        .ok()
                        .filter(Value::is_object)
                        .unwrap_or_else(|| json!({}));
                    json!({ "type": "tool_use", "id": call.id, "name": call.name, "input": input })
                }));
                role.as_str()
            }
        };
        if content.is_empty() {
            continue;
        }
        match messages.last_mut() {
            Some((previous, blocks)) if *previous == role => blocks.extend(content),
            _ => messages.push((role, content)),
        }
    }
    let mut body = json!({
        "model": request.model,
        "messages": messages.into_iter().map(|(role, content)| json!({ "role": role, "content": content })).collect::<Vec<_>>(),
        "max_tokens": request.max_output_tokens.unwrap_or(4096),
        "stream": stream,
    });
    if !system.is_empty() {
        body["system"] = json!(system.join("\n\n"));
    }
    if !request.tools.is_empty() {
        body["tools"] = json!(request.tools.iter().map(|tool| json!({
            "name": tool.name, "description": tool.description, "input_schema": tool.parameters,
        })).collect::<Vec<_>>());
    }
    if let Some(value) = request.temperature {
        body["temperature"] = json!(value);
    } else if let Some(value) = request.top_p {
        body["top_p"] = json!(value);
    }
    if let Some(value) = request.top_k {
        body["top_k"] = json!(value);
    }
    if cache && (!request.tools.is_empty() || request.messages.len() > 1) {
        body["cache_control"] = json!({ "type": "ephemeral" });
    }
    body
}

fn usage(raw: &Value) -> TokenUsage {
    let input = raw["input_tokens"].as_i64();
    let reads = raw["cache_read_input_tokens"].as_i64();
    let writes = raw["cache_creation_input_tokens"].as_i64();
    let prompt_tokens = [input, reads, writes]
        .into_iter()
        .flatten()
        .reduce(i64::saturating_add);
    let completion_tokens = raw["output_tokens"].as_i64();
    TokenUsage {
        prompt_tokens,
        completion_tokens,
        total_tokens: prompt_tokens
            .zip(completion_tokens)
            .map(|(input, output)| input.saturating_add(output)),
        cached_tokens: reads,
        reasoning_tokens: None,
    }
}

fn tool_call(block: &Value) -> Result<ToolCall, AppError> {
    Ok(ToolCall::new(
        block["id"].as_str().ok_or_else(request_failed)?,
        block["name"].as_str().ok_or_else(request_failed)?,
        block["input"].to_string(),
    ))
}

fn finish_reason(raw: &Value) -> FinishReason {
    match raw.as_str() {
        Some("end_turn" | "stop_sequence" | "refusal") => FinishReason::Stop,
        Some("max_tokens" | "model_context_window_exceeded") => FinishReason::Length,
        Some("tool_use") => FinishReason::ToolCalls,
        _ => FinishReason::Unknown,
    }
}

struct PendingTool {
    call: ToolCall,
    fragments: String,
}

struct MessageStream {
    frames: FrameStream,
    tools: HashMap<u64, PendingTool>,
    pending: VecDeque<TextDelta>,
    usage: Value,
    finished: bool,
}

impl MessageStream {
    fn consume(&mut self, frame: Value) -> Result<(), AppError> {
        let index = frame["index"].as_u64();
        match frame["type"].as_str() {
            Some("message_start") => self.merge_usage(&frame["message"]["usage"]),
            Some("content_block_start") => {
                let block = &frame["content_block"];
                if block["type"] == "tool_use" {
                    self.tools.insert(
                        index.ok_or_else(request_failed)?,
                        PendingTool {
                            call: tool_call(block)?,
                            fragments: String::new(),
                        },
                    );
                } else {
                    self.push_content(block);
                }
            }
            Some("content_block_delta") => {
                let delta = &frame["delta"];
                if delta["type"] == "input_json_delta" {
                    let tool = self
                        .tools
                        .get_mut(&index.ok_or_else(request_failed)?)
                        .ok_or_else(request_failed)?;
                    tool.fragments
                        .push_str(delta["partial_json"].as_str().ok_or_else(request_failed)?);
                } else {
                    self.push_content(delta);
                }
            }
            Some("content_block_stop") => {
                if let Some(mut tool) = index.and_then(|index| self.tools.remove(&index)) {
                    if !tool.fragments.is_empty() {
                        tool.call.arguments = tool.fragments;
                    }
                    self.pending.push_back(TextDelta::ToolCall(tool.call));
                }
            }
            Some("message_delta") => self.merge_usage(&frame["usage"]),
            Some("message_stop") => {
                if !self.tools.is_empty() {
                    return Err(request_failed());
                }
                let counts = usage(&self.usage);
                if counts != TokenUsage::default() {
                    self.pending.push_back(TextDelta::Usage(counts.into()));
                }
                self.finished = true;
            }
            Some("error") => return Err(request_failed()),
            _ => {}
        }
        Ok(())
    }

    fn merge_usage(&mut self, snapshot: &Value) {
        if let Some(fields) = snapshot.as_object() {
            for (name, value) in fields.iter().filter(|(_, value)| value.is_number()) {
                self.usage[name] = value.clone();
            }
        }
    }

    fn push_content(&mut self, block: &Value) {
        if let Some(text) = block["text"].as_str().filter(|text| !text.is_empty()) {
            self.pending.push_back(TextDelta::text(text));
        }
        if let Some(text) = block["thinking"].as_str().filter(|text| !text.is_empty()) {
            self.pending.push_back(TextDelta::reasoning(text));
        }
    }

    async fn next(&mut self) -> Result<Option<TextDelta>, AppError> {
        loop {
            if let Some(delta) = self.pending.pop_front() {
                return Ok(Some(delta));
            }
            if self.finished {
                return Ok(None);
            }
            let frame = self.frames.next().await.ok_or_else(request_failed)??;
            self.consume(decode(&frame)?)?;
        }
    }
}

#[async_trait]
impl TextGenerationDriver for AnthropicAdapter {
    fn capabilities(&self) -> AdapterCapabilities {
        ANTHROPIC_CAPABILITIES
    }

    async fn generate(
        &self,
        request: &GenerateRequest,
        cancel: &CancellationToken,
    ) -> Result<GenerateResult, AppError> {
        let response = self
            .transport
            .request(&self.messages(request, false), cancel)
            .await?;
        let payload = decode(&response.text)?;
        let blocks = payload["content"].as_array().ok_or_else(request_failed)?;
        let text = blocks
            .iter()
            .filter_map(|block| block["text"].as_str())
            .collect::<String>();
        let reasoning = blocks
            .iter()
            .filter_map(|block| block["thinking"].as_str())
            .collect::<String>();
        Ok(GenerateResult {
            model: first_string(&[payload.get("model")]).unwrap_or_else(|| request.model.clone()),
            text,
            reasoning: (!reasoning.is_empty()).then_some(reasoning),
            finish_reason: finish_reason(&payload["stop_reason"]),
            usage: payload.get("usage").map(usage),
            tool_calls: blocks
                .iter()
                .filter(|block| block["type"] == "tool_use")
                .map(tool_call)
                .collect::<Result<_, _>>()?,
        })
    }

    fn stream(&self, request: &GenerateRequest, cancel: &CancellationToken) -> DeltaStream {
        let state = MessageStream {
            frames: open_frames(
                self.transport.clone(),
                self.messages(request, true),
                cancel.clone(),
                sse_data,
            ),
            tools: HashMap::new(),
            pending: VecDeque::new(),
            usage: json!({}),
            finished: false,
        };
        stream::try_unfold(state, |mut state| async move {
            Ok(state.next().await?.map(|delta| (delta, state)))
        })
        .boxed()
    }

    async fn list_models(
        &self,
        cancel: &CancellationToken,
    ) -> Result<Vec<DiscoveredModel>, AppError> {
        let path = if self.add_version_path {
            "v1/models"
        } else {
            "models"
        };
        let mut models = Vec::new();
        let mut ids = HashSet::new();
        let mut cursors = HashSet::new();
        let mut next: Option<String> = None;
        loop {
            let mut spec = RequestSpec::get(path).with_header("anthropic-version", "2023-06-01");
            if let Some(cursor) = next {
                spec = spec.with_query("after_id", cursor);
            }
            let response = self.transport.request(&spec, cancel).await?;
            let payload = decode(&response.text)?;
            for row in payload["data"].as_array().ok_or_else(request_failed)? {
                let Some(id) = first_string(&[row.get("id")]).filter(|id| ids.insert(id.clone()))
                else {
                    continue;
                };
                let mut model = DiscoveredModel::named(id);
                if let Some(name) = first_string(&[row.get("display_name"), row.get("name")]) {
                    model.display_name = name;
                }
                model.context_window =
                    first_number(&[row.get("max_input_tokens"), row.get("context_window")]);
                model.max_output =
                    first_number(&[row.get("max_tokens"), row.get("max_output_tokens")]);
                model.capabilities = vec![ModelCapability::Streaming, ModelCapability::Tools];
                if row
                    .pointer("/capabilities/image_input/supported")
                    .and_then(Value::as_bool)
                    .unwrap_or_else(|| model.external_id.starts_with("claude-"))
                {
                    model.capabilities.push(ModelCapability::Vision);
                }
                models.push(model);
            }
            if payload["has_more"] != true {
                return Ok(models);
            }
            next = Some(
                first_string(&[payload.get("last_id")])
                    .filter(|id| cursors.insert(id.clone()))
                    .ok_or_else(request_failed)?,
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::drivers::ai::mock::{CountingKey, MockServer, Reply, direct_http, tool_request};
    use crate::drivers::ai::transport::{ApiKey, ApiTransport, ApiTransportOptions};
    use std::sync::Arc;

    #[tokio::test]
    async fn a_compatible_gateway_lists_models_and_streams_native_tools_with_key_auth() {
        let server = MockServer::start().await;
        server.reply(
            "/v1/models",
            Reply::json(json!({"data": [
                {"id": "claude-model", "display_name": "Claude", "max_input_tokens": 200000}
            ]})),
        );
        server.reply("/v1/messages", Reply::chunks([
            json!({"type":"message_start","message":{"usage":{"input_tokens":10,"cache_creation_input_tokens":20,"cache_read_input_tokens":30,"output_tokens":1}}}),
            json!({"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Checking."}}),
            json!({"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"docs__search","input":{}}}),
            json!({"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\"query\":"}}),
            json!({"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"\"test\"}"}}),
            json!({"type":"content_block_stop","index":1}),
            json!({"type":"message_delta","usage":{"output_tokens":6}}),
            json!({"type":"message_stop"}),
        ].into_iter().map(|frame| format!("data: {frame}\n\n"))));
        let key = CountingKey::shared("test-key");
        for base in [server.origin(), server.url("/v1/")] {
            let mut options = ApiTransportOptions::new(base, direct_http());
            options.api_key = Some(ApiKey::new("secret", key.clone()));
            options.use_x_api_key = true;
            let adapter = AnthropicAdapter::new(Arc::new(ApiTransport::new(options)));
            let cancel = CancellationToken::new();
            let models = adapter.list_models(&cancel).await.expect("lists models");
            assert_eq!(models[0].display_name, "Claude");
            assert_eq!(models[0].context_window, Some(200000));
            let deltas = adapter
                .stream(&tool_request(), &cancel)
                .collect::<Vec<_>>()
                .await;
            let deltas: Vec<_> = deltas
                .into_iter()
                .collect::<Result<_, _>>()
                .expect("streams");
            assert_eq!(deltas[0], TextDelta::text("Checking."));
            assert_eq!(
                deltas[1],
                TextDelta::ToolCall(ToolCall::new(
                    "toolu_1",
                    "docs__search",
                    r#"{"query":"test"}"#
                ))
            );
            assert!(
                matches!(&deltas[2], TextDelta::Usage(usage) if usage.input_tokens == Some(60) && usage.output_tokens == Some(6) && usage.cached_input_tokens == Some(30))
            );
            let call = server.last();
            assert_eq!(call.header("x-api-key").as_deref(), Some("test-key"));
            assert!(call.header("authorization").is_none());
            assert_eq!(
                call.header("anthropic-version").as_deref(),
                Some("2023-06-01")
            );
            assert_eq!(
                call.json()["messages"][2]["content"][0]["tool_use_id"],
                "call_1"
            );
            assert!(call.json().get("cache_control").is_none());
        }
        assert_eq!(key.calls(), 4);
    }

    #[test]
    fn caching_is_scoped_to_repeatable_official_requests() {
        use crate::drivers::ai::mock::transport_for;
        use crate::drivers::ai::ports::ChatMessage;

        let official = AnthropicAdapter::new(transport_for("https://api.anthropic.com"));
        let gateway = AnthropicAdapter::new(transport_for("https://clauden.best"));
        assert!(official.cache);
        assert!(!gateway.cache);
        assert_eq!(
            body(&tool_request(), true, official.cache)["cache_control"],
            json!({"type":"ephemeral"})
        );
        let single = GenerateRequest::new("claude-model", vec![ChatMessage::user("Hello")]);
        assert!(
            body(&single, false, official.cache)
                .get("cache_control")
                .is_none()
        );
    }
}
