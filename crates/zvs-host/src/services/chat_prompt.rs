use std::collections::HashMap;
use std::path::Path;
use std::sync::LazyLock;

use zvs_contract::{
    ChatHistoryEntryDto, ChatHistoryStatus, ChatPromptSection, MessageDto, MessageId, MessageRole,
};

use super::chat::subagent::{AGENT_DELEGATE, DELEGATE_HEADING, DELEGATE_NAME, DELEGATE_RULES};
use super::chat::{
    FILE_TOOLS_HEADING, FILE_TOOLS_RULES, PROCESS_TOOLS_HEADING, PROCESS_TOOLS_RULES,
};
use super::chat_ask::{ASK_RULES, ASK_TOOL, ASK_TOOL_NAME, CHAT_UI_RULES};
use super::chat_carry::Carried;
use super::chat_history::{MESSAGE_OVERHEAD, tokens, with_selections};
use super::chat_memory::{MEMORY_TOOL, MEMORY_TOOL_NAME};
use super::chat_tools::{OfferedTool, TOOL_RESULTS_INSTRUCTION, tool_specs_json};
use crate::drivers::ai::{ChatMessage, ChatRole};

static FILES: LazyLock<String> =
    LazyLock::new(|| format!("{FILE_TOOLS_HEADING} (when available)\n{FILE_TOOLS_RULES}"));
static PROCESSES: LazyLock<String> =
    LazyLock::new(|| format!("{PROCESS_TOOLS_HEADING} (when available)\n{PROCESS_TOOLS_RULES}"));
static DELEGATION: LazyLock<String> = LazyLock::new(|| {
    format!("{DELEGATE_HEADING} (if {DELEGATE_NAME} is available)\n{DELEGATE_RULES}")
});

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PromptParts {
    pub tool_guidance: String,
    pub profile: String,
    pub memory: String,
    pub knowledge: String,
    pub mcp_guidance: String,
    pub command: String,
    pub skills: String,
    pub workspace: String,
    pub ended_shells: String,
    pub deferred: String,
    pub goal: String,
}

impl PromptParts {
    pub fn sections(&self) -> [(ChatPromptSection, &str); 16] {
        use ChatPromptSection::*;
        [
            (Profile, &self.profile),
            (Workspace, &self.workspace),
            (ToolSpecs, &self.tool_guidance),
            (Ask, ASK_RULES),
            (ChatUi, CHAT_UI_RULES),
            (Skills, &self.skills),
            (Memory, &self.memory),
            (FileTools, &FILES),
            (Delegate, &DELEGATION),
            (ProcessTools, &PROCESSES),
            (Knowledge, &self.knowledge),
            (McpGuidance, &self.mcp_guidance),
            (Command, &self.command),
            (EndedShells, &self.ended_shells),
            (Deferred, &self.deferred),
            (Goal, &self.goal),
        ]
    }

    pub fn compose(&self) -> String {
        self.compose_where(|_| true)
    }

    pub fn compose_where(&self, keep: impl Fn(ChatPromptSection) -> bool) -> String {
        join(
            self.sections()
                .into_iter()
                .filter(|(section, _)| keep(*section))
                .map(|(_, text)| text),
        )
    }

    // Providers receive schemas separately. Only the meter and inspector need their JSON.
    pub fn include_schemas(&mut self, offered: &[OfferedTool]) {
        if !offered.is_empty() {
            self.tool_guidance.push('\n');
            self.tool_guidance.push_str(&tool_specs_json(offered));
        }
    }
}

pub fn tool_guidance(offered: &[OfferedTool], images_supported: bool) -> String {
    if offered.is_empty() {
        return String::new();
    }
    let viewing = crate::images::viewing_section(offered, images_supported);
    let mut guidance = join([TOOL_RESULTS_INSTRUCTION, &viewing].into_iter());
    // A registered tool can occupy a bridge's usual wire name.
    for (key, name) in [
        (ASK_TOOL, ASK_TOOL_NAME),
        (MEMORY_TOOL, MEMORY_TOOL_NAME),
        (AGENT_DELEGATE, DELEGATE_NAME),
    ] {
        if let Some(tool) = offered
            .iter()
            .find(|tool| tool.key == key && tool.name != name)
        {
            guidance.push_str(&format!("\nFor {name} use {}.", tool.name));
        }
    }
    guidance
}

