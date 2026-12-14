use rusqlite::types::Value as SqlValue;
use rusqlite::{Connection, OptionalExtension, params, params_from_iter};
use zvs_contract::{
    ChatGoalDto, ChatRoundDto, ChatSettings, ChatSourceDto, ChatToolCallDto, OfferedToolDto,
    RetrievalMode, Timestamp,
};

use crate::data::schema::columns::{EnumColumn, json_text};
use crate::data::schema::{CompactionRow, ConversationRow, MessageRow};

pub const DAY_MS: i64 = 86_400_000;

pub struct ActivityDay {
    pub day: i64,
    pub tokens: u64,
    pub longest_turn_ms: u64,
}

pub(crate) fn activity_days(
    connection: &Connection,
    now: Timestamp,
) -> rusqlite::Result<Vec<ActivityDay>> {
    let mut statement = connection.prepare_cached(
        "WITH turns AS (
            SELECT MIN(created_at) / ?1 AS day,
                   MAX(MAX(tokens_in, 0) + MAX(tokens_out, 0)) AS tokens,
                   MAX(MAX(duration_ms, 0)) AS duration
            FROM message
            WHERE role = 'assistant' AND run_id IS NOT NULL AND partial = 0
                AND created_at BETWEEN 0 AND ?2
            GROUP BY run_id
        )
        SELECT day, SUM(tokens), MAX(duration) FROM turns GROUP BY day ORDER BY day",
    )?;
    statement
        .query_map(params![DAY_MS, now], |row| {
            Ok(ActivityDay {
                day: row.get(0)?,
                tokens: row.get::<_, i64>(1)?.try_into().unwrap_or_default(),
                longest_turn_ms: row.get::<_, i64>(2)?.try_into().unwrap_or_default(),
            })
        })?
        .collect()
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct ConversationPatch {
    pub title: Option<String>,
    pub provider_id: Option<String>,
    pub model_id: Option<String>,
    pub settings: Option<ChatSettings>,
    pub attached_store_ids: Option<Vec<String>>,
    pub use_relations: Option<bool>,
    pub retrieval_mode: Option<RetrievalMode>,
    pub working_folder: Option<Option<String>>,
    pub turn_folder: Option<Option<String>>,
    pub pinned: Option<bool>,
    pub goal: Option<Option<ChatGoalDto>>,
    pub updated_at: Option<Timestamp>,
}

impl ConversationPatch {
    pub fn touched(now: Timestamp) -> Self {
        Self {
            updated_at: Some(now),
            ..Self::default()
        }
    }

