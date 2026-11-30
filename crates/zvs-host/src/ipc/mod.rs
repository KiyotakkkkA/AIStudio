pub mod access;
pub mod accounts;
pub mod agentic;
pub mod artifacts;
pub mod browser_library;
pub mod browser_settings;
pub mod browser_sites;
mod caller;
pub mod chat;
pub mod cli;
pub mod computer;
pub mod data_transfer;
pub mod documents;
pub mod downloads;
pub mod exec_policy;
pub mod folders;
pub mod graph_relations;
pub mod integrations;
pub mod mcp;
pub mod memory;
pub mod notes;
pub mod notifications;
mod policy;
pub mod profile;
pub mod providers;
pub mod runs;
pub mod runtimes;
pub mod scenarios;
pub mod secrets;
mod server;
pub mod settings;
pub mod shells;
pub mod sites;
pub mod skills;
pub mod storage;
pub mod system;
pub mod terminal;
pub mod toolchain;
pub mod tools;
pub mod vector_stores;
pub mod voice;
pub mod workspace;

pub use caller::Caller;
pub(crate) use caller::granted_by;
pub use policy::{Callers, ChannelPolicy, Effect, POLICY, Scope, console_channels, policy};
pub use server::{CALLER_REFUSED, CLI_CHANNEL_REFUSED, Coverage, INTERNAL_MESSAGE, IpcServer};

