#![deny(clippy::await_holding_lock)]

pub mod access;
pub mod artifact_pages;
pub mod artifacts;
pub mod background;
pub mod boot;
pub mod browser;
mod chat_attachments;
pub mod chat_export;
pub mod chat_files;
pub mod commands;
pub mod computer;
pub mod conversations;
pub mod dashboards;
pub mod data;
pub mod dialog_history;
pub mod dialog_settings;
pub mod documents;
pub mod downloads;
pub mod drivers;
pub mod files;
pub mod images;
pub mod indexing;
pub mod integrations;
pub mod ipc;
pub mod kernel;
pub mod notes;
pub mod notifications;
pub mod platform;
pub mod policy;
pub mod projects;
pub mod runtimes;
pub mod services;
pub mod sites;
pub mod skills;
pub mod terminal;
pub mod toolchain;
pub mod tools;
pub mod voice;
pub mod workers;
pub mod workspace;

#[cfg(any(test, feature = "testing"))]
pub mod testing;

pub use ipc::{Coverage, IpcServer};
pub use services::Services;
