use std::sync::Arc;
use zvs_contract::attachments::{AttachmentSource, ChatAttachmentInput};

use zvs_contract::{
    AppError, AppErrorCode, ArchiveConversationInput, BindFolderInput, BranchConversationInput,
    ChatAnswerInput, ChatAttachInput, ChatContextInput, ChatEvalInput, ChatGoalInput,
    ChatQueueAddInput, ChatQueueEditInput, ChatQueueInput, ChatQueueRemoveInput, ChatSendInput,
    ChatSkipInput, ConversationRef, CreateConversationInput, ImageDataDto, ImageReadInput,
    PickFolderResultDto, PinConversationInput, PinMessageInput, RenameConversationInput,
    RunIdInput, TruncateConversationInput, UpdateConversationRelationsInput,
    UpdateConversationRetrievalInput, UpdateConversationStoresInput, VectorSourceKind,
};

use super::IpcServer;
use super::vector_stores::PICKER_UNAVAILABLE;
use crate::platform::picker::ClipboardAttachments;
use crate::services::Services;

fn attachment_unavailable() -> AppError {
    AppError::new(
        AppErrorCode::Unknown,
        crate::chat_attachments::ATTACHMENT_UNAVAILABLE,
    )
}

pub fn register(server: &mut IpcServer) {
    server
        .handle(
            "chat.conversations.list",
            |services: Arc<Services>, _input: ()| async move { services.chat.list() },
        )
        .handle(
            "chat.conversations.search",
            |services: Arc<Services>, input: zvs_contract::SearchConversationsInput| async move {
                services.chat.search(&input)
            },
        )
        .handle(
            "chat.conversations.get",
            |services: Arc<Services>, input: zvs_contract::GetConversationInput| async move {
                services.chat.get_page(&input)
            },
        )
        .handle(
            "chat.conversations.export",
            |services: Arc<Services>, input: zvs_contract::ExportConversationInput| async move {
                crate::chat_export::export(&services, &input).await
            },
        )
        .handle(
            "chat.conversations.create",
            |services: Arc<Services>, input: CreateConversationInput| async move {
                services.chat.create(&input)
            },
        )
        .handle(
            "chat.conversations.branch",
            |services: Arc<Services>, input: BranchConversationInput| async move {
                services.chat.branch_with_files(&input.id, &input.message_id, Some(&services.artifacts))
            },
        )
        .handle(
            "chat.conversations.remove",
            |services: Arc<Services>, input: ConversationRef| async move {
                let _lease = services.chat.remove_for_cleanup(&input.id)?;
                services.terminals.close_conversation(&input.id);
                services.shells.close_owner(&input.id.to_string()).await;
                crate::chat_files::remove_chat_dir(&services.artifacts, &input.id.to_string());
                Ok::<(), zvs_contract::AppError>(())
            },
        )
        .handle(
            "chat.conversations.rename",
            |services: Arc<Services>, input: RenameConversationInput| async move {
                services.chat.rename(&input.id, input.title())
            },
        )
        .handle(
            "chat.conversations.pin",
            |services: Arc<Services>, input: PinConversationInput| async move {
                services.chat.pin(&input.id, input.pinned)
            },
        )
        .handle(
            "chat.conversations.archive",
            |services: Arc<Services>, input: ArchiveConversationInput| async move {
                services.chat.archive(&input.id, input.archived)
            },
        )
        .handle(
            "chat.messages.pin",
            |services: Arc<Services>, input: PinMessageInput| async move {
                services
                    .chat
                    .pin_message(&input.id, &input.message_id, input.pinned)
            },
        )
        .handle(
            "chat.conversations.updateStores",
            |services: Arc<Services>, input: UpdateConversationStoresInput| async move {
                services
                    .chat
                    .update_stores(&input.id, &input.attached_store_ids)
            },
        )
        .handle(
            "chat.conversations.updateRelations",
            |services: Arc<Services>, input: UpdateConversationRelationsInput| async move {
                services
                    .chat
                    .update_relations(&input.id, input.use_relations)
            },
        )
        .handle(
            "chat.evaluate",
            |services: Arc<Services>, input: ChatEvalInput| async move {
                services.chat.evaluate(&input).await
            },
        )
        .handle(
            "chat.conversations.updateRetrieval",
            |services: Arc<Services>, input: UpdateConversationRetrievalInput| async move {
                services
                    .chat
                    .update_retrieval(&input.id, input.retrieval_mode)
            },
        )
        .handle(
            "chat.commands",
            |services: Arc<Services>, _input: ()| async move {
                Ok::<_, AppError>(services.chat.commands())
            },
        )
        .handle(
            "chat.pickFolder",
            |services: Arc<Services>, _input: ()| async move {
                let picker = services
                    .picker
                    .clone()
                    .ok_or_else(|| AppError::new(AppErrorCode::Conflict, PICKER_UNAVAILABLE))?;
                Ok::<_, AppError>(PickFolderResultDto {
                    path: picker
                        .pick(VectorSourceKind::Folder)
                        .await?
                        .into_iter()
                        .next(),
                })
            },
        )
        .handle(
            "chat.bindFolder",
            |services: Arc<Services>, input: BindFolderInput| async move {
                let result = services.chat.bind_folder(&input)?;
                services.explorer.rebind(&input.id);
                Ok::<_, AppError>(result)
            },
        )
        .handle(
            "chat.unbindFolder",
            |services: Arc<Services>, input: ConversationRef| async move {
                let conversation = services.chat.unbind_folder(&input.id)?;
                services.explorer.rebind(&input.id);
                Ok::<_, AppError>(conversation)
            },
        )
        .handle(
            "chat.conversations.truncate",
            |services: Arc<Services>, input: TruncateConversationInput| async move {
                services.chat.truncate(&input.id, &input.message_id)
            },
        )
        .handle(
            "chat.context",
            |services: Arc<Services>, input: ChatContextInput| async move {
                services.chat.context(&input).await
            },
        )
        .handle(
            "chat.activity",
            |services: Arc<Services>, _input: ()| async move { services.chat.activity() },
        )
        .handle(
            "chat.stats",
            |services: Arc<Services>, input: ChatContextInput| async move {
                services.chat.stats(&input).await
            },
        )
        .handle(
            "chat.attachments.import",
            |services: Arc<Services>, mut input: ChatAttachmentInput| async move {
                if input.source.is_none() && input.paths.is_empty() {
                    let picker = services.picker.as_ref().ok_or_else(|| AppError::new(AppErrorCode::Conflict, PICKER_UNAVAILABLE))?;
                    input.paths = picker.pick(VectorSourceKind::File).await?;
                }
                tokio::task::spawn_blocking(move || {
                    let clipboard = if input.source == Some(AttachmentSource::Clipboard) {
                        services.picker.as_ref().ok_or_else(attachment_unavailable)?.clipboard_attachments()?
                    } else {
                        ClipboardAttachments::Files(std::mem::take(&mut input.paths))
                    };
                    services.chat.import_attachments(&services.documents, &input, clipboard)
                })
                .await.map_err(|_| attachment_unavailable())?
            },
        )
        .handle(
            "chat.images.read",
            |services: Arc<Services>, input: ImageReadInput| async move {
                services.chat.get(&input.id)?;
                let loader = crate::images::ImageLoader::new(services.artifacts.clone());
                tokio::task::spawn_blocking(move || {
                    use base64::Engine;
                    let loaded = loader.load(&input.id.to_string(), &input.image)?;
                    Ok::<_, AppError>(ImageDataDto {
                        data_url: format!(
                            "data:{};base64,{}",
                            loaded.attachment.mime_type,
                            base64::engine::general_purpose::STANDARD.encode(&loaded.bytes)
                        ),
                    })
                })
                .await.map_err(|_| AppError::new(AppErrorCode::Unknown, crate::images::IMAGE_MISSING))?
            },
        )
        .handle(
            "chat.send",
            |services: Arc<Services>, input: ChatSendInput| async move { services.chat.send(&input) },
        )
        .handle(
            "chat.attach",
            |services: Arc<Services>, input: ChatAttachInput| async move {
                services.chat.attach(&input.conversation_id)
            },
        )
        .handle(
            "chat.cancel",
            |services: Arc<Services>, input: RunIdInput| async move {
                services.chat.cancel(&input.id).await?;
                Ok::<(), AppError>(())
            },
        )
        .handle(
            "chat.compact",
            |services: Arc<Services>, input: zvs_contract::ChatCompactInput| async move {
                services.chat.compact(&input)
            },
        )
        .handle(
            "chat.compactions.undo",
            |services: Arc<Services>, input: zvs_contract::ChatCompactionRef| async move {
                services.chat.undo_compaction(&input)
            },
        )
        .handle(
            "chat.goal.continue",
            |services: Arc<Services>, input: ChatGoalInput| async move {
                services.chat.continue_goal(&input.conversation_id)
            },
        )
        .handle(
            "chat.goal.stop",
            |services: Arc<Services>, input: ChatGoalInput| async move {
                services.chat.stop_goal(&input.conversation_id).await
            },
        )
        .handle(
            "chat.queue.list",
            |services: Arc<Services>, input: ChatQueueInput| async move {
                services.chat.queue(&input)
            },
        )
        .handle(
            "chat.queue.add",
            |services: Arc<Services>, input: ChatQueueAddInput| async move {
                services.chat.queue_add(&input)
            },
        )
        .handle(
            "chat.queue.edit",
            |services: Arc<Services>, input: ChatQueueEditInput| async move {
                services.chat.queue_edit(&input)
            },
        )
        .handle(
            "chat.queue.remove",
            |services: Arc<Services>, input: ChatQueueRemoveInput| async move {
                services.chat.queue_remove(&input)
            },
        )
        .handle(
            "chat.queue.flush",
            |services: Arc<Services>, input: ChatQueueInput| async move {
                services.chat.queue_flush(&input)
            },
        )
        .handle(
            "chat.answer",
            |services: Arc<Services>, input: ChatAnswerInput| async move {
                services.runs.questions().answer(
                    &input.id.to_string(),
                    &input.request_id,
                    &input.answers,
                )
            },
        )
        .handle(
            "chat.skip",
            |services: Arc<Services>, input: ChatSkipInput| async move {
                services
                    .runs
                    .questions()
                    .skip(&input.id.to_string(), &input.request_id)
            },
        );
}

#[cfg(test)]
mod tests;
