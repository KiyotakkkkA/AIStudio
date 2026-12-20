use std::sync::Arc;

use zvs_contract::{AppError, ConversationRef, ExplorerListInput, ExplorerReadInput};

use super::IpcServer;
use crate::services::Services;

pub fn register(server: &mut IpcServer) {
    server
        .handle(
            "workspace.git",
            |services: Arc<Services>, input: ConversationRef| async move {
                let root = services.explorer.root(&input.id)?;
                crate::workspace::git::changes(&root).await
            },
        )
        .handle(
            "workspace.gitAction",
            |services: Arc<Services>, input: zvs_contract::explorer::GitActionInput| async move {
                let root = services.explorer.root(&input.id)?;
                crate::workspace::git::act(&root, &input).await
            },
        )
        .handle(
            "workspace.list",
            |services: Arc<Services>, input: ExplorerListInput| async move {
                services.explorer.list(&input.id, &input.path)
            },
        )
        .handle(
            "workspace.read",
            |services: Arc<Services>, input: ExplorerReadInput| async move {
                services.explorer.read(&input.id, &input.path)
            },
        )
        .handle(
            "workspace.watch",
            |services: Arc<Services>, input: ConversationRef| async move {
                services.explorer.watch(&input.id)
            },
        )
        .handle(
            "workspace.unwatch",
            |services: Arc<Services>, input: ConversationRef| async move {
                services.explorer.unwatch(&input.id);
                Ok::<(), AppError>(())
            },
        );
}