    fn assignments(&self) -> rusqlite::Result<Vec<(&'static str, SqlValue)>> {
        let mut assignments = Vec::new();
        if let Some(title) = &self.title {
            assignments.push(("title", SqlValue::Text(title.clone())));
        }
        if let Some(provider_id) = &self.provider_id {
            assignments.push(("provider_id", SqlValue::Text(provider_id.clone())));
        }
        if let Some(model_id) = &self.model_id {
            assignments.push(("model_id", SqlValue::Text(model_id.clone())));
        }
        if let Some(settings) = &self.settings {
            assignments.push(("settings", SqlValue::Text(json_text(settings)?)));
        }
        if let Some(ids) = &self.attached_store_ids {
            assignments.push(("attached_store_ids", SqlValue::Text(json_text(ids)?)));
        }
        if let Some(use_relations) = self.use_relations {
            assignments.push(("use_relations", SqlValue::Integer(i64::from(use_relations))));
        }
        if let Some(mode) = self.retrieval_mode {
            assignments.push(("retrieval_mode", SqlValue::Text(mode.as_str().to_owned())));
        }
        if let Some(folder) = &self.working_folder {
            assignments.push((
                "working_folder",
                folder.clone().map_or(SqlValue::Null, SqlValue::Text),
            ));
        }
        if let Some(folder) = &self.turn_folder {
            assignments.push((
                "turn_folder",
                folder.clone().map_or(SqlValue::Null, SqlValue::Text),
            ));
        }
        if let Some(pinned) = self.pinned {
            assignments.push(("pinned", SqlValue::Integer(i64::from(pinned))));
        }
        if let Some(goal) = &self.goal {
            assignments.push((
                "goal",
                match goal {
                    Some(goal) => SqlValue::Text(json_text(goal)?),
                    None => SqlValue::Null,
                },
            ));
        }
        if let Some(updated_at) = self.updated_at {
            assignments.push(("updated_at", SqlValue::Integer(updated_at)));
        }
        Ok(assignments)
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct MessagePatch {
    pub content: Option<String>,
    pub reasoning: Option<String>,
    pub sources: Option<Vec<ChatSourceDto>>,
    pub offered_tools: Option<Vec<OfferedToolDto>>,
    pub rounds: Option<Vec<ChatRoundDto>>,
    pub tokens_in: Option<i64>,
    pub tokens_out: Option<i64>,
    pub tokens_cached: Option<i64>,
    pub tokens_reasoning: Option<i64>,
    pub usage_estimated: Option<bool>,
    pub duration_ms: Option<i64>,
    pub run_id: Option<Option<String>>,
    pub partial: Option<bool>,
    pub pinned: Option<bool>,
    pub recap: Option<Option<String>>,
}

impl MessagePatch {
    fn assignments(&self) -> rusqlite::Result<Vec<(&'static str, SqlValue)>> {
        let mut assignments = Vec::new();
        if let Some(content) = &self.content {
            assignments.push(("content", SqlValue::Text(content.clone())));
        }
        if let Some(reasoning) = &self.reasoning {
            assignments.push(("reasoning", SqlValue::Text(reasoning.clone())));
        }
        if let Some(sources) = &self.sources {
            assignments.push(("sources", SqlValue::Text(json_text(sources)?)));
        }
        if let Some(offered) = &self.offered_tools {
            assignments.push(("offered_tools", SqlValue::Text(json_text(offered)?)));
        }
        if let Some(rounds) = &self.rounds {
            assignments.push(("rounds", SqlValue::Text(json_text(rounds)?)));
        }
        if let Some(tokens) = self.tokens_in {
            assignments.push(("tokens_in", SqlValue::Integer(tokens)));
        }
        if let Some(tokens) = self.tokens_out {
            assignments.push(("tokens_out", SqlValue::Integer(tokens)));
        }
        if let Some(tokens) = self.tokens_cached {
            assignments.push(("tokens_cached", SqlValue::Integer(tokens)));
        }
        if let Some(tokens) = self.tokens_reasoning {
            assignments.push(("tokens_reasoning", SqlValue::Integer(tokens)));
        }
        if let Some(estimated) = self.usage_estimated {
            assignments.push(("usage_estimated", SqlValue::Integer(i64::from(estimated))));
        }
        if let Some(duration) = self.duration_ms {
            assignments.push(("duration_ms", SqlValue::Integer(duration)));
        }
        if let Some(run_id) = &self.run_id {
            assignments.push((
                "run_id",
                run_id.clone().map_or(SqlValue::Null, SqlValue::Text),
            ));
        }
        if let Some(partial) = self.partial {
            assignments.push(("partial", SqlValue::Integer(i64::from(partial))));
        }
        if let Some(pinned) = self.pinned {
            assignments.push(("pinned", SqlValue::Integer(i64::from(pinned))));
        }
        if let Some(recap) = &self.recap {
            assignments.push((
                "recap",
                recap.clone().map_or(SqlValue::Null, SqlValue::Text),
            ));
        }
        Ok(assignments)
    }
}

pub struct ChatRepository<'c> {
    connection: &'c Connection,
}

impl<'c> ChatRepository<'c> {
    pub const fn new(connection: &'c Connection) -> Self {
        Self { connection }
    }

    pub fn list(&self) -> rusqlite::Result<Vec<ConversationRow>> {
        self.connection
            .prepare_cached(&format!(
                "SELECT {} FROM conversation ORDER BY pinned DESC, updated_at DESC, id DESC",
                ConversationRow::COLUMNS
            ))?
            .query_map([], ConversationRow::from_row)?
            .collect()
    }

    pub fn search(&self, query: &str) -> rusqlite::Result<Vec<String>> {
        let phrase = format!("\"{}\"*", query.replace('"', "\"\""));
        let mut statement = self.connection.prepare_cached(
            "SELECT DISTINCT message.conversation_id FROM message_search
             JOIN message ON message.rowid = message_search.rowid WHERE message_search MATCH ?1",
        )?;
        statement.query_map([phrase], |row| row.get(0))?.collect()
    }

