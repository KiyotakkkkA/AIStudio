use serde::{Deserialize, Serialize};

use crate::compaction::{ChatCompactionDto, check_recap};
use crate::documents::DOCUMENT_PATH_MAX;
use crate::enums::wire_enum;
use crate::errors::AppError;
use crate::events::{ApprovalRequestDto, EventSeq};
use crate::exec_policy::ToolAuthorisationDto;
use crate::folders::{WorkingFolderAccess, check_folder_path};
use crate::goal::ChatGoalDto;
use crate::ids::{
    ConversationId, DocumentId, IntegrationId, MessageId, ProjectId, ProviderId, RunId,
    VectorStoreId,
};
use crate::integrations::{INTEGRATION_NAME_MAX, IntegrationKind};
use crate::notes::NoteSourceDto;
use crate::primitives::{Json, Timestamp};
use crate::questions::QuestionRequestDto;
use crate::runs::RunHandleDto;
use crate::shells::{EndedShellDto, SHELLS_TOTAL_MAX};
use crate::tools::check_tool_key;
use crate::validate::{Validate, check, invalid, js_trim, nested};
use crate::vector_stores::VectorSearchHitDto;

pub const DEFAULT_CONVERSATION_TITLE: &str = "Новый диалог";
pub const CONVERSATION_TITLE_MAX: usize = 200;
pub const SYSTEM_PROMPT_MAX: usize = 100_000;
pub const CHAT_TEXT_MAX: usize = 100_000;
pub const ATTACHED_STORES_MAX: usize = 64;
pub const CHAT_SELECTIONS_MAX: usize = 8;
pub const CHAT_COMMANDS_MAX: usize = 8;
pub const CHAT_PLUGINS_MAX: usize = 16;
pub const SELECTION_TEXT_MAX: usize = 8_000;
pub const SELECTION_NAME_MAX: usize = 1024;
pub const WEB_SOURCE_URL_MAX: usize = 4096;
pub const WEB_SOURCE_TEXT_MAX: usize = 4000;
pub const WEB_SOURCE_DATE_MAX: usize = 100;
pub const WEB_SOURCES_MAX: usize = 200;
pub const CHAT_SOURCES_MAX: usize = 400;

wire_enum!(RetrievalMode {
    Auto => "auto",
    Agentic => "agentic",
    Hybrid => "hybrid",
});

pub const DEFAULT_RETRIEVAL_MODE: RetrievalMode = RetrievalMode::Hybrid;

const fn default_retrieval_mode() -> RetrievalMode {
    DEFAULT_RETRIEVAL_MODE
}

wire_enum!(ChatToolCallStatus {
    Running => "running",
    AwaitingApproval => "awaiting-approval",
    AwaitingAnswer => "awaiting-answer",
    Succeeded => "succeeded",
    Failed => "failed",
    Refused => "refused",
    Denied => "denied",
    Cancelled => "cancelled",
});

wire_enum!(OfferedToolSource {
    Base => "base",
    Knowledge => "knowledge",
    Memory => "memory",
    Subagent => "subagent",
    Command => "command",
    Loaded => "loaded",
});

wire_enum!(ChatCommand {
    BrowserUse => "browser-use",
    ComputerUse => "computer-use",
    Goal => "goal",
});

wire_enum!(MessageRole {
    User => "user",
    Assistant => "assistant",
    Event => "event",
});

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatEventDto {
    pub shells: Vec<EndedShellDto>,
}

pub const WAKE_STEP_DOMAIN: &str = "wake";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatWakeStepDto {
    pub domain: String,
    pub message: MessageDto,
}

impl Validate for ChatWakeStepDto {
    fn validate(&self) -> Result<(), AppError> {
        if self.domain != WAKE_STEP_DOMAIN {
            return Err(invalid("domain", "literal"));
        }
        if self.message.role != MessageRole::Event {
            return Err(invalid("message.role", "event"));
        }
        nested("message", self.message.validate())
    }
}

impl Validate for ChatEventDto {
    fn validate(&self) -> Result<(), AppError> {
        if self.shells.is_empty() {
            return Err(invalid("shells", "minItems"));
        }
        if self.shells.len() > SHELLS_TOTAL_MAX {
            return Err(invalid("shells", "maxItems"));
        }
        nested("shells", self.shells.validate())
    }
}

fn positive(field: &str, value: u64) -> Result<(), AppError> {
    check::safe_integer(field, value)?;
    check::int_range(field, value, 1, u64::MAX)
}

fn check_int(field: &str, value: i64) -> Result<(), AppError> {
    check::safe_integer(field, value.unsigned_abs())
}

fn check_title(value: &str) -> Result<(), AppError> {
    check::trimmed_name("title", value, CONVERSATION_TITLE_MAX)
}

pub fn check_attached_stores(field: &str, ids: &[VectorStoreId]) -> Result<(), AppError> {
    if ids.len() > ATTACHED_STORES_MAX {
        Err(invalid(field, "maxItems"))
    } else {
        Ok(())
    }
}

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSettings {
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub temperature: Option<f64>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub top_k: Option<u64>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub top_p: Option<f64>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub max_output_tokens: Option<u64>,
}

