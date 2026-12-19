use std::collections::BTreeMap;
use std::io::Write;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use tokio_util::sync::CancellationToken;
use zvs_contract::{
    AppError, DeviceProfileDto, HostEventDraft, ResourceSampleDto, RunOutcomeDto, RunOutcomeStatus,
    StreamId, SystemNativePingOutput, SystemPingOutput, Timestamp,
};

use crate::drivers::core::{ChunkConfig, InProcessCore, SharedTextCore};
use crate::platform::clock::SharedClock;
use crate::platform::device::{DeviceProbe, DeviceProbeOptions};
use crate::platform::events::EventBus;
use crate::platform::metrics::{ResourceMonitor, ResourceMonitorOptions};
use crate::platform::paths::SharedPaths;

pub const DEMO_INTERVAL: Duration = Duration::from_millis(200);

fn install_release(dir: &Path, version: &str, markdown: &str) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let path = dir.join(format!("{version}.md"));
    if std::fs::symlink_metadata(&path)
        .is_ok_and(|m| m.is_file() && m.len() == markdown.len() as u64)
        && std::fs::read(&path)? == markdown.as_bytes()
    {
        return Ok(());
    }
    let mut staged = tempfile::NamedTempFile::new_in(dir)?;
    staged.write_all(markdown.as_bytes())?;
    staged.persist(path)?;
    Ok(())
}

fn release_version(name: &str) -> Option<&str> {
    let version = name.strip_suffix(".md")?;
    (version.split('.').count() == 3
        && version
            .split('.')
            .all(|part| part.parse::<u64>().is_ok_and(|n| n.to_string() == part)))
    .then_some(version)
}

pub struct SystemService {
    clock: SharedClock,
    events: EventBus,
    demo_interval: Duration,
    core: SharedTextCore,
    device: Arc<DeviceProbe>,
    resources: Arc<ResourceMonitor>,
    changelog: BTreeMap<String, String>,
}

impl SystemService {
    pub fn new(clock: SharedClock, events: EventBus, demo_interval: Duration) -> Self {
        Self {
            changelog: BTreeMap::new(),
            core: InProcessCore::shared(),
            device: Arc::new(DeviceProbe::new(DeviceProbeOptions::new(clock.clone()))),
            resources: Arc::new(ResourceMonitor::new(ResourceMonitorOptions::new(
                clock.clone(),
            ))),
            clock,
            events,
            demo_interval,
        }
    }

    /// Install only the files in this build. Keep unrelated releases shared with other clients.
    #[must_use]
    pub fn with_changelog(mut self, shared: &SharedPaths, releases: &[(&str, &str)]) -> Self {
        let dir = shared.root.join("changelogs");
        for &(version, markdown) in releases {
            // A read-only shared folder must not prevent Studio from starting.
            let _ = install_release(&dir, version, markdown);
            self.changelog
                .insert(version.to_owned(), markdown.to_owned());
        }
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let name = entry.file_name();
                let Some(version) = name.to_str().and_then(release_version) else {
                    continue;
                };
                if self.changelog.contains_key(version) || self.changelog.len() >= 512 {
                    continue;
                }
                if entry
                    .metadata()
                    .is_ok_and(|m| m.is_file() && m.len() <= 65_536)
                    && let Ok(text) = std::fs::read_to_string(entry.path())
                {
                    self.changelog.insert(version.to_owned(), text);
                }
            }
        }
        self
    }

    pub fn changelog(&self) -> &BTreeMap<String, String> {
        &self.changelog
    }

    #[must_use]
    pub fn with_core(mut self, core: SharedTextCore) -> Self {
        self.core = core;
        self
    }

    #[must_use]
    pub fn with_device(mut self, device: Arc<DeviceProbe>) -> Self {
        self.device = device;
        self
    }

    #[must_use]
    pub fn with_resources(mut self, resources: Arc<ResourceMonitor>) -> Self {
        self.resources = resources;
        self
    }

    pub fn device(&self) -> Arc<DeviceProbe> {
        Arc::clone(&self.device)
    }

    pub fn resources(&self) -> Arc<ResourceMonitor> {
        Arc::clone(&self.resources)
    }

    pub async fn native_ping(&self, text: String) -> Result<SystemNativePingOutput, AppError> {
        let chunks = self.core.chunk(text, ChunkConfig::default()).await?;
        Ok(SystemNativePingOutput {
            count: chunks.len() as u64,
        })
    }

    pub async fn device_profile(&self, refresh: bool) -> Result<DeviceProfileDto, AppError> {
        self.device.profile(refresh).await
    }

    pub async fn resource_sample(&self) -> Result<ResourceSampleDto, AppError> {
        self.resources.sample(&CancellationToken::new()).await
    }

    pub fn ping(&self, sent_at: Timestamp) -> SystemPingOutput {
        let host_time = self.clock.now();
        SystemPingOutput {
            pong: true,
            host_time,
            round_trip_hint: (host_time - sent_at) as f64,
        }
    }

    pub fn demo_stream(&self, steps: u64) -> Result<StreamId, AppError> {
        let stream = self.events.open_stream()?;
        let id = stream.id();
        let interval = self.demo_interval;
        tokio::spawn(async move {
            for done in 1..=steps {
                tokio::time::sleep(interval).await;
                if stream.closed() {
                    return;
                }
                stream.emit(HostEventDraft::Progress { done, total: steps });
            }
            stream.end(RunOutcomeDto {
                status: RunOutcomeStatus::Ok,
                code: None,
                message: None,
            });
        });
        Ok(id)
    }
}