    pub fn get(&self, id: &str) -> rusqlite::Result<Option<ConversationRow>> {
        self.connection
            .prepare_cached(&format!(
                "SELECT {} FROM conversation WHERE id = ?1",
                ConversationRow::COLUMNS
            ))?
            .query_row([id], ConversationRow::from_row)
            .optional()
    }

    pub fn create(&self, row: &ConversationRow) -> rusqlite::Result<ConversationRow> {
        self.put_metadata(row, "")
    }

    pub(crate) fn project_metadata(&self, row: &ConversationRow) -> rusqlite::Result<()> {
        self.put_metadata(row, &upsert(ConversationRow::COLUMNS))?;
        Ok(())
    }

    fn put_metadata(
        &self,
        row: &ConversationRow,
        conflict: &str,
    ) -> rusqlite::Result<ConversationRow> {
        self.connection
            .prepare_cached(&format!(
                "INSERT INTO conversation ({0}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16) {conflict} RETURNING {0}",
                ConversationRow::COLUMNS
            ))?
            .query_row(
                params![
                    row.id,
                    row.title,
                    row.provider_id,
                    row.model_id,
                    json_text(&row.settings)?,
                    row.system_prompt,
                    json_text(&row.attached_store_ids)?,
                    row.use_relations,
                    EnumColumn(row.retrieval_mode),
                    row.working_folder,
                    row.turn_folder,
                    row.profile,
                    row.pinned,
                    row.goal.as_ref().map(json_text).transpose()?,
                    row.created_at,
                    row.updated_at,
                ],
                ConversationRow::from_row,
            )
    }

    pub fn update(
        &self,
        id: &str,
        patch: &ConversationPatch,
    ) -> rusqlite::Result<Option<ConversationRow>> {
        let assignments = patch.assignments()?;
        if assignments.is_empty() {
            return self.get(id);
        }
        let set = assignments
            .iter()
            .map(|(column, _)| format!("{column} = ?"))
            .collect::<Vec<_>>()
            .join(", ");
        let values = assignments
            .into_iter()
            .map(|(_, value)| value)
            .chain([SqlValue::Text(id.to_owned())]);
        self.connection
            .prepare_cached(&format!(
                "UPDATE conversation SET {set} WHERE id = ? RETURNING {}",
                ConversationRow::COLUMNS
            ))?
            .query_row(params_from_iter(values), ConversationRow::from_row)
            .optional()
    }

    pub fn remove(&self, id: &str) -> rusqlite::Result<()> {
        self.connection
            .prepare_cached("DELETE FROM conversation WHERE id = ?1")?
            .execute([id])?;
        Ok(())
    }

    pub fn activity_days(&self, now: Timestamp) -> rusqlite::Result<Vec<ActivityDay>> {
        activity_days(self.connection, now)
    }

    pub fn messages(&self, conversation_id: &str) -> rusqlite::Result<Vec<MessageRow>> {
        self.connection
            .prepare_cached(&format!(
                "SELECT {} FROM message WHERE conversation_id = ?1 ORDER BY created_at ASC, id ASC",
                MessageRow::COLUMNS
            ))?
            .query_map([conversation_id], MessageRow::from_row)?
            .collect()
    }

    pub fn message_page(
        &self,
        conversation_id: &str,
        before: Option<&str>,
        limit: u16,
    ) -> rusqlite::Result<Vec<MessageRow>> {
        let before = match before {
            Some(id) => Some((
                self.connection.query_row(
                    "SELECT created_at FROM message WHERE id = ?1 AND conversation_id = ?2",
                    params![id, conversation_id],
                    |row| row.get::<_, i64>(0),
                )?,
                id,
            )),
            None => None,
        };
        let mut query = self.connection.prepare_cached(&format!(
            "SELECT {} FROM message WHERE conversation_id = ?1 AND (created_at, id) < (?2, ?3)
             ORDER BY created_at DESC, id DESC LIMIT ?4",
            MessageRow::COLUMNS,
        ))?;
        let (time, id) = before.unwrap_or((i64::MAX, ""));
        query
            .query_map(
                params![conversation_id, time, id, limit],
                MessageRow::from_row,
            )?
            .collect()
    }

