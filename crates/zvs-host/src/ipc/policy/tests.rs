use std::sync::Arc;
use std::time::Duration;

use zvs_contract::CHANNELS;

use super::*;
use crate::ipc::{IpcServer, register};
use crate::platform::clock::FakeClock;
use crate::platform::events::EventBus;
use crate::platform::logger::silent_logger;
use crate::services::SystemService;
use crate::testing::test_services;

#[test]
fn every_contract_channel_has_exactly_one_row_in_order() {
    let rows: Vec<&str> = POLICY.iter().map(|row| row.channel).collect();
    assert_eq!(rows, CHANNELS);
}

#[test]
fn every_registered_channel_has_a_row() {
    let host = test_services(SystemService::new(
        Arc::new(FakeClock::default()),
        EventBus::default(),
        Duration::ZERO,
    ));
    let mut server = IpcServer::new(host.shared(), silent_logger());
    register(&mut server);
    for channel in server.channels() {
        assert!(policy(channel).is_some(), "{channel}");
    }
}

#[test]
fn only_the_studio_dispatches() {
    for row in POLICY {
        assert!(row.callers.studio, "{}", row.channel);
        assert!(!row.callers.admits(Caller::BrowserUi), "{}", row.channel);
        assert!(!row.callers.admits(Caller::Panel), "{}", row.channel);
    }
}

#[test]
fn an_unknown_channel_has_no_row() {
    assert!(policy("system.nope").is_none());
}
