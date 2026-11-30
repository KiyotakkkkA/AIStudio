#[cfg(any(windows, test))]
use std::path::PathBuf;

use tokio::sync::mpsc;

use crate::copy;
use crate::link::{Incoming, Link};

#[cfg(any(windows, test))]
pub const APP_BINARY: &str = "zvs-studio.exe";
pub type Connection = (Link, mpsc::UnboundedReceiver<Incoming>);

#[cfg(windows)]
fn find_app() -> Option<PathBuf> {
    let layout = crate::boot::local_layout().ok()?;
    registered_app(&layout.shared)
}

#[cfg(any(windows, test))]
fn registered_app(shared: &zvs_host::platform::paths::SharedPaths) -> Option<PathBuf> {
    let path = zvs_host::boot::shared::read(shared)
        .ok()??
        .desktop_executable?;
    if !path.is_absolute()
        || !path.file_name()?.to_str()?.eq_ignore_ascii_case(APP_BINARY)
        || !path.is_file()
    {
        return None;
    }
    Some(path)
}

pub fn conversation_link(id: zvs_contract::ConversationId) -> String {
    zvs_contract::NotificationTargetDto::Conversation {
        conversation_id: id,
    }
    .to_url()
}

#[cfg(windows)]
pub fn open_conversation(id: zvs_contract::ConversationId) -> bool {
    use std::os::windows::process::CommandExt;
    const DETACHED_PROCESS: u32 = 0x0000_0008;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    let Some(app) = find_app() else {
        return false;
    };
    zvs_pipe::allow_foreground();
    std::process::Command::new(app)
        .arg(conversation_link(id))
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .is_ok()
}

#[cfg(windows)]
pub fn open_url(url: &str) -> bool {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return false;
    }
    std::process::Command::new("rundll32.exe")
        .arg("url.dll,FileProtocolHandler")
        .arg(url)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .is_ok()
}

#[cfg(not(windows))]
pub fn open_url(url: &str) -> bool {
    let _ = url;
    false
}

#[cfg(not(windows))]
pub fn open_conversation(id: zvs_contract::ConversationId) -> bool {
    let _ = id;
    false
}

#[cfg(windows)]
pub async fn connect() -> Result<Connection, &'static str> {
    let name = zvs_pipe::pipe_name().map_err(|_| copy::APP_UNREACHABLE)?;
    let client = zvs_pipe::connect(&name)
        .await
        .map_err(|_| copy::APP_UNREACHABLE)?;
    tokio::time::timeout(std::time::Duration::from_secs(3), Link::open(client))
        .await
        .map_err(|_| copy::APP_UNREACHABLE)?
        .map_err(|error| match error {
            crate::link::LinkError::Protocol => copy::PROTOCOL_MISMATCH,
            crate::link::LinkError::Closed => copy::APP_UNREACHABLE,
        })
}

#[cfg(windows)]
pub async fn connect_on_demand() -> Result<Connection, &'static str> {
    use std::os::windows::process::CommandExt;
    use std::time::Duration;
    match connect().await {
        Ok(connection) => return Ok(connection),
        Err(copy::PROTOCOL_MISMATCH) => return Err(copy::PROTOCOL_MISMATCH),
        Err(_) => {}
    }
    let executable = find_app().ok_or(copy::APP_UNREACHABLE)?;
    let mut desktop = std::process::Command::new(executable)
        .arg(zvs_contract::CLI_LAUNCH_ARG)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .creation_flags(0x0000_0008 | 0x0000_0200)
        .spawn()
        .map_err(|_| copy::APP_UNREACHABLE)?;
    let deadline = tokio::time::Instant::now() + Duration::from_secs(40);
    while tokio::time::Instant::now() < deadline {
        tokio::time::sleep(Duration::from_millis(250)).await;
        if let Ok(connection) = connect().await {
            return Ok(connection);
        }
        if desktop
            .try_wait()
            .ok()
            .flatten()
            .is_some_and(|status| !status.success())
        {
            break;
        }
    }
    Err(copy::APP_UNREACHABLE)
}

#[cfg(not(windows))]
pub async fn connect_on_demand() -> Result<Connection, &'static str> {
    connect().await
}

#[cfg(not(windows))]
pub async fn connect() -> Result<Connection, &'static str> {
    Err(copy::APP_UNREACHABLE)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovery_only_accepts_an_existing_registered_absolute_executable() {
        let local = tempfile::tempdir().expect("temporary local data");
        let layout = zvs_host::platform::paths::StudioLayout::resolve(local.path(), false);
        let desktop = local.path().join(APP_BINARY);
        zvs_host::boot::shared::initialize(&layout).expect("initializes shared state");
        assert_eq!(registered_app(&layout.shared), None);
        zvs_host::boot::shared::register_desktop(&layout.shared, &desktop).expect("registers");
        assert_eq!(registered_app(&layout.shared), None);
        std::fs::File::create(&desktop).expect("desktop executable");
        assert_eq!(registered_app(&layout.shared), Some(desktop));
        zvs_host::boot::shared::register_desktop(&layout.shared, std::path::Path::new(APP_BINARY))
            .expect("registers relative path");
        assert_eq!(registered_app(&layout.shared), None);
    }
}