fn join<'a>(parts: impl Iterator<Item = &'a str>) -> String {
    parts
        .filter(|part| !part.trim().is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

pub const fn in_tool_block(section: ChatPromptSection) -> bool {
    matches!(
        section,
        ChatPromptSection::ToolSpecs | ChatPromptSection::Deferred
    )
}

pub fn sendable(message: &MessageDto) -> bool {
    message.role != MessageRole::Assistant
        || !message.content.trim().is_empty()
        || !message.tool_calls.is_empty()
}

const fn chat_role(role: MessageRole) -> ChatRole {
    match role {
        MessageRole::User | MessageRole::Event => ChatRole::User,
        MessageRole::Assistant => ChatRole::Assistant,
    }
}

pub(super) fn model_text(message: &MessageDto, folder: Option<&Path>) -> String {
    crate::chat_attachments::with_paths(
        with_selections(&message.content, &message.selections),
        folder,
        &message.files,
    )
}

pub fn model_message(message: &MessageDto, folder: Option<&Path>) -> ChatMessage {
    ChatMessage::new(chat_role(message.role), model_text(message, folder))
        .with_images(message.images.clone())
}

pub fn sendable_messages(messages: &[MessageDto]) -> Vec<&MessageDto> {
    messages
        .iter()
        .filter(|message| sendable(message))
        .collect()
}

pub fn model_history(messages: &[MessageDto], folder: Option<&Path>) -> Vec<ChatMessage> {
    sendable_messages(messages)
        .into_iter()
        .map(|message| model_message(message, folder))
        .collect()
}

fn count(value: i64) -> u64 {
    u64::try_from(value).unwrap_or(0)
}

pub fn history_entries(
    messages: &[MessageDto],
    trimmed: usize,
    carried: &HashMap<MessageId, Carried>,
    folder: Option<&Path>,
) -> Vec<ChatHistoryEntryDto> {
    let mut remaining = trimmed;
    messages
        .iter()
        .map(|message| {
            let text = model_text(message, folder);
            let status = if !sendable(message) {
                ChatHistoryStatus::Skipped
            } else if remaining > 0 {
                remaining -= 1;
                ChatHistoryStatus::Trimmed
            } else {
                ChatHistoryStatus::Included
            };
            ChatHistoryEntryDto {
                message_id: message.id,
                role: message.role,
                status,
                tokens: count(tokens(&text) + MESSAGE_OVERHEAD),
                text,
                reasoning_tokens: count(tokens(&message.reasoning)),
                carried: carried
                    .get(&message.id)
                    .map(Carried::parts)
                    .unwrap_or_default(),
            }
        })
        .collect()
}

pub fn compacted_entries(
    messages: &[MessageDto],
    folder: Option<&Path>,
) -> Vec<ChatHistoryEntryDto> {
    messages
        .iter()
        .map(|message| {
            let text = model_text(message, folder);
            ChatHistoryEntryDto {
                message_id: message.id,
                role: message.role,
                status: if sendable(message) {
                    ChatHistoryStatus::Compacted
                } else {
                    ChatHistoryStatus::Skipped
                },
                tokens: count(tokens(&text) + MESSAGE_OVERHEAD),
                text,
                reasoning_tokens: count(tokens(&message.reasoning)),
                carried: Vec::new(),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn message(id: &str, role: &str, content: &str) -> MessageDto {
        serde_json::from_value(json!({
            "id": id,
            "conversationId": "0199aa11-1111-7111-8111-111111111111",
            "role": role,
            "content": content,
            "tokensIn": 0,
            "tokensOut": 0,
            "usageEstimated": true,
            "durationMs": 0,
            "runId": null,
            "partial": false,
            "createdAt": 1,
        }))
        .expect("a message")
    }

    const IDS: [&str; 4] = [
        "0199aa11-2222-7222-8222-000000000001",
        "0199aa11-2222-7222-8222-000000000002",
        "0199aa11-2222-7222-8222-000000000003",
        "0199aa11-2222-7222-8222-000000000004",
    ];

    #[test]
    fn sections_join_in_a_fixed_order_and_skip_blank_parts() {
        let parts = PromptParts {
            profile: "Profile".to_owned(),
            tool_guidance: "Tools".to_owned(),
            memory: "  ".to_owned(),
            goal: "Goal".to_owned(),
            workspace: "Folder".to_owned(),
            ..PromptParts::default()
        };
        assert_eq!(
            parts.compose(),
            [
                "Profile",
                "Folder",
                "Tools",
                ASK_RULES,
                CHAT_UI_RULES,
                &FILES,
                &DELEGATION,
                &PROCESSES,
                "Goal"
            ]
            .join("\n\n")
        );
        assert_eq!(
            parts.compose_where(|section| !in_tool_block(section)),
            [
                "Profile",
                "Folder",
                ASK_RULES,
                CHAT_UI_RULES,
                &FILES,
                &DELEGATION,
                &PROCESSES,
                "Goal"
            ]
            .join("\n\n")
        );
    }

    #[test]
    fn a_renamed_bridge_is_identified_in_the_tool_block() {
        use crate::services::chat_ask::ask_tool;
        let first = ask_tool(&[]);
        let second = ask_tool(&[first]);
        assert_ne!(second.name, ASK_TOOL_NAME);
        let guidance = tool_guidance(std::slice::from_ref(&second), false);
        assert!(guidance.contains(&second.name));
    }

    #[test]
    fn an_empty_answer_is_left_out_of_the_history() {
        let messages = [
            message(IDS[0], "user", "Вопрос"),
            message(IDS[1], "assistant", "  "),
            message(IDS[2], "user", "Повтор"),
            message(IDS[3], "assistant", "Ответ"),
        ];
        assert_eq!(
            model_history(&messages, None),
            [
                ChatMessage::user("Вопрос"),
                ChatMessage::user("Повтор"),
                ChatMessage::assistant("Ответ"),
            ]
        );
    }

    #[test]
    fn history_entries_mark_skipped_trimmed_and_included_messages() {
        let messages = [
            message(IDS[0], "user", "Вопрос"),
            message(IDS[1], "assistant", ""),
            message(IDS[2], "user", "Повтор"),
            message(IDS[3], "assistant", "Ответ"),
        ];
        let entries = history_entries(&messages, 2, &HashMap::new(), None);
        assert_eq!(
            entries.iter().map(|entry| entry.status).collect::<Vec<_>>(),
            [
                ChatHistoryStatus::Trimmed,
                ChatHistoryStatus::Skipped,
                ChatHistoryStatus::Trimmed,
                ChatHistoryStatus::Included,
            ]
        );
        assert_eq!(entries[3].tokens, count(tokens("Ответ") + MESSAGE_OVERHEAD));
    }
}