    pub fn pinned_messages(&self, conversation_id: &str) -> rusqlite::Result<Vec<MessageRow>> {
        let mut query = self.connection.prepare_cached(&format!(
            "SELECT {} FROM message WHERE conversation_id = ?1 AND pinned = 1 ORDER BY created_at, id",
            MessageRow::COLUMNS,
        ))?;
        query
            .query_map([conversation_id], MessageRow::from_row)?
            .collect()
    }

    pub fn add_message(&self, row: &MessageRow) -> rusqlite::Result<MessageRow> {
        self.put_message(row, false)?;
        self.get_message(&row.id)?
            .ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    pub(crate) fn project_message(&self, row: &MessageRow) -> rusqlite::Result<()> {
        self.put_message(row, true)
    }

    fn put_message(&self, row: &MessageRow, project: bool) -> rusqlite::Result<()> {
        const COLUMNS: &str = "id, conversation_id, role, content, reasoning, sources, selections, commands, plugins, offered_tools, rounds, tokens_in, tokens_out, tokens_cached, tokens_reasoning, usage_estimated, duration_ms, run_id, partial, pinned, event, created_at, images, recap, files";
        let conflict = if project {
            upsert(COLUMNS)
        } else {
            String::new()
        };
        self.connection
            .prepare_cached(&format!(
                "INSERT INTO message ({COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25) {conflict}",
            ))?
            .execute(params![
                row.id,
                row.conversation_id,
                row.role.as_str(),
                row.content,
                row.reasoning,
                json_text(&row.sources)?,
                json_text(&row.selections)?,
                json_text(&row.commands)?,
                json_text(&row.plugins)?,
                json_text(&row.offered_tools)?,
                json_text(&row.rounds)?,
                row.tokens_in,
                row.tokens_out,
                row.tokens_cached,
                row.tokens_reasoning,
                row.usage_estimated,
                row.duration_ms,
                row.run_id,
                row.partial,
                row.pinned,
                row.event.as_ref().map(json_text).transpose()?,
                row.created_at,
                json_text(&row.images)?,
                row.recap,
                json_text(&row.files)?,
            ])?;
        if project {
            self.connection.execute(
                "DELETE FROM message_tool_call WHERE message_id = ?1",
                [&row.id],
            )?;
        }
        let calls: Vec<(usize, &ChatToolCallDto)> = row.tool_calls.iter().enumerate().collect();
        self.put_tool_calls(&row.id, &calls)
    }

    pub fn put_tool_calls(
        &self,
        message_id: &str,
        calls: &[(usize, &ChatToolCallDto)],
    ) -> rusqlite::Result<()> {
        let mut statement = self.connection.prepare_cached(
            "INSERT INTO message_tool_call (message_id, idx, call) VALUES (?1, ?2, ?3) \
             ON CONFLICT (message_id, idx) DO UPDATE SET call = excluded.call",
        )?;
        for (index, call) in calls {
            statement.execute(params![
                message_id,
                i64::try_from(*index).unwrap_or(i64::MAX),
                json_text(call)?
            ])?;
        }
        Ok(())
    }

    pub fn get_message(&self, id: &str) -> rusqlite::Result<Option<MessageRow>> {
        self.connection
            .prepare_cached(&format!(
                "SELECT {} FROM message WHERE id = ?1",
                MessageRow::COLUMNS
            ))?
            .query_row([id], MessageRow::from_row)
            .optional()
    }

    pub fn update_message(&self, id: &str, patch: &MessagePatch) -> rusqlite::Result<()> {
        let assignments = patch.assignments()?;
        if assignments.is_empty() {
            return Ok(());
        }
        let set = assignments
            .iter()
            .map(|(column, _)| format!("{column} = ?"))
            .collect::<Vec<_>>()
            .join(", ");
        let values = assignments
            .into_iter()
            .map(|(_, value)| value)
            .chain([SqlValue::Text(id.to_owned())]);
        self.connection
            .prepare_cached(&format!("UPDATE message SET {set} WHERE id = ?"))?
            .execute(params_from_iter(values))?;
        Ok(())
    }

    pub fn append_message(
        &self,
        id: &str,
        content: &str,
        reasoning: &str,
        tokens_out: i64,
        now: Timestamp,
    ) -> rusqlite::Result<()> {
        self.connection
            .prepare_cached(
                "UPDATE message SET content = content || ?2, reasoning = reasoning || ?3, \
                 tokens_out = tokens_out + CASE WHEN usage_estimated THEN ?4 ELSE 0 END, \
                 duration_ms = MAX(?5 - created_at, 0) WHERE id = ?1",
            )?
            .execute(params![id, content, reasoning, tokens_out, now])?;
        Ok(())
    }

    pub fn compactions(&self, conversation_id: &str) -> rusqlite::Result<Vec<CompactionRow>> {
        self.connection
            .prepare_cached(&format!(
                "SELECT {} FROM chat_compaction WHERE conversation_id = ?1 ORDER BY created_at ASC, id ASC",
                CompactionRow::COLUMNS
            ))?
            .query_map([conversation_id], CompactionRow::from_row)?
            .collect()
    }

    pub fn add_compaction(&self, row: &CompactionRow) -> rusqlite::Result<()> {
        self.connection
            .prepare_cached(
                "INSERT INTO chat_compaction (id, conversation_id, boundary_message_id, summary, messages, tokens_before, tokens_after, provider_id, model_id, trigger, created_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            )?
            .execute(params![
                row.id,
                row.conversation_id,
                row.boundary_message_id,
                row.summary,
                row.messages,
                row.tokens_before,
                row.tokens_after,
                row.provider_id,
                row.model_id,
                row.trigger.as_str(),
                row.created_at,
            ])?;
        Ok(())
    }

    pub fn remove_compaction(&self, conversation_id: &str, id: &str) -> rusqlite::Result<bool> {
        let removed = self
            .connection
            .prepare_cached("DELETE FROM chat_compaction WHERE conversation_id = ?1 AND id = ?2")?
            .execute([conversation_id, id])?;
        Ok(removed > 0)
    }

    pub fn truncate_from(&self, conversation_id: &str, message_id: &str) -> rusqlite::Result<()> {
        let Some(target) = self.get_message(message_id)? else {
            return Ok(());
        };
        if target.conversation_id != conversation_id {
            return Ok(());
        }
        self.connection
            .prepare_cached(
                "DELETE FROM message WHERE conversation_id = ?1 \
                 AND (created_at > ?2 OR (created_at = ?2 AND id >= ?3))",
            )?
            .execute(params![conversation_id, target.created_at, target.id])?;
        Ok(())
    }
}

fn upsert(columns: &str) -> String {
    let assignments = columns
        .split(',')
        .skip(1)
        .map(str::trim)
        .map(|column| format!("{column} = excluded.{column}"))
        .collect::<Vec<_>>()
        .join(", ");
    format!("ON CONFLICT (id) DO UPDATE SET {assignments}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::Repositories;
    use crate::data::repositories::ProviderDraft;
    use crate::testing::temporary_database;
    use zvs_contract::{ChatToolCallStatus, MessageRole, ProviderCapability, ProviderKind};

    fn conversation(id: &str, provider_id: &str, updated_at: Timestamp) -> ConversationRow {
        ConversationRow {
            id: id.to_owned(),
            title: "Новый диалог".to_owned(),
            provider_id: provider_id.to_owned(),
            model_id: "m".to_owned(),
            settings: ChatSettings {
                temperature: Some(0.5),
                ..ChatSettings::default()
            },
            system_prompt: String::new(),
            attached_store_ids: Vec::new(),
            use_relations: false,
            retrieval_mode: RetrievalMode::Hybrid,
            working_folder: None,
            turn_folder: None,
            profile: String::new(),
            pinned: false,
            goal: None,
            created_at: 1,
            updated_at,
        }
    }

    fn message(id: &str, conversation_id: &str, created_at: Timestamp) -> MessageRow {
        MessageRow {
            id: id.to_owned(),
            conversation_id: conversation_id.to_owned(),
            role: MessageRole::User,
            content: id.to_owned(),
            reasoning: String::new(),
            sources: Vec::new(),
            tool_calls: Vec::new(),
            images: Vec::new(),
            files: Vec::new(),
            selections: Vec::new(),
            commands: Vec::new(),
            plugins: Vec::new(),
            offered_tools: Vec::new(),
            rounds: Vec::new(),
            tokens_in: 1,
            tokens_out: 0,
            tokens_cached: 0,
            tokens_reasoning: 0,
            usage_estimated: true,
            duration_ms: 0,
            run_id: None,
            partial: false,
            pinned: false,
            event: None,
            created_at,
            recap: None,
        }
    }

    #[test]
    fn shared_dialogs_refresh_live_and_reserve_the_same_writer_in_both_apps() {
        let root = crate::testing::temporary_directory("shared-dialogs");
        let desktop_root = root.path().join("desktop");
        let cli_root = root.path().join("cli");
        let locks = root.path().join("locks");
        let logger = crate::platform::logger::silent_logger();
        let left = temporary_database();
        let right = temporary_database();
        let mut desktop = crate::data::Database::open(left.file(), logger.clone()).unwrap();
        let mut cli = crate::data::Database::open(right.file(), logger).unwrap();
        desktop
            .enable_shared_dialog_history(desktop_root.clone(), cli_root.clone(), locks.clone())
            .unwrap();
        cli.enable_shared_dialog_history(cli_root.clone(), desktop_root.clone(), locks)
            .unwrap();

        desktop
            .transaction(|connection| {
                let chat = ChatRepository::new(connection);
                chat.create(&conversation("shared", "desktop-provider", 1))?;
                chat.add_message(&message("first", "shared", 1))?;
                Ok(())
            })
            .unwrap();
        assert!(desktop_root.join("shared/history.jsonl").is_file());
        let lease = desktop.reserve_dialog("shared", "busy").unwrap();
        assert!(cli.reserve_dialog("shared", "busy").is_err());
        drop(lease);

        let lease = cli.reserve_dialog("shared", "busy").unwrap();
        cli.transaction(|connection| {
            let chat = ChatRepository::new(connection);
            assert_eq!(chat.get_message("first")?.unwrap().content, "first");
            chat.add_message(&message("second", "shared", 2))?;
            Ok(())
        })
        .unwrap();
        drop(lease);
        assert!(!cli_root.join("shared").exists());
        desktop
            .with_connection(|connection| {
                assert!(
                    ChatRepository::new(connection)
                        .get_message("second")?
                        .is_some()
                );
                Ok(())
            })
            .unwrap();

        cli.transaction(|connection| Ok(ChatRepository::new(connection).remove("shared")?))
            .unwrap();
        desktop
            .with_connection(|connection| {
                assert!(ChatRepository::new(connection).get("shared")?.is_none());
                Ok(())
            })
            .unwrap();
    }

    #[test]
    fn desktop_dialog_transactions_rebuild_from_history_after_the_index_is_lost() {
        use crate::dialog_history::{DialogChange, DialogHistory};
        use crate::testing::temporary_directory;

        let storage = temporary_directory("desktop-dialogs");
        let legacy = storage.path().join("legacy/work");
        std::fs::create_dir_all(&legacy).expect("creates legacy folder");
        std::fs::write(legacy.join("attachment.txt"), "keep").expect("keeps legacy files");
        let mut database = temporary_database();
        database.enable_dialog_history(storage.path().to_path_buf());
        let metadata = conversation("a", "provider", 1);
        let initial = MessageRow {
            role: MessageRole::Assistant,
            run_id: Some("run".to_owned()),
            pinned: true,
            ..message("m1", "a", 1)
        };
        let recent = MessageRow {
            id: "m2".to_owned(),
            pinned: false,
            created_at: 2,
            files: vec![zvs_contract::attachments::FileAttachmentDto {
                id: uuid::Uuid::new_v4(),
                name: "report.pdf".to_owned(),
            }],
            ..initial.clone()
        };
        let compaction = CompactionRow {
            id: "summary".to_owned(),
            conversation_id: "a".to_owned(),
            boundary_message_id: "m1".to_owned(),
            summary: "Summary".to_owned(),
            messages: 1,
            tokens_before: 3,
            tokens_after: 1,
            provider_id: "provider".to_owned(),
            model_id: "m".to_owned(),
            trigger: zvs_contract::CompactionTrigger::Manual,
            created_at: 3,
        };
        database
            .transaction(|transaction| {
                let chat = ChatRepository::new(transaction);
                chat.create(&metadata)?;
                chat.add_message(&initial)?;
                chat.add_message(&recent)?;
                chat.add_compaction(&compaction)?;
                Ok(())
            })
            .expect("commits a dialog");
        let lease = database
            .reserve_dialog("a", "busy")
            .expect("reserves dialog")
            .expect("locks history");
        assert!(database.reserve_dialog("a", "busy").is_err());
        let history = DialogHistory::new(storage.path().to_path_buf());
        assert!(history.writer("a").is_err());
        database
            .with_connection(|connection| {
                ChatRepository::new(connection).append_message("m1", " λ", "reasoning", 7, 11)?;
                Ok(())
            })
            .expect("commits stream update under the turn lease");
        drop(lease);
        let mut journal = Vec::new();
        let committed = history
            .replay("a", |changes| {
                journal.extend(changes);
                Ok(())
            })
            .expect("reads durable history");
        assert!(matches!(
            journal.last(),
            Some(DialogChange::StreamDelta {
                tokens_out: 7,
                duration_ms: 10,
                ..
            })
        ));

        let aborted = database.transaction(|transaction| {
            ChatRepository::new(transaction).remove("a")?;
            Err::<(), _>(rusqlite::Error::InvalidQuery.into())
        });
        assert!(aborted.is_err());
        assert_eq!(
            history
                .replay("a", |_| Ok(()))
                .expect("reads after rollback"),
            committed
        );
        history
            .writer("a")
            .expect("locks history after the turn")
            .append(
                committed,
                &[DialogChange::StreamDelta {
                    id: "m1".to_owned(),
                    content: " диалог".to_owned(),
                    reasoning: String::new(),
                    tokens_out: 8,
                    duration_ms: 11,
                }],
            )
            .expect("durable append without its index publication");
        assert!(
            database
                .with_connection(|connection| Ok(ChatRepository::new(connection).remove("a")?))
                .is_err()
        );

        let mut recovered = temporary_database();
        recovered.with_connection(|connection| {
            ChatRepository::new(connection).create(&metadata)?;
            connection.execute("INSERT INTO memory (id, scope, conversation_id, content, source, created_at, updated_at) VALUES ('owned','conversation','a','fact','user',1,1)", [])?;
            connection.execute_batch("DROP TABLE message;")?;
            Ok(())
        }).expect("loses the projection while keeping dialog memory");
        recovered.enable_dialog_history(storage.path().to_path_buf());
        recovered
            .with_connection(|connection| {
                let chat = ChatRepository::new(connection);
                assert_eq!(chat.get("a")?, Some(metadata));
                assert_eq!(
                    Repositories::new(connection)
                        .memory
                        .list_conversation("a")?
                        .len(),
                    1
                );
                let saved = chat.get_message("m1")?.expect("rebuilt message");
                assert_eq!(saved.content, "m1 λ диалог");
                assert_eq!(saved.reasoning, "reasoning");
                assert_eq!(saved.tokens_out, 8);
                assert_eq!(saved.run_id.as_deref(), Some("run"));
                assert_eq!(chat.search("ДИАЛ")?, ["a"]);
                assert_eq!(chat.message_page("a", None, 1)?, [recent]);
                assert_eq!(
                    chat.message_page("a", Some("m2"), 1)?.as_slice(),
                    std::slice::from_ref(&saved)
                );
                assert_eq!(chat.pinned_messages("a")?, [saved]);
                assert_eq!(chat.compactions("a")?, [compaction]);
                assert_eq!(chat.activity_days(12)?[0].tokens, 9);
                Ok(())
            })
            .expect("restores from JSONL");
        assert!(legacy.join("attachment.txt").is_file());
    }

    #[test]
    fn conversations_list_newest_first_and_patch_column_by_column() {
        let database = temporary_database();
        database
            .with_connection(|connection| {
                let repositories = Repositories::new(connection);
                let provider = repositories
                    .providers
                    .create(&ProviderDraft::new(
                        ProviderKind::Ollama,
                        "Fake",
                        "http://localhost:11434",
                        vec![ProviderCapability::Text],
                        1,
                    ))?
                    .id;
                let chat = repositories.chat;
                chat.create(&conversation("a", &provider, 5))?;
                let created = chat.create(&conversation("b", &provider, 9))?;
                assert_eq!(created.settings.temperature, Some(0.5));
                assert_eq!(
                    chat.list()?
                        .iter()
                        .map(|row| row.id.as_str())
                        .collect::<Vec<_>>(),
                    ["b", "a"]
                );
                let patched = chat
                    .update(
                        "a",
                        &ConversationPatch {
                            title: Some("Plans".to_owned()),
                            use_relations: Some(true),
                            pinned: Some(true),
                            ..ConversationPatch::touched(20)
                        },
                    )?
                    .expect("the row");
                assert_eq!(patched.title, "Plans");
                assert!(patched.use_relations);
                assert!(patched.pinned);
                assert_eq!(patched.updated_at, 20);
                assert_eq!(
                    chat.update("missing", &ConversationPatch::touched(1))?,
                    None
                );
                Ok(())
            })
            .expect("the repository works");
    }

    #[test]
    fn messages_order_by_time_truncate_from_a_message_and_cascade_with_the_conversation() {
        let database = temporary_database();
        database
            .with_connection(|connection| {
                let repositories = Repositories::new(connection);
                let provider = repositories
                    .providers
                    .create(&ProviderDraft::new(
                        ProviderKind::Ollama,
                        "Fake",
                        "http://localhost:11434",
                        vec![ProviderCapability::Text],
                        1,
                    ))?
                    .id;
                let chat = repositories.chat;
                chat.create(&conversation("c", &provider, 1))?;
                chat.create(&conversation("other", &provider, 1))?;
                for (id, at) in [("m3", 3), ("m1", 1), ("m2b", 2), ("m2a", 2)] {
                    chat.add_message(&message(id, "c", at))?;
                }
                chat.add_message(&message("x", "other", 2))?;
                assert_eq!(
                    chat.messages("c")?
                        .iter()
                        .map(|row| row.id.as_str())
                        .collect::<Vec<_>>(),
                    ["m1", "m2a", "m2b", "m3"]
                );
                chat.update_message(
                    "m1",
                    &MessagePatch {
                        content: Some("edited".to_owned()),
                        partial: Some(true),
                        pinned: Some(true),
                        ..MessagePatch::default()
                    },
                )?;
                let edited = chat.get_message("m1")?.expect("the message");
                assert_eq!(edited.content, "edited");
                assert!(edited.partial);
                assert!(edited.pinned);
                chat.truncate_from("other", "m2b")?;
                assert_eq!(chat.messages("c")?.len(), 4);
                chat.truncate_from("c", "m2b")?;
                assert_eq!(
                    chat.messages("c")?
                        .iter()
                        .map(|row| row.id.as_str())
                        .collect::<Vec<_>>(),
                    ["m1", "m2a"]
                );
                chat.remove("c")?;
                assert!(chat.messages("c")?.is_empty());
                assert_eq!(chat.messages("other")?.len(), 1);
                Ok(())
            })
            .expect("the repository works");
    }

    #[test]
    fn tool_calls_are_written_one_at_a_time_and_read_back_in_order() {
        let database = temporary_database();
        database
            .with_connection(|connection| {
                let repositories = Repositories::new(connection);
                let provider = repositories
                    .providers
                    .create(&ProviderDraft::new(
                        ProviderKind::Ollama,
                        "Fake",
                        "http://localhost:11434",
                        vec![ProviderCapability::Text],
                        1,
                    ))?
                    .id;
                let chat = repositories.chat;
                chat.create(&conversation("c", &provider, 1))?;
                let call = |id: &str, status: ChatToolCallStatus| ChatToolCallDto {
                    id: id.to_owned(),
                    key: "fs.read".to_owned(),
                    name: "fs__read".to_owned(),
                    round: 0,
                    arguments: serde_json::json!({}),
                    purpose: None,
                    status,
                    result: None,
                    truncated: false,
                    error: None,
                    approval_id: None,
                    step_id: None,
                    duration_ms: 0,
                    meta: None,
                    authorisation: None,
                };
                let added = chat.add_message(&MessageRow {
                    tool_calls: vec![call("a", ChatToolCallStatus::Running)],
                    ..message("m", "c", 1)
                })?;
                assert_eq!(added.tool_calls, [call("a", ChatToolCallStatus::Running)]);
                let second = call("b", ChatToolCallStatus::Running);
                chat.put_tool_calls("m", &[(1, &second)])?;
                let settled = call("a", ChatToolCallStatus::Succeeded);
                chat.put_tool_calls("m", &[(0, &settled)])?;
                assert_eq!(
                    chat.get_message("m")?.expect("the message").tool_calls,
                    [settled, second]
                );
                chat.remove("c")?;
                let left: i64 =
                    connection.query_row("SELECT COUNT(*) FROM message_tool_call", [], |row| {
                        row.get(0)
                    })?;
                assert_eq!(left, 0);
                Ok(())
            })
            .expect("the repository works");
    }
}
