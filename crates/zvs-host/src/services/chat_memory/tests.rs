use std::sync::Arc;

use serde_json::json;
use zvs_contract::{ChatSettings, ProviderCapability, ProviderKind, RetrievalMode};

use super::*;
use crate::data::Repositories;
use crate::data::repositories::ProviderDraft;
use crate::data::schema::ConversationRow;
use crate::platform::clock::FakeClock;
use crate::testing::{TemporaryDatabase, temporary_database};

const CHAT: &str = "0199aa11-2222-7111-8111-111111111111";
const PROJECT: &str = "0199aa11-9999-7111-8111-111111111111";

fn service() -> (TemporaryDatabase, MemoryService) {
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
            repositories.chat.create(&ConversationRow {
                id: CHAT.to_owned(),
                title: "Планы".to_owned(),
                provider_id: provider,
                model_id: "m".to_owned(),
                settings: ChatSettings::default(),
                system_prompt: String::new(),
                attached_store_ids: Vec::new(),
                use_relations: false,
                retrieval_mode: RetrievalMode::Hybrid,
                working_folder: None,
                turn_folder: None,
                profile: String::new(),
                pinned: false,
                archived: false,
                goal: None,
                project_id: None,
                created_at: 1,
                updated_at: 1,
            })?;
            Ok(())
        })
        .expect("a dialog");
    let service = MemoryService::new(database.shared(), Arc::new(FakeClock::new(1_000)));
    (database, service)
}

fn row(id: &str, scope: MemoryScope, content: &str) -> MemoryRow {
    MemoryRow {
        id: id.to_owned(),
        scope,
        conversation_id: (scope == MemoryScope::Conversation).then(|| CHAT.to_owned()),
        project_id: (scope == MemoryScope::Project).then(|| PROJECT.to_owned()),
        content: content.to_owned(),
        source: MemorySource::User,
        created_at: 1,
        updated_at: 1,
    }
}

#[test]
fn the_section_lists_both_scopes_with_refs_and_the_rules() {
    let snapshot = MemorySnapshot {
        account: vec![
            row("x1", MemoryScope::Account, "Пишет на Rust"),
            row("x2", MemoryScope::Account, "Отвечать кратко"),
        ],
        conversation: vec![row("y1", MemoryScope::Conversation, "Ветка main")],
        ..MemorySnapshot::default()
    };
    let (section, refs) = memory_section(&snapshot, &[]);
    assert!(section.starts_with(MEMORY_HEADING));
    assert!(section.contains(MEMORY_INTRO));
    assert!(section.contains(&format!(
        "{ACCOUNT_LABEL}\n<memory>\n[a1] Пишет на Rust\n[a2] Отвечать кратко\n</memory>"
    )));
    assert!(section.contains(&format!(
        "{CONVERSATION_LABEL}\n<memory>\n[d1] Ветка main\n</memory>"
    )));
    assert_eq!(refs.id("a2"), Some("x2"));
    assert_eq!(refs.id("[D1]"), Some("y1"));
}

#[test]
fn empty_memory_keeps_the_three_levels_without_data() {
    let (section, refs) = memory_section(&MemorySnapshot::default(), &[]);
    assert_eq!(
        section,
        [
            MEMORY_HEADING,
            MEMORY_RULES,
            CONVERSATION_RULES,
            ACCOUNT_RULES,
            DIALOG_NOTES_RULES,
        ]
        .join("\n")
    );
    assert!(refs.entries.is_empty());
}

#[test]
fn facts_beyond_the_size_cap_are_counted_not_shown() {
    let long = "я".repeat(MEMORY_CONTENT_MAX);
    let account: Vec<MemoryRow> = (0..20)
        .map(|index| row(&format!("x{index}"), MemoryScope::Account, &long))
        .collect();
    let snapshot = MemorySnapshot {
        account,
        conversation: vec![row("y1", MemoryScope::Conversation, "Ветка main")],
        ..MemorySnapshot::default()
    };
    let (section, refs) = memory_section(&snapshot, &[]);
    let shown = (MEMORY_PROMPT_CHARS - "Ветка main".chars().count()) / MEMORY_CONTENT_MAX;
    assert_eq!(refs.entries.len(), shown + 1);
    assert!(section.contains("[d1] Ветка main"));
    assert!(section.contains(&format!("{} older facts are not shown", 20 - shown)));
}

#[test]
fn the_model_saves_updates_and_forgets_through_refs() {
    let (_database, service) = service();
    let mut refs = MemoryRefs::default();
    let saved = apply_memory_call(
        &service,
        &json!({ "action": "save", "scope": "account", "content": "Пишет на Go" }),
        CHAT,
        &mut refs,
    );
    assert_eq!(saved.as_deref(), Ok("Saved as [a1]."));
    let local = apply_memory_call(
        &service,
        &json!({ "action": "save", "scope": "conversation", "content": "Ветка main" }),
        CHAT,
        &mut refs,
    );
    assert_eq!(local.as_deref(), Ok("Saved as [d1]."));
    let again = apply_memory_call(
        &service,
        &json!({ "action": "save", "content": "пишет на go" }),
        CHAT,
        &mut refs,
    );
    assert_eq!(again.as_deref(), Ok("Already in memory as [a1]."));
    assert_eq!(
        apply_memory_call(
            &service,
            &json!({ "action": "update", "ref": "a1", "content": "Пишет на Rust" }),
            CHAT,
            &mut refs,
        )
        .as_deref(),
        Ok("Updated [a1].")
    );
    assert_eq!(
        apply_memory_call(
            &service,
            &json!({ "action": "forget", "ref": "d1" }),
            CHAT,
            &mut refs,
        )
        .as_deref(),
        Ok("Forgot [d1].")
    );
    let snapshot = service.snapshot(CHAT).expect("a snapshot");
    assert_eq!(snapshot.account[0].content, "Пишет на Rust");
    assert_eq!(snapshot.account[0].source, MemorySource::Model);
    assert!(snapshot.conversation.is_empty());
}