pub fn register(server: &mut IpcServer) {
    access::register(server);
    system::register(server);
    settings::register(server);
    secrets::register(server);
    providers::register(server);
    profile::register(server);
    accounts::register(server);
    vector_stores::register(server);
    graph_relations::register(server);
    runs::register(server);
    downloads::register(server);
    runtimes::register(server);
    tools::register(server);
    mcp::register(server);
    integrations::register(server);
    notifications::register(server);
    skills::register(server);
    sites::register(server);
    exec_policy::register(server);
    scenarios::register(server);
    toolchain::register(server);
    chat::register(server);
    cli::register(server);
    folders::register(server);
    memory::register(server);
    notes::register(server);
    agentic::register(server);
    workspace::register(server);
    terminal::register(server);
    shells::register(server);
    documents::register(server);
    artifacts::register(server);
    browser_library::register(server);
    browser_settings::register(server);
    browser_sites::register(server);
    computer::register(server);
    storage::register(server);
    data_transfer::register(server);
    voice::register(server);
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::time::Duration;

    use super::*;
    use crate::platform::clock::FakeClock;
    use crate::platform::events::EventBus;
    use crate::platform::logger::silent_logger;
    use crate::services::SystemService;
    use crate::testing::{TestServices, test_services};

    fn registered() -> (TestServices, IpcServer) {
        let host = test_services(SystemService::new(
            Arc::new(FakeClock::default()),
            EventBus::default(),
            Duration::ZERO,
        ));
        let mut server = IpcServer::new(host.shared(), silent_logger());
        register(&mut server);
        (host, server)
    }

    #[test]
    fn the_ported_channels_are_registered() {
        let (_host, server) = registered();
        assert_eq!(
            server.channels(),
            [
                "access.list",
                "accounts.cancelLink",
                "accounts.link",
                "accounts.list",
                "accounts.openUsage",
                "accounts.refresh",
                "accounts.unlink",
                "agentic.cancel",
                "agentic.create",
                "agentic.extend",
                "agentic.get",
                "agentic.instruct",
                "agentic.list",
                "agentic.remove",
                "agentic.setMode",
                "agentic.updatePlan",
                "artifacts.application",
                "artifacts.browsers",
                "artifacts.open",
                "artifacts.openInApp",
                "artifacts.openInBrowser",
                "artifacts.reveal",
                "artifacts.save",
                "assistant.get",
                "assistant.set",
                "browserBookmarks.list",
                "browserBookmarks.remove",
                "browserBookmarks.rename",
                "browserDownloads.clear",
                "browserDownloads.list",
                "browserDownloads.open",
                "browserDownloads.remove",
                "browserDownloads.reveal",
                "browserExtensions.add",
                "browserExtensions.list",
                "browserExtensions.remove",
                "browserExtensions.setEnabled",
                "browserHistory.clear",
                "browserHistory.list",
                "browserHistory.remove",
                "browserImport.run",
                "browserImport.sources",
                "browserSettings.clearData",
                "browserSettings.get",
                "browserSettings.pickDownloadDir",
                "browserSettings.set",
                "browserSites.get",
                "browserSites.put",
                "browserSites.remove",
                "browserSites.setDefault",
                "chat.activity",
                "chat.answer",
                "chat.attach",
                "chat.bindFolder",
                "chat.cancel",
                "chat.commands",
                "chat.compact",
                "chat.compactions.undo",
                "chat.context",
                "chat.conversations.branch",
                "chat.conversations.create",
                "chat.conversations.export",
                "chat.conversations.get",
                "chat.conversations.list",
                "chat.conversations.pin",
                "chat.conversations.remove",
                "chat.conversations.rename",
                "chat.conversations.search",
                "chat.conversations.truncate",
                "chat.conversations.updateRelations",
                "chat.conversations.updateRetrieval",
                "chat.conversations.updateStores",
                "chat.evaluate",
                "chat.goal.continue",
                "chat.goal.stop",
                "chat.images.pick",
                "chat.images.read",
                "chat.messages.pin",
                "chat.pickFolder",
                "chat.queue.add",
                "chat.queue.edit",
                "chat.queue.flush",
                "chat.queue.list",
                "chat.queue.remove",
                "chat.send",
                "chat.skip",
                "chat.stats",
                "chat.unbindFolder",
                "cli.accounts.cancelLink",
                "cli.accounts.link",
                "cli.connections.disconnect",
                "cli.connections.list",
                "cli.consents.answer",
                "cli.consents.list",
                "cli.images.import",
                "cli.install",
                "cli.mcp.create",
                "cli.open",
                "cli.preferences.get",
                "cli.preferences.set",
                "cli.status",
                "cli.subagents.cancel",
                "cli.theme.get",
                "cli.theme.set",
                "cli.uninstall",
                "cli.vectors.chunks",
                "cli.vectors.document",
                "cli.vectors.search",
                "computer.addGrant",
                "computer.answer",
                "computer.grants",
                "computer.pickApp",
                "computer.revoke",
                "dashboards.approve",
                "dashboards.refresh",
                "dashboards.setInterval",
                "dashboards.status",
                "dataTransfer.appendImport",
                "dataTransfer.beginImport",
                "dataTransfer.disposeImport",
                "dataTransfer.export",
                "dataTransfer.import",
                "dataTransfer.inspectImport",
                "dataTransfer.inventory",
                "documents.close",
                "documents.list",
                "documents.open",
                "documents.page",
                "documents.reveal",
                "documents.save",
                "downloads.cancel",
                "downloads.catalogue",
                "downloads.disk",
                "downloads.list",
                "downloads.pause",
                "downloads.prioritise",
                "downloads.remove",
                "downloads.resume",
                "downloads.start",
                "execPolicy.allowRule",
                "execPolicy.confirmPack",
                "execPolicy.get",
                "execPolicy.removeRule",
                "execPolicy.rules",
                "execPolicy.set",
                "folders.answer",
                "folders.list",
                "folders.revoke",
                "gallery.list",
                "gallery.remove",
                "gallery.thumbnail",
                "graphRelations.addEdge",
                "graphRelations.kHopSubgraph",
                "graphRelations.list",
                "graphRelations.listEdges",
                "graphRelations.neighbors",
                "graphRelations.reconcile",
                "graphRelations.removeEdge",
                "graphRelations.shortestPath",
                "integrations.activity",
                "integrations.cancelSignIn",
                "integrations.create",
                "integrations.disable",
                "integrations.enable",
                "integrations.get",
                "integrations.kinds",
                "integrations.list",
                "integrations.remove",
                "integrations.repositories",
                "integrations.signIn",
                "integrations.test",
                "integrations.update",
                "mcp.cancelSignIn",
                "mcp.create",
                "mcp.get",
                "mcp.health",
                "mcp.list",
                "mcp.remove",
                "mcp.signIn",
                "mcp.signOut",
                "mcp.start",
                "mcp.stop",
                "mcp.test",
                "mcp.update",
                "memory.clear",
                "memory.create",
                "memory.list",
                "memory.remove",
                "memory.update",
                "notes.list",
                "notes.read",
                "notes.remove",
                "notes.rename",
                "notes.save",
                "notifications.clear",
                "notifications.pending",
                "profile.avatar",
                "providers.adapters",
                "providers.create",
                "providers.get",
                "providers.list",
                "providers.probe",
                "providers.refreshAll",
                "providers.remove",
                "providers.setDefaultModel",
                "providers.update",
                "providers.usage",
                "runs.approve",
                "runs.cancel",
                "runs.clearFinished",
                "runs.deny",
                "runs.detail",
                "runs.get",
                "runs.list",
                "runs.retry",
                "runs.start",
                "runs.steps",
                "runtimes.install",
                "runtimes.list",
                "runtimes.remove",
                "runtimes.stop",
                "scenarios.activate",
                "scenarios.catalogue",
                "scenarios.create",
                "scenarios.discardDraft",
                "scenarios.draft",
                "scenarios.get",
                "scenarios.list",
                "scenarios.remove",
                "scenarios.retryStep",
                "scenarios.run",
                "scenarios.runNode",
                "scenarios.saveDraft",
                "scenarios.update",
                "scenarios.validate",
                "scenarios.versions",
                "secrets.create",
                "secrets.get",
                "secrets.list",
                "secrets.remove",
                "secrets.update",
                "settings.get",
                "settings.set",
                "shells.kill",
                "shells.list",
                "shells.output",
                "sites.icon",
                "sites.open",
                "skills.create",
                "skills.duplicate",
                "skills.export",
                "skills.get",
                "skills.import",
                "skills.list",
                "skills.readFile",
                "skills.remove",
                "skills.setEnabled",
                "skills.update",
                "skills.updateAllBundled",
                "skills.updateBundled",
                "storage.clearCache",
                "storage.reset",
                "storage.resetChallenge",
                "storage.usage",
                "subagents.get",
                "subagents.set",
                "system.demoJob",
                "system.demoStream",
                "system.device",
                "system.nativePing",
                "system.ping",
                "system.resources",
                "terminal.attach",
                "terminal.clear",
                "terminal.close",
                "terminal.create",
                "terminal.list",
                "terminal.rename",
                "terminal.resize",
                "terminal.restart",
                "terminal.shells",
                "terminal.write",
                "toolchain.install",
                "toolchain.list",
                "toolchain.remove",
                "toolchain.scan",
                "toolchain.select",
                "toolchain.update",
                "tools.get",
                "tools.list",
                "tools.setEnabled",
                "tools.setTier",
                "tools.usage",
                "vectorStores.chunks",
                "vectorStores.clear",
                "vectorStores.create",
                "vectorStores.documents.list",
                "vectorStores.documents.remove",
                "vectorStores.eval.add",
                "vectorStores.eval.list",
                "vectorStores.eval.remove",
                "vectorStores.eval.run",
                "vectorStores.get",
                "vectorStores.index",
                "vectorStores.list",
                "vectorStores.reconcile",
                "vectorStores.remove",
                "vectorStores.search",
                "vectorStores.searchTimed",
                "vectorStores.sources.add",
                "vectorStores.sources.list",
                "vectorStores.sources.pick",
                "vectorStores.sources.remove",
                "vectorStores.update",
                "voice.cancelRecording",
                "voice.devices",
                "voice.installModel",
                "voice.models",
                "voice.select",
                "voice.selectModel",
                "voice.startRecording",
                "voice.stopRecording",
                "workers.list",
                "workers.restart",
                "workspace.list",
                "workspace.read",
                "workspace.unwatch",
                "workspace.watch",
            ]
        );
    }

    #[test]
    fn every_contract_channel_is_served() {
        let (_host, server) = registered();
        let coverage = server.coverage();
        assert!(
            coverage.is_complete(),
            "{} channels answer NOT_IMPLEMENTED: {:?}",
            coverage.missing.len(),
            coverage.missing
        );
        assert_eq!(server.channels(), zvs_contract::CHANNELS);
        assert!(server.finish().is_complete());
    }
}