impl Validate for ChatSettings {
    fn validate(&self) -> Result<(), AppError> {
        if let Some(temperature) = self.temperature {
            check::number_range("temperature", temperature, 0.0, 2.0)?;
        }
        if let Some(top_k) = self.top_k {
            positive("topK", top_k)?;
        }
        if let Some(top_p) = self.top_p {
            check::number_range("topP", top_p, 0.0, 1.0)?;
        }
        if let Some(tokens) = self.max_output_tokens {
            positive("maxOutputTokens", tokens)?;
        }
        Ok(())
    }
}

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatCitationDto {
    pub store_id: VectorStoreId,
    pub document_id: String,
    pub source_path: String,
    pub chunk_index: u64,
    pub score: f64,
    #[serde(default)]
    pub section: String,
    #[serde(default)]
    pub page: Option<u64>,
    #[serde(default)]
    pub related: Option<String>,
}

impl ChatCitationDto {
    pub fn from_hit(
        store_id: VectorStoreId,
        hit: &VectorSearchHitDto,
        related: Option<&str>,
    ) -> Self {
        Self {
            store_id,
            document_id: hit.document_id.clone(),
            source_path: hit.path.clone(),
            chunk_index: hit.chunk_index,
            score: hit.score,
            section: hit.section.clone(),
            page: hit.page,
            related: related.map(str::to_owned),
        }
    }
}

impl Validate for ChatCitationDto {
    fn validate(&self) -> Result<(), AppError> {
        check::safe_integer("chunkIndex", self.chunk_index)?;
        check::number_range("score", self.score, 0.0, 1.0)?;
        self.page.map_or(Ok(()), |page| positive("page", page))
    }
}

wire_enum!(ThinkingEffort {
    Auto => "auto",
    Thinking => "thinking",
    Fast => "fast",
});

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VendorTurnOptions {
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub effort: Option<ThinkingEffort>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub web_search: bool,
}

impl VendorTurnOptions {
    pub fn is_default(&self) -> bool {
        *self == Self::default()
    }
}

impl Validate for VendorTurnOptions {
    fn validate(&self) -> Result<(), AppError> {
        Ok(())
    }
}

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSourceDto {
    pub url: String,
    pub title: String,
    #[serde(default)]
    pub snippet: String,
    #[serde(default)]
    pub date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
}

impl Validate for WebSourceDto {
    fn validate(&self) -> Result<(), AppError> {
        check::url("url", &self.url, WEB_SOURCE_URL_MAX)?;
        if let Some(icon) = &self.icon {
            crate::sites::check_web_url("icon", icon)?;
        }
        check::non_empty("title", &self.title)?;
        check::max_len("title", &self.title, WEB_SOURCE_TEXT_MAX)?;
        check::max_len("snippet", &self.snippet, WEB_SOURCE_TEXT_MAX)?;
        self.date.as_deref().map_or(Ok(()), |date| {
            check::max_len("date", date, WEB_SOURCE_DATE_MAX)
        })
    }
}

wire_enum!(ChatSourceKind {
    Vector => "vector",
    Web => "web",
    Note => "note",
});

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ChatSourceDto {
    Vector(ChatCitationDto),
    Web(WebSourceDto),
    Note(NoteSourceDto),
}

impl ChatSourceDto {
    pub const fn kind(&self) -> ChatSourceKind {
        match self {
            Self::Vector(_) => ChatSourceKind::Vector,
            Self::Web(_) => ChatSourceKind::Web,
            Self::Note(_) => ChatSourceKind::Note,
        }
    }

    pub const fn vector(&self) -> Option<&ChatCitationDto> {
        match self {
            Self::Vector(citation) => Some(citation),
            Self::Web(_) | Self::Note(_) => None,
        }
    }

    pub const fn web(&self) -> Option<&WebSourceDto> {
        match self {
            Self::Web(source) => Some(source),
            Self::Vector(_) | Self::Note(_) => None,
        }
    }

    pub const fn note(&self) -> Option<&NoteSourceDto> {
        match self {
            Self::Note(source) => Some(source),
            Self::Vector(_) | Self::Web(_) => None,
        }
    }
}

impl Validate for ChatSourceDto {
    fn validate(&self) -> Result<(), AppError> {
        match self {
            Self::Vector(citation) => citation.validate(),
            Self::Web(source) => source.validate(),
            Self::Note(source) => source.validate(),
        }
    }
}

pub fn vector_sources(sources: &[ChatSourceDto]) -> impl Iterator<Item = &ChatCitationDto> {
    sources.iter().filter_map(ChatSourceDto::vector)
}

pub fn web_sources(sources: &[ChatSourceDto]) -> impl Iterator<Item = &WebSourceDto> {
    sources.iter().filter_map(ChatSourceDto::web)
}

pub fn note_sources(sources: &[ChatSourceDto]) -> impl Iterator<Item = &NoteSourceDto> {
    sources.iter().filter_map(ChatSourceDto::note)
}

