use super::notes::DRAFT;
use super::*;
use crate::data::Repositories;
use crate::files::nodes::NOT_READ;
use crate::files::roots::{NO_PROJECT, PROJECT_READ_ONLY};

const PROJECT: &str = "0199aa11-9999-7111-8111-111111111111";

fn join(host: &Host, conversations: &[ConversationId]) -> PathBuf {
    host.services
        .database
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
            for conversation in conversations {
                repositories.chat.update(
                    &conversation.to_string(),
                    &crate::data::repositories::chat::ConversationPatch {
                        project_id: Some(Some(PROJECT.to_owned())),
                        ..Default::default()
                    },
                )?;
            }
            Ok(())
        })
        .unwrap();
    let work = host
        .services
        .workspace
        .path()
        .join("projects")
        .join(PROJECT)
        .join(crate::conversations::WORK_DIR);
    std::fs::create_dir_all(work.join("files")).unwrap();
    std::fs::write(work.join("files/brief.md"), "The brief").unwrap();
    work
}

fn read(conversation: ConversationId, path: &str) -> Value {
    json!({
        "id": "read",
        "type": FS_READ,
        "dependencies": [],
        "input": { "conversationId": conversation.to_string(), "paths": [{ "path": path }] }
    })
}

#[tokio::test]
async fn project_files_are_readable_by_its_dialogs_only() {
    let host = Host::new();
    let member = host.conversation();
    let stranger = host.conversation();
    let work = join(&host, &[member]);
    let handle = host.start(json!([read(member, "project:files/brief.md")]));
    assert_eq!(host.finish(&handle.id).await, RunStatus::Succeeded);
    assert!(
        host.output(&handle.id, "read")["text"]
            .as_str()
            .unwrap()
            .contains("The brief")
    );
    let handle = host.start(json!([read(stranger, "project:files/brief.md")]));
    assert_eq!(host.finish(&handle.id).await, RunStatus::Failed);
    assert_eq!(host.failure(&handle.id).as_deref(), Some(NO_PROJECT));
    let handle = host.start(json!([apply_node(
        member,
        &[],
        json!([{ "op": "write", "path": "project:files/brief.md", "content": "changed" }])
    )]));
    assert_eq!(host.finish(&handle.id).await, RunStatus::Failed);
    assert_eq!(host.failure(&handle.id).as_deref(), Some(PROJECT_READ_ONLY));
    assert_eq!(text(&work.join("files/brief.md")), "The brief");
}

#[tokio::test]
async fn a_project_note_is_shared_and_must_be_read_before_it_changes() {
    let host = Host::new();
    let first = host.conversation();
    let second = host.conversation();
    join(&host, &[first, second]);
    let handle = host.start(json!([apply_node(
        first,
        &[],
        json!([{ "op": "write", "path": "project:notes/shutdown.md", "content": DRAFT }])
    )]));
    assert_eq!(host.finish(&handle.id).await, RunStatus::Succeeded);
    assert_eq!(
        host.output(&handle.id, "apply")["notes"][0]["path"],
        "project:notes/shutdown.md"
    );
    let edit = json!([{
        "op": "edit",
        "path": "project:notes/shutdown.md",
        "edits": [{ "old": "Terminate the whole tree.", "new": "Terminate every child." }]
    }]);
    let handle = host.start(json!([apply_node(second, &[], edit.clone())]));
    assert_eq!(host.finish(&handle.id).await, RunStatus::Failed);
    assert_eq!(host.failure(&handle.id).as_deref(), Some(NOT_READ));
    let handle = host.start(json!([
        read(second, "project:notes/shutdown.md"),
        apply_node(second, &["read"], edit)
    ]));
    assert_eq!(host.finish(&handle.id).await, RunStatus::Succeeded);
}