#[test]
fn malformed_calls_and_unknown_refs_go_back_to_the_model() {
    let (_database, service) = service();
    let mut refs = MemoryRefs::default();
    let problem = apply_memory_call(&service, &json!({ "action": "shout" }), CHAT, &mut refs)
        .expect_err("malformed");
    assert!(problem.starts_with("Invalid memory call"));
    let problem = apply_memory_call(
        &service,
        &json!({ "action": "forget", "ref": "a7" }),
        CHAT,
        &mut refs,
    )
    .expect_err("unknown");
    assert!(problem.contains("Unknown memory ref a7"));
    let problem = apply_memory_call(
        &service,
        &json!({ "action": "save", "content": "   " }),
        CHAT,
        &mut refs,
    )
    .expect_err("blank");
    assert!(!problem.is_empty());
}

fn join_project(database: &TemporaryDatabase) {
    database
        .with_connection(|connection| {
            let repositories = Repositories::new(connection);
            repositories
                .projects
                .save(&crate::data::schema::ProjectRow {
                    id: PROJECT.to_owned(),
                    name: "Site".to_owned(),
                    description: String::new(),
                    instructions: String::new(),
                    folder: None,
                    folder_trusted: true,
                    attached_store_ids: Vec::new(),
                    created_at: 1,
                    updated_at: 1,
                })?;
            repositories.chat.update(
                CHAT,
                &crate::data::repositories::chat::ConversationPatch {
                    project_id: Some(Some(PROJECT.to_owned())),
                    ..Default::default()
                },
            )?;
            Ok(())
        })
        .expect("a project");
}

#[test]
fn the_project_scope_is_offered_only_inside_a_project() {
    let scopes = |in_project| {
        memory_parameters(in_project)["properties"]["scope"]["enum"]
            .as_array()
            .expect("scopes")
            .iter()
            .any(|scope| scope == "project")
    };
    assert!(scopes(true));
    assert!(!scopes(false));
    let (section, _) = memory_section(
        &MemorySnapshot {
            project_id: Some(PROJECT.to_owned()),
            project: vec![row("z1", MemoryScope::Project, "Uses pnpm")],
            ..MemorySnapshot::default()
        },
        &[],
    );
    assert!(section.contains(PROJECT_RULES));
    assert!(section.contains(&format!(
        "{PROJECT_LABEL}\n<memory>\n[p1] Uses pnpm\n</memory>"
    )));
}

#[test]
fn a_crowded_scope_never_pushes_the_others_out() {
    let long = "я".repeat(MEMORY_CONTENT_MAX);
    let many = |prefix: &str, scope| {
        (0..20)
            .map(|index| row(&format!("{prefix}{index}"), scope, &long))
            .collect::<Vec<_>>()
    };
    let (_, refs) = memory_section(
        &MemorySnapshot {
            project_id: Some(PROJECT.to_owned()),
            conversation: many("d", MemoryScope::Conversation),
            project: many("p", MemoryScope::Project),
            account: many("a", MemoryScope::Account),
        },
        &[],
    );
    let share = MEMORY_SCOPE_CHARS / MEMORY_CONTENT_MAX;
    assert_eq!(
        refs.id(&format!("p{share}")),
        Some(&*format!("p{}", share - 1))
    );
    assert_eq!(
        refs.id(&format!("a{share}")),
        Some(&*format!("a{}", share - 1))
    );
    assert_eq!(refs.entries.len(), MEMORY_PROMPT_CHARS / MEMORY_CONTENT_MAX);
}

#[test]
fn project_facts_are_the_default_move_between_scopes_and_are_listed() {
    let (database, service) = service();
    let mut refs = MemoryRefs::default();
    let mut run =
        |arguments: serde_json::Value| apply_memory_call(&service, &arguments, CHAT, &mut refs);
    assert_eq!(
        run(json!({ "action": "save", "scope": "project", "content": "Uses pnpm" })),
        Err(NOT_IN_PROJECT.to_owned())
    );
    join_project(&database);
    assert_eq!(
        run(json!({ "action": "save", "content": "Uses pnpm" })).as_deref(),
        Ok("Saved as [p1].")
    );
    assert_eq!(
        run(json!({ "action": "move", "ref": "p1", "scope": "account" })).as_deref(),
        Ok("Moved [p1]; it is now [a1].")
    );
    let listed = run(json!({ "action": "list" })).expect("a list");
    assert!(listed.contains("[a1] Uses pnpm"));
    assert_eq!(
        run(json!({ "action": "list", "scope": "project" })).as_deref(),
        Ok("No saved facts.")
    );
}

#[test]
fn detailed_rules_are_sent_only_with_the_tools_they_describe() {
    let snapshot = MemorySnapshot::default();
    let memory = memory_tool(&[], false);
    let read = OfferedTool {
        key: FS_READ.to_owned(),
        ..memory.clone()
    };
    let (with_memory, _) = memory_section(&snapshot, std::slice::from_ref(&memory));
    assert!(with_memory.contains(MEMORY_UPKEEP_RULES));
    assert!(!with_memory.contains(NOTES_RULES));
    let (with_files, _) = memory_section(&snapshot, &[read]);
    assert!(!with_files.contains(MEMORY_UPKEEP_RULES));
    assert!(with_files.contains(NOTES_RULES));
}
