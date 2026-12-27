use std::time::Duration;

use zvs_contract::{
    BindFolderInput, ChatSendInput, CreateConversationInput, FolderGrantScope, ProviderCapability,
    ProviderId, ProviderKind, WorkingFolderAccess,
};

use super::*;
use crate::data::repositories::{ModelDraft, ProviderDraft, VectorStoreDraft};
use crate::platform::clock::FakeClock;
use crate::platform::events::EventBus;
use crate::services::SystemService;
use crate::services::chat::FOLDER_UNREACHABLE;
use crate::testing::{TemporaryDirectory, TestServices, temporary_directory, test_services};

struct Fixture {
    host: TestServices,
    input: CreateConversationInput,
    folder: TemporaryDirectory,
}

fn fixture() -> Fixture {
    let host = test_services(SystemService::new(
        Arc::new(FakeClock::default()),
        EventBus::default(),
        Duration::ZERO,
    ));
    let (provider, model) = host
        .database
        .with_connection(|connection| {
            let repositories = Repositories::new(connection);
            let provider = repositories.providers.create(&ProviderDraft::new(
                ProviderKind::Ollama,
                "Fake",
                "http://localhost:11434",
                vec![ProviderCapability::Text],
                1,
            ))?;
            let models = repositories.models.replace_for_provider(
                &provider.id,
                &[ModelDraft::new("fake-model", "Fake", 1)],
                1,
            )?;
            Ok((provider.id, models[0].id.clone()))
        })
        .expect("a provider");
    Fixture {
        input: CreateConversationInput::new(ProviderId::parse(&provider).expect("an id"), model),
        folder: temporary_directory("project-folder-"),
        host,
    }
}

impl Fixture {
    fn project(&self, folder: Option<&Path>) -> ProjectDto {
        self.host
            .projects
            .create(&CreateProjectInput {
                folder: folder.map(|path| path.to_string_lossy().into_owned()),
                ..CreateProjectInput::new("Site")
            })
            .expect("a project")
    }

    fn dialog(&self, project: Option<&ProjectDto>) -> ConversationDto {
        self.host
            .chat
            .create(&CreateConversationInput {
                project_id: project.map(|project| project.id),
                ..self.input.clone()
            })
            .expect("a dialog")
    }

    fn move_to(&self, dialog: &ConversationDto, project: Option<&ProjectDto>) -> ConversationDto {
        self.host
            .projects
            .move_conversation(&MoveConversationInput {
                conversation_id: dialog.id,
                project_id: project.map(|project| project.id),
            })
            .expect("moves")
    }

    fn grants(&self, dialog: &ConversationDto) -> usize {
        self.host
            .database
            .with_connection(|connection| {
                Ok(connection.query_row(
                    "SELECT count(*) FROM access_grant WHERE owner = ?1",
                    [dialog.id.to_string()],
                    |row| row.get::<_, i64>(0),
                )?)
            })
            .map(|count| usize::try_from(count).unwrap_or_default())
            .expect("a count")
    }
}

#[tokio::test]
async fn a_dialog_created_in_a_project_receives_its_folder_and_stores() {
    let fixture = fixture();
    let store = "0199aa11-5555-7111-8111-111111111111";
    let provider = fixture.input.provider_id.to_string();
    fixture
        .host
        .database
        .with_connection(|connection| {
            Repositories::new(connection)
                .vector_stores
                .create(&VectorStoreDraft::new(
                    store, store, &provider, "embed", 1, 1,
                ))?;
            Ok(())
        })
        .expect("a store");
    let project = fixture
        .host
        .projects
        .create(&CreateProjectInput {
            folder: Some(fixture.folder.path().to_string_lossy().into_owned()),
            attached_store_ids: VectorStoreId::parse(store).map(|id| vec![id]),
            ..CreateProjectInput::new("  Site ")
        })
        .expect("a project");
    assert_eq!(project.name, "Site");
    let dialog = fixture.dialog(Some(&project));
    assert_eq!(dialog.project_id, Some(project.id));
    assert_eq!(dialog.attached_store_ids, project.attached_store_ids);
    assert!(dialog.working_folder.is_some());
    assert_eq!(dialog.working_folder, project.folder);
    assert_eq!(
        dialog.working_folder_access,
        Some(WorkingFolderAccess::Granted)
    );
}

#[tokio::test]
async fn a_project_without_a_folder_leaves_the_dialog_unbound() {
    let fixture = fixture();
    let project = fixture.project(None);
    let dialog = fixture.dialog(Some(&project));
    assert!(dialog.working_folder.is_none());
    assert_eq!(fixture.grants(&dialog), 0);
}

#[tokio::test]
async fn leaving_a_project_takes_back_only_what_the_project_gave() {
    let fixture = fixture();
    let project = fixture.project(Some(fixture.folder.path()));
    let dialog = fixture.dialog(None);
    let joined = fixture.move_to(&dialog, Some(&project));
    assert!(joined.working_folder.is_some());
    assert_eq!(fixture.grants(&dialog), 1);
    let own = temporary_directory("own-folder-");
    let path = fixture
        .host
        .chat
        .folders()
        .working_folder(own.path())
        .expect("a folder");
    fixture
        .host
        .chat
        .folders()
        .grant_as(
            &path,
            FolderGrantScope::Conversation,
            Some(&dialog.id.to_string()),
            crate::data::schema::GRANTED_BY_USER,
        )
        .expect("grants");
    let left = fixture.move_to(&dialog, None);
    assert_eq!(left.project_id, None);
    assert!(left.working_folder.is_none());
    assert_eq!(fixture.grants(&dialog), 1);
}