pub fn replace_sources(
    sources: &[ChatSourceDto],
    kind: ChatSourceKind,
    replacement: impl IntoIterator<Item = ChatSourceDto>,
) -> Vec<ChatSourceDto> {
    let mut merged: Vec<ChatSourceDto> = sources
        .iter()
        .filter(|source| source.kind() != kind)
        .cloned()
        .chain(
            replacement
                .into_iter()
                .filter(|source| source.kind() == kind),
        )
        .collect();
    merged.sort_by_key(ChatSourceDto::kind);
    merged
}

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRoundDto {
    pub text: String,
    pub reasoning: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reasoning_ms: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tokens_in: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tokens_out: Option<u64>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub estimated: bool,
}

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatToolCallDto {
    pub id: String,
    pub key: String,
    pub name: String,
    pub round: u64,
    pub arguments: Json,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub title: Option<String>,
    pub status: ChatToolCallStatus,
    #[serde(default)]
    pub result: Option<String>,
    #[serde(default)]
    pub truncated: bool,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub approval_id: Option<String>,
    #[serde(default)]
    pub step_id: Option<String>,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub meta: Option<Json>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub authorisation: Option<ToolAuthorisationDto>,
}

impl Validate for ChatToolCallDto {
    fn validate(&self) -> Result<(), AppError> {
        check::non_empty("id", &self.id)?;
        check::max_len("id", &self.id, 128)?;
        check::non_empty("key", &self.key)?;
        check::max_len("key", &self.key, 200)?;
        check::non_empty("name", &self.name)?;
        check::max_len("name", &self.name, 200)?;
        check::safe_integer("round", self.round)?;
        if let Some(title) = &self.title {
            check::non_empty("title", title)?;
            check::max_len("title", title, 200)?;
        }
        check::safe_integer("durationMs", self.duration_ms)?;
        self.authorisation
            .as_ref()
            .map_or(Ok(()), Validate::validate)
    }
}

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfferedToolDto {
    pub key: String,
    pub source: OfferedToolSource,
}

