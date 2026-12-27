use std::sync::Arc;

use zvs_contract::{
    AppError, CreateProjectInput, MoveConversationInput, ProjectFileRef, ProjectRef,
    UpdateProjectInput,
};

use super::IpcServer;
use crate::services::Services;

pub fn register(server: &mut IpcServer) {
    server
        .handle(
            "projects.list",
            |services: Arc<Services>, _input: ()| async move { services.projects.list() },
        )
        .handle(
            "projects.create",
            |services: Arc<Services>, input: CreateProjectInput| async move {
                services.projects.create(&input)
            },
        )
        .handle(
            "projects.update",
            |services: Arc<Services>, input: UpdateProjectInput| async move {
                services.projects.update(&input)
            },
        )
        .handle(
            "projects.remove",
            |services: Arc<Services>, input: ProjectRef| async move {
                services.projects.remove(&input.id)?;
                Ok::<(), AppError>(())
            },
        )
        .handle(
            "projects.move",
            |services: Arc<Services>, input: MoveConversationInput| async move {
                services.projects.move_conversation(&input)
            },
        )
        .handle(
            "projects.files.list",
            |services: Arc<Services>, input: ProjectRef| async move {
                services.projects.files(&input.id)
            },
        )
        .handle(
            "projects.files.add",
            |services: Arc<Services>, input: ProjectRef| async move {
                services.projects.add_files(&input.id).await
            },
        )
        .handle(
            "projects.files.remove",
            |services: Arc<Services>, input: ProjectFileRef| async move {
                services.projects.remove_file(&input.id, &input.name)?;
                Ok::<(), AppError>(())
            },
        );
}