#[tokio::test]
async fn removing_a_project_keeps_its_dialogs_and_the_disk_folder() {
    let fixture = fixture();
    let kept = fixture.folder.path().join("kept.txt");
    std::fs::write(&kept, "kept").expect("writes");
    let project = fixture.project(Some(fixture.folder.path()));
    let dialog = fixture.dialog(Some(&project));
    fixture
        .host
        .picker
        .answer(&[kept.to_str().expect("a path")]);
    let files = fixture
        .host
        .projects
        .add_files(&project.id)
        .await
        .expect("adds");
    assert_eq!(files.len(), 1);
    fixture.host.projects.remove(&project.id).expect("removes");
    assert!(kept.is_file());
    assert!(fixture.host.projects.list().expect("lists").is_empty());
    assert_eq!(
        fixture
            .host
            .projects
            .files(&project.id)
            .expect_err("removed")
            .message,
        PROJECT_NOT_FOUND
    );
    let dialogs = fixture.host.chat.list().expect("lists");
    assert_eq!(dialogs.len(), 1);
    assert_eq!(dialogs[0].id, dialog.id);
    assert_eq!(dialogs[0].project_id, None);
    assert_eq!(fixture.grants(&dialog), 0);
}

#[tokio::test]
async fn an_update_changes_only_the_given_fields() {
    let fixture = fixture();
    let project = fixture.project(Some(fixture.folder.path()));
    let updated = fixture
        .host
        .projects
        .update(&UpdateProjectInput {
            instructions: Some("Use British spelling.".to_owned()),
            ..UpdateProjectInput::new(project.id)
        })
        .expect("updates");
    assert_eq!(updated.folder, project.folder);
    assert_eq!(updated.instructions, "Use British spelling.");
    let unbound = fixture
        .host
        .projects
        .update(&UpdateProjectInput {
            folder: Some(None),
            ..UpdateProjectInput::new(project.id)
        })
        .expect("updates");
    assert_eq!(unbound.folder, None);
    assert_eq!(unbound.instructions, "Use British spelling.");
}

#[tokio::test]
async fn a_removed_folder_blocks_dialogs_until_the_project_folder_is_chosen_again() {
    let fixture = fixture();
    let old = fixture.folder.path().join("old");
    std::fs::create_dir(&old).expect("a folder");
    let project = fixture.project(Some(&old));
    let follower = fixture.dialog(Some(&project));
    let own = temporary_directory("own-folder-");
    let independent = fixture.dialog(Some(&project));
    fixture
        .host
        .chat
        .bind_folder(&BindFolderInput {
            id: independent.id,
            path: own.path().to_string_lossy().into_owned(),
            grant: Some(FolderGrantScope::Conversation),
        })
        .expect("binds");
    std::fs::remove_dir(&old).expect("removes the folder");
    let listed = fixture.host.projects.list().expect("lists");
    assert_eq!(
        listed[0].folder_access,
        Some(WorkingFolderAccess::Unreachable)
    );
    let refused = fixture
        .host
        .chat
        .send(&ChatSendInput::new(follower.id, "Hello"))
        .expect_err("a missing folder");
    assert_eq!(refused.message, FOLDER_UNREACHABLE);
    let next = fixture.folder.path().join("next");
    std::fs::create_dir(&next).expect("a folder");
    let updated = fixture
        .host
        .projects
        .update(&UpdateProjectInput {
            folder: Some(Some(next.to_string_lossy().into_owned())),
            ..UpdateProjectInput::new(project.id)
        })
        .expect("reconnects");
    assert_eq!(updated.folder_access, Some(WorkingFolderAccess::Granted));
    for dialog in fixture.host.chat.list().expect("lists") {
        assert_eq!(
            dialog.working_folder_access,
            Some(WorkingFolderAccess::Granted)
        );
        assert_eq!(
            dialog.working_folder == updated.folder,
            dialog.id == follower.id
        );
    }
}

#[tokio::test]
async fn an_imported_folder_gives_no_access_until_it_is_chosen() {
    let fixture = fixture();
    let project = fixture.project(Some(fixture.folder.path()));
    fixture
        .host
        .database
        .with_connection(|connection| {
            connection.execute("UPDATE project SET folder_trusted = 0", [])?;
            Ok(())
        })
        .expect("an imported project");
    let dialog = fixture.dialog(Some(&project));
    assert_eq!(
        dialog.working_folder_access,
        Some(WorkingFolderAccess::Missing)
    );
    assert_eq!(fixture.grants(&dialog), 0);
    let listed = fixture.host.projects.list().expect("lists");
    assert_eq!(listed[0].folder_access, Some(WorkingFolderAccess::Missing));
    fixture
        .host
        .projects
        .update(&UpdateProjectInput {
            folder: Some(project.folder.clone()),
            ..UpdateProjectInput::new(project.id)
        })
        .expect("chooses the folder");
    assert_eq!(fixture.grants(&dialog), 1);
}

#[test]
fn a_network_path_is_never_probed_as_reachable() {
    assert!(!reachable(r"\\server\share"));
    assert!(!reachable("relative"));
}