impl Validate for OfferedToolDto {
    fn validate(&self) -> Result<(), AppError> {
        check::non_empty("key", &self.key)?;
        check::max_len("key", &self.key, 200)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateConversationInput {
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub title: Option<String>,
    pub provider_id: ProviderId,
    pub model_id: String,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub settings: Option<ChatSettings>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub system_prompt: Option<String>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub attached_store_ids: Option<Vec<VectorStoreId>>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub use_relations: Option<bool>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub retrieval_mode: Option<RetrievalMode>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub project_id: Option<ProjectId>,
}

impl CreateConversationInput {
    pub fn new(provider_id: ProviderId, model_id: impl Into<String>) -> Self {
        Self {
            title: None,
            provider_id,
            model_id: model_id.into(),
            settings: None,
            system_prompt: None,
            attached_store_ids: None,
            use_relations: None,
            retrieval_mode: None,
            project_id: None,
        }
    }

    pub fn title(&self) -> String {
        self.title.as_deref().map_or_else(
            || DEFAULT_CONVERSATION_TITLE.to_owned(),
            |title| js_trim(title).to_owned(),
        )
    }

    pub fn settings(&self) -> ChatSettings {
        self.settings.unwrap_or_default()
    }

    pub fn system_prompt(&self) -> String {
        self.system_prompt.clone().unwrap_or_default()
    }

    pub fn attached_store_ids(&self) -> Vec<VectorStoreId> {
        self.attached_store_ids.clone().unwrap_or_default()
    }

    pub fn use_relations(&self) -> bool {
        self.use_relations.unwrap_or(false)
    }

    pub fn retrieval_mode(&self) -> RetrievalMode {
        self.retrieval_mode.unwrap_or(DEFAULT_RETRIEVAL_MODE)
    }
}

impl Validate for CreateConversationInput {
    fn validate(&self) -> Result<(), AppError> {
        if let Some(title) = &self.title {
            check_title(title)?;
        }
        check::non_empty("modelId", &self.model_id)?;
        if let Some(settings) = &self.settings {
            nested("settings", settings.validate())?;
        }
        if let Some(prompt) = &self.system_prompt {
            check::max_len("systemPrompt", prompt, SYSTEM_PROMPT_MAX)?;
        }
        if let Some(ids) = &self.attached_store_ids {
            check_attached_stores("attachedStoreIds", ids)?;
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationRef {
    pub id: ConversationId,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetConversationInput {
    pub id: ConversationId,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub before: Option<MessageId>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub limit: Option<u16>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SearchConversationsInput {
    pub query: String,
}

impl Validate for SearchConversationsInput {
    fn validate(&self) -> Result<(), AppError> {
        check::trimmed_name("query", &self.query, 200)
    }
}

impl Validate for GetConversationInput {
    fn validate(&self) -> Result<(), AppError> {
        self.id.validate()?;
        if let Some(before) = self.before {
            before.validate()?;
        }
        if self.limit.is_some_and(|limit| !(1..=200).contains(&limit))
            || self.before.is_some() && self.limit.is_none()
        {
            return Err(crate::validate::invalid(
                "limit",
                "expected a page size between 1 and 200",
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationDto {
    pub id: ConversationId,
    pub title: String,
    pub provider_id: ProviderId,
    pub model_id: String,
    #[serde(default)]
    pub settings: ChatSettings,
    #[serde(default)]
    pub system_prompt: String,
    #[serde(default)]
    pub attached_store_ids: Vec<VectorStoreId>,
    #[serde(default)]
    pub use_relations: bool,
    #[serde(default = "default_retrieval_mode")]
    pub retrieval_mode: RetrievalMode,
    #[serde(default)]
    pub working_folder: Option<String>,
    #[serde(default)]
    pub working_folder_access: Option<WorkingFolderAccess>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub archived: bool,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub project_id: Option<ProjectId>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub goal: Option<ChatGoalDto>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

impl Validate for ConversationDto {
    fn validate(&self) -> Result<(), AppError> {
        check_title(&self.title)?;
        check::non_empty("modelId", &self.model_id)?;
        nested("settings", self.settings.validate())?;
        check::max_len("systemPrompt", &self.system_prompt, SYSTEM_PROMPT_MAX)?;
        check_attached_stores("attachedStoreIds", &self.attached_store_ids)?;
        if let Some(folder) = &self.working_folder {
            check_folder_path("workingFolder", folder)?;
        }
        if self.working_folder.is_some() != self.working_folder_access.is_some() {
            return Err(invalid("workingFolderAccess", "workingFolder"));
        }
        if let Some(goal) = &self.goal {
            nested("goal", goal.validate())?;
        }
        check_int("createdAt", self.created_at)?;
        check_int("updatedAt", self.updated_at)
    }
}

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentSelectionDto {
    pub document_id: Option<DocumentId>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message_id: Option<MessageId>,
    pub name: String,
    #[serde(default)]
    pub page: Option<u64>,
    pub start: u64,
    pub end: u64,
    pub text: String,
    pub untrusted: bool,
}

impl Validate for DocumentSelectionDto {
    fn validate(&self) -> Result<(), AppError> {
        if self.document_id.is_some() == self.message_id.is_some() {
            return Err(invalid("messageId", "documentId"));
        }
        check::non_empty("name", &self.name)?;
        check::max_len("name", &self.name, SELECTION_NAME_MAX)?;
        self.page.map_or(Ok(()), |page| positive("page", page))?;
        check::safe_integer("start", self.start)?;
        check::safe_integer("end", self.end)?;
        if self.end <= self.start {
            return Err(invalid("end", "min"));
        }
        check::non_empty("text", js_trim(&self.text))?;
        check::max_len("text", &self.text, SELECTION_TEXT_MAX)?;
        check::literal_true("untrusted", self.untrusted)
    }
}

fn check_selections(selections: &[DocumentSelectionDto]) -> Result<(), AppError> {
    if selections.len() > CHAT_SELECTIONS_MAX {
        return Err(invalid("selections", "max"));
    }
    selections
        .iter()
        .enumerate()
        .try_for_each(|(index, selection)| {
            nested(&format!("selections.{index}"), selection.validate())
        })
}

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPluginDto {
    pub account_id: IntegrationId,
    pub kind: IntegrationKind,
    pub name: String,
}

impl Validate for ChatPluginDto {
    fn validate(&self) -> Result<(), AppError> {
        check::trimmed_name("name", &self.name, INTEGRATION_NAME_MAX)
    }
}

fn check_commands(commands: &[ChatCommand]) -> Result<(), AppError> {
    if commands.len() > CHAT_COMMANDS_MAX {
        return Err(invalid("commands", "maxItems"));
    }
    for (index, command) in commands.iter().enumerate() {
        if commands[..index].contains(command) {
            return Err(invalid(&format!("commands.{index}"), "unique"));
        }
    }
    Ok(())
}

fn check_plugins(plugins: &[IntegrationId]) -> Result<(), AppError> {
    if plugins.len() > CHAT_PLUGINS_MAX {
        return Err(invalid("plugins", "maxItems"));
    }
    for (index, plugin) in plugins.iter().enumerate() {
        if plugins[..index].contains(plugin) {
            return Err(invalid(&format!("plugins.{index}"), "unique"));
        }
    }
    Ok(())
}

#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageDto {
    pub id: MessageId,
    pub conversation_id: ConversationId,
    pub role: MessageRole,
    pub content: String,
    #[serde(default)]
    pub reasoning: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sources: Vec<ChatSourceDto>,
    #[serde(default)]
    pub tool_calls: Vec<ChatToolCallDto>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub selections: Vec<DocumentSelectionDto>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub commands: Vec<ChatCommand>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plugins: Vec<ChatPluginDto>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub offered_tools: Vec<OfferedToolDto>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rounds: Vec<ChatRoundDto>,
    pub tokens_in: u64,
    pub tokens_out: u64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub tokens_cached: u64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub tokens_reasoning: u64,
    pub usage_estimated: bool,
    pub duration_ms: u64,
    #[serde(deserialize_with = "crate::wire::nullable")]
    pub run_id: Option<RunId>,
    pub partial: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub event: Option<ChatEventDto>,
    pub created_at: Timestamp,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub images: Vec<crate::ImageAttachmentDto>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<crate::attachments::FileAttachmentDto>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub recap: Option<String>,
}

impl MessageDto {
    pub fn citations(&self) -> Vec<ChatCitationDto> {
        vector_sources(&self.sources).cloned().collect()
    }

    pub fn web_sources(&self) -> Vec<WebSourceDto> {
        web_sources(&self.sources).cloned().collect()
    }
}

impl Validate for MessageDto {
    fn validate(&self) -> Result<(), AppError> {
        crate::images::validate_images(&self.images)?;
        nested("files", self.files.validate())?;
        if (self.role == MessageRole::Event) != self.event.is_some() {
            return Err(invalid("event", "role"));
        }
        if let Some(event) = &self.event {
            nested("event", event.validate())?;
        }
        if self.sources.len() > CHAT_SOURCES_MAX {
            return Err(invalid("sources", "maxItems"));
        }
        nested("sources", self.sources.validate())?;
        nested("toolCalls", self.tool_calls.validate())?;
        nested("offeredTools", self.offered_tools.validate())?;
        check_commands(&self.commands)?;
        if self.plugins.len() > CHAT_PLUGINS_MAX {
            return Err(invalid("plugins", "maxItems"));
        }
        nested("plugins", self.plugins.validate())?;
        check_selections(&self.selections)?;
        check::safe_integer("tokensIn", self.tokens_in)?;
        check::safe_integer("tokensOut", self.tokens_out)?;
        check::safe_integer("tokensCached", self.tokens_cached)?;
        check::safe_integer("tokensReasoning", self.tokens_reasoning)?;
        check::safe_integer("durationMs", self.duration_ms)?;
        if let Some(recap) = &self.recap {
            check_recap(recap)?;
        }
        check_int("createdAt", self.created_at)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationDetailDto {
    #[serde(flatten)]
    pub conversation: ConversationDto,
    pub messages: Vec<MessageDto>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub compactions: Vec<ChatCompactionDto>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub older: Option<MessageId>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub pinned_messages: Option<Vec<MessageDto>>,
}

impl Validate for ConversationDetailDto {
    fn validate(&self) -> Result<(), AppError> {
        self.conversation.validate()?;
        nested("messages", self.messages.validate())?;
        nested("compactions", self.compactions.validate())?;
        nested("pinnedMessages", self.pinned_messages.validate())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSendInput {
    pub conversation_id: ConversationId,
    pub text: String,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub provider_id: Option<ProviderId>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub model_id: Option<String>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub settings: Option<ChatSettings>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub selections: Vec<DocumentSelectionDto>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub commands: Vec<ChatCommand>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plugins: Vec<IntegrationId>,
    #[serde(default, skip_serializing_if = "VendorTurnOptions::is_default")]
    pub vendor: VendorTurnOptions,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub images: Vec<crate::ImageAttachmentDto>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<crate::attachments::FileAttachmentDto>,
}

impl ChatSendInput {
    pub fn new(conversation_id: ConversationId, text: impl Into<String>) -> Self {
        Self {
            conversation_id,
            text: text.into(),
            images: Vec::new(),
            files: Vec::new(),
            provider_id: None,
            model_id: None,
            settings: None,
            selections: Vec::new(),
            commands: Vec::new(),
            plugins: Vec::new(),
            vendor: VendorTurnOptions::default(),
        }
    }

    pub fn text(&self) -> &str {
        js_trim(&self.text)
    }
}

impl Validate for ChatSendInput {
    fn validate(&self) -> Result<(), AppError> {
        crate::images::validate_images(&self.images)?;
        nested("files", self.files.validate())?;
        if self.images.is_empty() && self.files.is_empty() {
            check::trimmed_name("text", &self.text, CHAT_TEXT_MAX)?;
        } else {
            check::max_len("text", self.text(), CHAT_TEXT_MAX)?;
        }
        if let Some(model_id) = &self.model_id {
            check::non_empty("modelId", model_id)?;
        }
        if let Some(settings) = &self.settings {
            nested("settings", settings.validate())?;
        }
        check_commands(&self.commands)?;
        check_plugins(&self.plugins)?;
        check_selections(&self.selections)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatContextInput {
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub conversation_id: Option<ConversationId>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub project_id: Option<ProjectId>,
    pub provider_id: ProviderId,
    pub model_id: String,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub settings: Option<ChatSettings>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub system_prompt: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub commands: Vec<ChatCommand>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plugins: Vec<IntegrationId>,
}

impl Validate for ChatContextInput {
    fn validate(&self) -> Result<(), AppError> {
        if self.conversation_id.is_some() && self.project_id.is_some() {
            return Err(invalid("projectId", "conversationId"));
        }
        check::non_empty("modelId", &self.model_id)?;
        if let Some(settings) = &self.settings {
            nested("settings", settings.validate())?;
        }
        if let Some(prompt) = &self.system_prompt {
            check::max_len("systemPrompt", prompt, SYSTEM_PROMPT_MAX)?;
        }
        check_commands(&self.commands)?;
        check_plugins(&self.plugins)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatContextToolDto {
    pub key: String,
    pub tokens: u64,
    pub source: OfferedToolSource,
}

impl Validate for ChatContextToolDto {
    fn validate(&self) -> Result<(), AppError> {
        check_tool_key("key", &self.key)?;
        check::safe_integer("tokens", self.tokens)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatContextDto {
    pub context_window: u64,
    pub reserved_output: u64,
    pub system: u64,
    pub tools: u64,
    pub tool_items: Vec<ChatContextToolDto>,
    pub history: u64,
    pub history_messages: u64,
    pub trimmed: u64,
    pub total: u64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub compacted: u64,
}

impl Validate for ChatContextDto {
    fn validate(&self) -> Result<(), AppError> {
        positive("contextWindow", self.context_window)?;
        for (field, value) in [
            ("reservedOutput", self.reserved_output),
            ("system", self.system),
            ("tools", self.tools),
            ("history", self.history),
            ("historyMessages", self.history_messages),
            ("trimmed", self.trimmed),
            ("total", self.total),
            ("compacted", self.compacted),
        ] {
            check::safe_integer(field, value)?;
        }
        nested("toolItems", self.tool_items.validate())
    }
}

#[allow(clippy::trivially_copy_pass_by_ref)]
const fn is_zero(value: &u64) -> bool {
    *value == 0
}

wire_enum!(ChatPromptSection {
    DialogPrompt => "dialogPrompt",
    Profile => "profile",
    Project => "project",
    Memory => "memory",
    Notes => "notes",
    Knowledge => "knowledge",
    McpGuidance => "mcpGuidance",
    Command => "command",
    Skills => "skills",
    Workspace => "workspace",
    FileTools => "fileTools",
    ProcessTools => "processTools",
    EndedShells => "endedShells",
    Ask => "ask",
    ChatUi => "chatUi",
    Delegate => "delegate",
    Deferred => "deferred",
    Goal => "goal",
    ToolSpecs => "toolSpecs",
});

wire_enum!(ChatHistoryStatus {
    Included => "included",
    Trimmed => "trimmed",
    Skipped => "skipped",
    Compacted => "compacted",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPromptSectionDto {
    pub key: ChatPromptSection,
    pub tokens: u64,
    pub text: String,
}

impl Validate for ChatPromptSectionDto {
    fn validate(&self) -> Result<(), AppError> {
        check::safe_integer("tokens", self.tokens)
    }
}

wire_enum!(ChatCarriedKind {
    ToolCall => "toolCall",
    Source => "source",
});

wire_enum!(ChatCarriedStatus {
    Sent => "sent",
    Shortened => "shortened",
    Dropped => "dropped",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatCarriedPartDto {
    pub kind: ChatCarriedKind,
    pub label: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub marker: String,
    pub status: ChatCarriedStatus,
    pub tokens: u64,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub truncated: bool,
}

impl Validate for ChatCarriedPartDto {
    fn validate(&self) -> Result<(), AppError> {
        check::non_empty("label", &self.label)?;
        check::safe_integer("tokens", self.tokens)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatHistoryEntryDto {
    pub message_id: MessageId,
    pub role: MessageRole,
    pub status: ChatHistoryStatus,
    pub tokens: u64,
    pub text: String,
    pub reasoning_tokens: u64,
    #[serde(default)]
    pub carried: Vec<ChatCarriedPartDto>,
}

impl Validate for ChatHistoryEntryDto {
    fn validate(&self) -> Result<(), AppError> {
        for (field, value) in [
            ("tokens", self.tokens),
            ("reasoningTokens", self.reasoning_tokens),
        ] {
            check::safe_integer(field, value)?;
        }
        nested("carried", self.carried.validate())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStatsDto {
    pub context: ChatContextDto,
    pub tokenizer: String,
    pub sections: Vec<ChatPromptSectionDto>,
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub tool_schemas: std::collections::BTreeMap<String, Json>,
    pub deferred: Vec<String>,
    pub history: Vec<ChatHistoryEntryDto>,
}

impl Validate for ChatStatsDto {
    fn validate(&self) -> Result<(), AppError> {
        nested("context", self.context.validate())?;
        check::non_empty("tokenizer", &self.tokenizer)?;
        nested("sections", self.sections.validate())?;
        for key in self.tool_schemas.keys() {
            check_tool_key("toolSchemas", key)?;
        }
        for key in &self.deferred {
            check_tool_key("deferred", key)?;
        }
        nested("history", self.history.validate())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatActivityDto {
    pub first_day: Timestamp,
    pub daily_tokens: Vec<u64>,
    pub total_tokens: u64,
    pub peak_daily_tokens: u64,
    pub longest_turn_ms: u64,
    pub longest_streak: u64,
    pub current_streak: u64,
}

impl Validate for ChatActivityDto {
    fn validate(&self) -> Result<(), AppError> {
        check::timestamp("firstDay", self.first_day)?;
        if self.first_day % 86_400_000 != 0 {
            return Err(invalid("firstDay", "UTC midnight"));
        }
        check::int_range("dailyTokens", self.daily_tokens.len() as u64, 1, 371)?;
        for &tokens in &self.daily_tokens {
            check::safe_integer("dailyTokens", tokens)?;
        }
        check::safe_integer("totalTokens", self.total_tokens)?;
        check::safe_integer("peakDailyTokens", self.peak_daily_tokens)?;
        check::safe_integer("longestTurnMs", self.longest_turn_ms)?;
        check::safe_integer("longestStreak", self.longest_streak)?;
        check::safe_integer("currentStreak", self.current_streak)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TruncateConversationInput {
    pub id: ConversationId,
    pub message_id: MessageId,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchConversationInput {
    pub id: ConversationId,
    pub message_id: MessageId,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameConversationInput {
    pub id: ConversationId,
    pub title: String,
}

impl RenameConversationInput {
    pub fn title(&self) -> &str {
        js_trim(&self.title)
    }
}

impl Validate for RenameConversationInput {
    fn validate(&self) -> Result<(), AppError> {
        check_title(&self.title)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateConversationStoresInput {
    pub id: ConversationId,
    pub attached_store_ids: Vec<VectorStoreId>,
}

impl Validate for UpdateConversationStoresInput {
    fn validate(&self) -> Result<(), AppError> {
        check_attached_stores("attachedStoreIds", &self.attached_store_ids)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateConversationRelationsInput {
    pub id: ConversationId,
    pub use_relations: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinConversationInput {
    pub id: ConversationId,
    pub pinned: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveConversationInput {
    pub id: ConversationId,
    pub archived: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinMessageInput {
    pub id: ConversationId,
    pub message_id: MessageId,
    pub pinned: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateConversationRetrievalInput {
    pub id: ConversationId,
    pub retrieval_mode: RetrievalMode,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatCommandDto {
    pub command: ChatCommand,
    pub description: String,
}

impl Validate for ChatCommandDto {
    fn validate(&self) -> Result<(), AppError> {
        check::non_empty("description", js_trim(&self.description))?;
        check::max_len("description", &self.description, 500)
    }
}

pub type ChatCommandsOutput = Vec<ChatCommandDto>;

pub type ChatConversationsListOutput = Vec<ConversationDto>;

pub const CHAT_EVAL_MODES_MAX: usize = 3;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatEvalInput {
    pub store_id: VectorStoreId,
    pub provider_id: ProviderId,
    pub model_id: String,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::wire::present"
    )]
    pub modes: Option<Vec<RetrievalMode>>,
}

impl ChatEvalInput {
    pub fn modes(&self) -> Vec<RetrievalMode> {
        let mut modes = Vec::new();
        for mode in self
            .modes
            .clone()
            .unwrap_or_else(|| vec![RetrievalMode::Auto, RetrievalMode::Agentic])
        {
            if !modes.contains(&mode) {
                modes.push(mode);
            }
        }
        modes
    }
}

impl Validate for ChatEvalInput {
    fn validate(&self) -> Result<(), AppError> {
        check::non_empty("modelId", &self.model_id)?;
        if let Some(modes) = &self.modes {
            if modes.is_empty() {
                return Err(invalid("modes", "minItems"));
            }
            if modes.len() > CHAT_EVAL_MODES_MAX {
                return Err(invalid("modes", "maxItems"));
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatEvalCaseDto {
    pub case_id: String,
    pub question: String,
    pub cited: Vec<String>,
    pub hit: bool,
    pub searches: u64,
    #[serde(deserialize_with = "crate::wire::nullable")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatEvalModeDto {
    pub mode: RetrievalMode,
    pub hit_rate: f64,
    pub average_searches: f64,
    pub cases: Vec<ChatEvalCaseDto>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatEvalRunDto {
    pub store_id: VectorStoreId,
    pub model_id: String,
    pub ran_at: Timestamp,
    pub modes: Vec<ChatEvalModeDto>,
}

impl Validate for ChatEvalRunDto {
    fn validate(&self) -> Result<(), AppError> {
        check_int("ranAt", self.ran_at)?;
        for mode in &self.modes {
            check::number_range("hitRate", mode.hit_rate, 0.0, 1.0)?;
            for case in &mode.cases {
                check::safe_integer("searches", case.searches)?;
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatAttachInput {
    pub conversation_id: ConversationId,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatAttachDto {
    pub run: RunHandleDto,
    #[serde(deserialize_with = "crate::wire::nullable")]
    pub seq: Option<EventSeq>,
    pub started_at: Timestamp,
    pub content: String,
    pub reasoning: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rounds: Vec<ChatRoundDto>,
    pub tool_calls: Vec<ChatToolCallDto>,
    pub approvals: Vec<ApprovalRequestDto>,
    pub questions: Vec<QuestionRequestDto>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub compacting: bool,
}

impl Validate for ChatAttachDto {
    fn validate(&self) -> Result<(), AppError> {
        if let Some(seq) = self.seq {
            check::safe_integer("seq", seq)?;
        }
        check_int("startedAt", self.started_at)?;
        nested("toolCalls", self.tool_calls.validate())?;
        nested("questions", self.questions.validate())
    }
}

pub type ChatAttachOutput = Option<ChatAttachDto>;

wire_enum!(ConversationExportFormat {
    Json => "json",
    Markdown => "markdown",
});

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportConversationInput {
    pub id: ConversationId,
    pub format: ConversationExportFormat,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationExportDto {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
}

impl Validate for ConversationExportDto {
    fn validate(&self) -> Result<(), AppError> {
        if let Some(path) = &self.path {
            check::non_empty("path", path)?;
            check::max_len("path", path, DOCUMENT_PATH_MAX)?;
        }
        Ok(())
    }
}

crate::validate::no_refinements!(
    BranchConversationInput,
    ChatAttachInput,
    ChatRoundDto,
    ConversationRef,
    ExportConversationInput,
    PinConversationInput,
    ArchiveConversationInput,
    PinMessageInput,
    TruncateConversationInput,
    UpdateConversationRelationsInput,
    UpdateConversationRetrievalInput
);

#[cfg(test)]
mod tests {
    use super::*;
    use crate::validate::parse;
    use serde_json::json;

    const PROVIDER: &str = "0199aa11-1111-7111-8111-111111111111";
    const CONVERSATION: &str = "0199aa11-2222-7111-8111-111111111111";

    #[test]
    fn statuses_and_roles_use_the_wire_names() {
        assert_eq!(
            serde_json::to_value(ChatToolCallStatus::ALL).expect("serialises"),
            json!([
                "running",
                "awaiting-approval",
                "awaiting-answer",
                "succeeded",
                "failed",
                "refused",
                "denied",
                "cancelled"
            ])
        );
        assert_eq!(
            MessageRole::parse("assistant"),
            Some(MessageRole::Assistant)
        );
    }

    #[test]
    fn a_create_input_applies_its_defaults_and_trims() {
        let input = parse::<CreateConversationInput>(json!({
            "providerId": PROVIDER,
            "modelId": "m",
            "title": "  Plans  "
        }))
        .expect("parses");
        assert_eq!(input.title(), "Plans");
        assert_eq!(input.settings(), ChatSettings::default());
        assert!(!input.use_relations());
        let bare =
            parse::<CreateConversationInput>(json!({ "providerId": PROVIDER, "modelId": "m" }))
                .expect("parses");
        assert_eq!(bare.title(), DEFAULT_CONVERSATION_TITLE);
        assert!(
            parse::<CreateConversationInput>(
                json!({ "providerId": PROVIDER, "modelId": "m", "title": "   " })
            )
            .is_err()
        );
    }

    #[test]
    fn a_send_input_needs_text_and_valid_settings() {
        let input =
            parse::<ChatSendInput>(json!({ "conversationId": CONVERSATION, "text": " hi " }))
                .expect("parses");
        assert_eq!(input.text(), "hi");
        assert!(input.commands.is_empty());
        assert!(input.plugins.is_empty());
        let command = parse::<ChatSendInput>(json!({
            "conversationId": CONVERSATION,
            "text": "открой сайт",
            "commands": ["browser-use", "goal"],
            "plugins": ["0199aa11-1111-7111-8111-000000000001", "0199aa11-1111-7111-8111-000000000002"]
        }))
        .expect("parses");
        assert_eq!(
            command.commands,
            [ChatCommand::BrowserUse, ChatCommand::Goal]
        );
        assert_eq!(command.plugins.len(), 2);
        assert!(
            parse::<ChatSendInput>(json!({
                "conversationId": CONVERSATION,
                "text": "x",
                "commands": ["unknown"]
            }))
            .is_err()
        );
        assert!(
            parse::<ChatSendInput>(json!({
                "conversationId": CONVERSATION,
                "text": "x",
                "commands": ["goal", "goal"]
            }))
            .is_err()
        );
        assert!(
            parse::<ChatSendInput>(json!({ "conversationId": CONVERSATION, "text": "  " }))
                .is_err()
        );
        assert!(
            parse::<ChatSendInput>(json!({
                "conversationId": CONVERSATION,
                "text": "x",
                "settings": { "temperature": 3 }
            }))
            .is_err()
        );
    }

    #[test]
    fn a_message_fills_its_defaults() {
        let message = parse::<MessageDto>(json!({
            "id": CONVERSATION,
            "conversationId": CONVERSATION,
            "role": "user",
            "content": "x",
            "tokensIn": 1,
            "tokensOut": 0,
            "usageEstimated": true,
            "durationMs": 0,
            "runId": null,
            "partial": false,
            "createdAt": 1
        }))
        .expect("parses");
        assert_eq!(message.reasoning, "");
        assert!(message.tool_calls.is_empty());
        assert!(message.sources.is_empty());
    }

    fn web(url: &str) -> ChatSourceDto {
        ChatSourceDto::Web(WebSourceDto {
            url: url.to_owned(),
            title: url.to_owned(),
            snippet: String::new(),
            date: None,
            icon: None,
        })
    }

    fn vector(document: &str) -> ChatSourceDto {
        ChatSourceDto::Vector(ChatCitationDto {
            store_id: VectorStoreId::parse("0199aa11-5555-7111-8111-111111111111")
                .expect("store id"),
            document_id: document.to_owned(),
            source_path: "a.md".to_owned(),
            chunk_index: 0,
            score: 0.5,
            section: String::new(),
            page: None,
            related: None,
        })
    }

    #[test]
    fn replacing_one_kind_keeps_the_others_and_lists_vector_before_web() {
        let stored = vec![web("https://old.example/"), vector("a")];
        let merged = replace_sources(
            &stored,
            ChatSourceKind::Web,
            [
                web("https://b.example/"),
                vector("ignored"),
                web("https://a.example/"),
            ],
        );
        assert_eq!(
            merged,
            [
                vector("a"),
                web("https://b.example/"),
                web("https://a.example/")
            ]
        );
        let message_sources = replace_sources(&merged, ChatSourceKind::Vector, [vector("c")]);
        assert_eq!(
            message_sources,
            [
                vector("c"),
                web("https://b.example/"),
                web("https://a.example/")
            ]
        );
    }

    #[test]
    fn a_source_carries_its_kind_on_the_wire() {
        assert_eq!(
            serde_json::to_value(web("https://a.example/")).expect("serialises")["kind"],
            json!("web")
        );
        assert_eq!(
            serde_json::to_value(vector("a")).expect("serialises")["kind"],
            json!("vector")
        );
    }
}
