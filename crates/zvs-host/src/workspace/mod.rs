pub mod explorer;
pub(crate) mod git;
pub mod paths;
pub mod service;

#[cfg(test)]
mod tests;

pub use explorer::{EXPLORER_DEBOUNCE, ExplorerService};
pub use paths::{
    ForbiddenFolders, GrantTarget, RemovableMounts, TargetKind, canonical, covers, grant_target,
};
pub use service::{
    AccessPlan, CHANGES_DENIED, FOLDER_ACCESS_DENIED, FOLDER_FORBIDDEN, FOLDER_SUBJECT,
    FolderAccess, FolderAccessService, FolderCall, FolderTarget, folder_access, reachable,
};
