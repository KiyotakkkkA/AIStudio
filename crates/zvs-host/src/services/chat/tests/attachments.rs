use super::*;
use crate::artifacts::ArtifactStore;
use crate::documents::{DocumentService, DocumentServiceOptions};
use crate::drivers::core::InProcessCore;
use crate::images::ImageLoader;
use crate::platform::picker::ClipboardAttachments;
use zvs_contract::attachments::{AttachmentImageIssue, ChatAttachmentInput};
use zvs_contract::{DocumentKind, DocumentRef, IMAGES_MAX};

#[tokio::test]
async fn document_attachments_survive_in_history_and_open_in_the_viewer() {
    let root = crate::testing::temporary_directory("chat-attachments");
    let artifacts = ArtifactStore::new(root.path().join("conversations"));
    let harness = Harness::with(HarnessOptions {
        images: Some(ImageLoader::new(artifacts.clone())),
        context_window: 100_000,
        ..HarnessOptions::default()
    });
    let mut options = DocumentServiceOptions::new(
        harness.database.clone(),
        InProcessCore::shared(),
        root.path().join("cache"),
    );
    options.artifacts = Some(artifacts);
    let documents = DocumentService::new(options);
    let conversation = harness.conversation();
    let mut paths = Vec::new();
    for index in 0..=IMAGES_MAX {
        let path = root.path().join(format!("data {index}.csv"));
        std::fs::write(&path, b"name,value\na,42\n").unwrap();
        paths.push(path.to_string_lossy().into_owned());
    }
    let png = root.path().join("image.png");
    std::fs::write(&png, b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR").unwrap();
    paths.push(png.to_string_lossy().into_owned());
    let attached = harness
        .chat
        .import_attachments(
            &documents,
            &ChatAttachmentInput {
                id: conversation,
                provider_id: harness.provider_id,
                image_count: IMAGES_MAX,
                paths: Vec::new(),
                source: None,
            },
            ClipboardAttachments::Files(paths),
        )
        .unwrap();
    assert_eq!(attached.files.len(), IMAGES_MAX + 1);
    assert!(attached.images.is_empty());
    assert_eq!(
        attached.image_issue,
        Some(AttachmentImageIssue::UnsupportedProvider)
    );
    std::fs::remove_file(root.path().join(&attached.files[0].name)).unwrap();
    let document = documents
        .open(DocumentRef::Attachment {
            conversation_id: conversation,
            file: attached.files[0].clone(),
        })
        .await
        .unwrap();
    assert_eq!(document.kind, DocumentKind::Csv);
    let prompt_line = format!("Attachment: {}", document.source_path.replace('\\', "/"));
    let run = harness
        .chat
        .send(&ChatSendInput {
            files: attached.files.clone(),
            ..ChatSendInput::new(conversation, "")
        })
        .unwrap();
    harness.runs.wait(&run.id).await;
    assert_eq!(harness.status(&run), RunStatus::Succeeded);
    let saved = harness.messages(conversation);
    assert_eq!(saved[0].files, attached.files);
    assert_eq!(saved[0].content, "");
    let run = harness
        .turn(conversation, "Use the first spreadsheet again")
        .await;
    assert_eq!(harness.status(&run), RunStatus::Succeeded);
    let requests = harness.driver.requests();
    assert_eq!(requests.len(), 2);
    for request in requests {
        let content = request
            .messages
            .iter()
            .find(|message| message.content.lines().any(|line| line == prompt_line))
            .expect("the attachment path reaches the provider");
        assert_eq!(content.content.lines().count(), IMAGES_MAX + 1);
    }
}
