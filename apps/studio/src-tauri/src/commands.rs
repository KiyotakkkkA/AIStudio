use std::sync::Arc;

use serde_json::{Value, json};
use tauri::ipc::Channel;
use tauri::{Manager, Runtime, State, Webview, Window};
use zvs_contract::{
    BrowserBounds, BrowserCommand, BrowserState, ComputerCommand, ComputerPointer, ComputerState,
    HostEvent, parse,
};
use zvs_host::ipc::Caller;
use zvs_host::platform::events::{EventBus, EventSink};
use zvs_host::{IpcServer, Services};

use crate::browser::{BROWSER_UI, BrowserWorkspace};
use crate::computer::{ComputerShell, GLOW, PANEL};
use crate::window::STUDIO;

pub const BROWSER_MOUNT: &str = "browser.mount";
pub const BROWSER_HIDE: &str = "browser.hide";
pub const WINDOW_STATE: &str = "window.state";
pub const WINDOW_MINIMIZE: &str = "window.minimize";
pub const WINDOW_TOGGLE_MAXIMIZE: &str = "window.toggleMaximize";
pub const WINDOW_ENTER_FULLSCREEN: &str = "window.enterFullscreen";
pub const WINDOW_EXIT_FULLSCREEN: &str = "window.exitFullscreen";
pub const WINDOW_CLOSE: &str = "window.close";
pub const WINDOW_DRAG: &str = "window.drag";
const INVALID_BOUNDS: &str = "Invalid browser bounds";
const INVALID_COMMAND: &str = "Invalid browser command";
const NO_WORKSPACE: &str = "The browser workspace is unavailable";
const INVALID_COMPUTER_COMMAND: &str = "Invalid computer command";

pub struct Host {
    pub server: Arc<IpcServer>,
    pub events: EventBus,
    pub services: Arc<Services>,
}

struct ChannelSink(Channel<HostEvent>);

impl EventSink for ChannelSink {
    fn deliver(&self, event: &HostEvent) -> Result<(), String> {
        self.0
            .send(event.clone())
            .map_err(|error| error.to_string())
    }
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| error.to_string())?
}

async fn browser_channel<R: Runtime>(
    webview: &Webview<R>,
    channel: &str,
    payload: Value,
) -> Option<Result<Value, String>> {
    if channel != BROWSER_MOUNT && channel != BROWSER_HIDE {
        return None;
    }
    let Some(workspace) = webview
        .app_handle()
        .try_state::<BrowserWorkspace>()
        .map(|state| state.inner().clone())
    else {
        return Some(Err(NO_WORKSPACE.to_owned()));
    };
    let disabled = webview
        .app_handle()
        .try_state::<Host>()
        .is_some_and(|host| !host.services.browser_settings.enabled());
    let result = if channel == BROWSER_MOUNT && disabled {
        Err(zvs_host::browser::BROWSER_DISABLED.to_owned())
    } else if channel == BROWSER_MOUNT {
        match parse::<BrowserBounds>(payload) {
            Ok(bounds) => blocking(move || workspace.mount(bounds)).await,
            Err(_) => Err(INVALID_BOUNDS.to_owned()),
        }
    } else {
        blocking(move || {
            workspace.hide();
            Ok(())
        })
        .await
    };
    Some(result.map(|()| Value::Null))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum WindowAction {
    State,
    Minimize,
    ToggleMaximize,
    Fullscreen(bool),
    Close,
    Drag,
}

impl WindowAction {
    fn parse(channel: &str) -> Option<Self> {
        match channel {
            WINDOW_STATE => Some(Self::State),
            WINDOW_MINIMIZE => Some(Self::Minimize),
            WINDOW_TOGGLE_MAXIMIZE => Some(Self::ToggleMaximize),
            WINDOW_ENTER_FULLSCREEN => Some(Self::Fullscreen(true)),
            WINDOW_EXIT_FULLSCREEN => Some(Self::Fullscreen(false)),
            WINDOW_CLOSE => Some(Self::Close),
            WINDOW_DRAG => Some(Self::Drag),
            _ => None,
        }
    }
}

fn apply_window<R: Runtime>(window: &Window<R>, action: WindowAction) -> tauri::Result<Value> {
    let maximized = window.is_maximized()?;
    let maximized = match action {
        WindowAction::State => maximized,
        WindowAction::Minimize => {
            window.minimize()?;
            maximized
        }
        WindowAction::ToggleMaximize => {
            if maximized {
                window.unmaximize()?;
            } else {
                window.maximize()?;
            }
            !maximized
        }
        WindowAction::Fullscreen(enabled) => {
            window.set_fullscreen(enabled)?;
            maximized
        }
        WindowAction::Close => {
            window.close()?;
            maximized
        }
        WindowAction::Drag => {
            window.start_dragging()?;
            maximized
        }
    };
    Ok(json!({ "maximized": maximized }))
}

fn window_channel<R: Runtime>(
    webview: &Webview<R>,
    channel: &str,
) -> Option<Result<Value, String>> {
    let action = WindowAction::parse(channel)?;
    Some(apply_window(&webview.window(), action).map_err(|error| error.to_string()))
}

#[tauri::command]
pub async fn ipc_call<R: Runtime>(
    webview: Webview<R>,
    host: State<'_, Host>,
    channel: String,
    payload: Option<Value>,
) -> Result<Value, String> {
    ensure(webview.label(), STUDIO)?;
    let payload = payload.unwrap_or(Value::Null);
    if let Some(result) = browser_channel(&webview, &channel, payload.clone()).await {
        return result;
    }
    if let Some(result) = window_channel(&webview, &channel) {
        return result;
    }
    let output = host
        .server
        .dispatch(Caller::Studio, &channel, payload)
        .await;
    if channel == "storage.reset" && output["ok"] == json!(true) {
        // A Tauri restart cannot be prevented by ExitRequested. Request a normal
        // exit first so the coordinator finishes before asking Tauri to restart.
        webview
            .app_handle()
            .state::<crate::Lifecycle>()
            .restart
            .store(true, std::sync::atomic::Ordering::SeqCst);
        webview.app_handle().exit(0);
    }
    Ok(output)
}

#[tauri::command]
pub async fn events_subscribe<R: Runtime>(
    webview: Webview<R>,
    host: State<'_, Host>,
    channel: Channel<HostEvent>,
) -> Result<(), String> {
    ensure(webview.label(), STUDIO)?;
    host.events.attach(Arc::new(ChannelSink(channel)));
    Ok(())
}

#[tauri::command]
pub async fn browser_command<R: Runtime>(
    webview: Webview<R>,
    workspace: State<'_, BrowserWorkspace>,
    command: Value,
) -> Result<Value, String> {
    ensure(webview.label(), BROWSER_UI)?;
    let command = parse::<BrowserCommand>(command).map_err(|_| INVALID_COMMAND.to_owned())?;
    let workspace = workspace.inner().clone();
    let output = blocking(move || workspace.command(command)).await?;
    serde_json::to_value(output).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn browser_subscribe<R: Runtime>(
    webview: Webview<R>,
    workspace: State<'_, BrowserWorkspace>,
    channel: Channel<BrowserState>,
) -> Result<(), String> {
    ensure(webview.label(), BROWSER_UI)?;
    workspace.subscribe(channel);
    Ok(())
}

#[tauri::command]
pub async fn computer_command<R: Runtime>(
    webview: Webview<R>,
    shell: State<'_, ComputerShell>,
    command: Value,
) -> Result<(), String> {
    ensure(webview.label(), PANEL)?;
    let command =
        parse::<ComputerCommand>(command).map_err(|_| INVALID_COMPUTER_COMMAND.to_owned())?;
    shell.inner().clone().command(command).await
}

#[tauri::command]
pub async fn computer_subscribe<R: Runtime>(
    webview: Webview<R>,
    shell: State<'_, ComputerShell>,
    channel: Channel<ComputerState>,
) -> Result<(), String> {
    if webview.label() != GLOW {
        ensure(webview.label(), PANEL)?;
    }
    shell.subscribe(channel);
    Ok(())
}

#[tauri::command]
pub async fn computer_pointer<R: Runtime>(
    webview: Webview<R>,
    shell: State<'_, ComputerShell>,
    channel: Channel<ComputerPointer>,
) -> Result<(), String> {
    ensure(webview.label(), GLOW)?;
    shell.watch_pointer(channel);
    Ok(())
}

fn ensure(label: &str, expected: &str) -> Result<(), String> {
    if label == expected {
        Ok(())
    } else {
        Err(format!("Вебвью «{label}» не может вызывать хост"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_studio_webview_reaches_the_host() {
        assert!(ensure(STUDIO, STUDIO).is_ok());
        let refused = ensure(BROWSER_UI, STUDIO).expect_err("refused");
        assert!(refused.contains(BROWSER_UI));
        assert!(ensure("browser-site-0", STUDIO).is_err());
    }

    #[test]
    fn only_the_window_channels_are_served_by_the_shell() {
        assert_eq!(WindowAction::parse(WINDOW_STATE), Some(WindowAction::State));
        assert_eq!(
            WindowAction::parse(WINDOW_MINIMIZE),
            Some(WindowAction::Minimize)
        );
        assert_eq!(
            WindowAction::parse(WINDOW_TOGGLE_MAXIMIZE),
            Some(WindowAction::ToggleMaximize)
        );
        assert_eq!(
            WindowAction::parse(WINDOW_ENTER_FULLSCREEN),
            Some(WindowAction::Fullscreen(true))
        );
        assert_eq!(
            WindowAction::parse(WINDOW_EXIT_FULLSCREEN),
            Some(WindowAction::Fullscreen(false))
        );
        assert_eq!(WindowAction::parse(WINDOW_CLOSE), Some(WindowAction::Close));
        assert_eq!(WindowAction::parse(WINDOW_DRAG), Some(WindowAction::Drag));
        assert_eq!(WindowAction::parse("window.fullscreen"), None);
        assert_eq!(WindowAction::parse(BROWSER_MOUNT), None);
    }

    #[test]
    fn only_the_panel_sends_computer_commands() {
        assert!(ensure(PANEL, PANEL).is_ok());
        assert!(ensure(GLOW, PANEL).is_err());
        assert!(ensure(STUDIO, PANEL).is_err());
    }

    #[test]
    fn only_the_chrome_reaches_browser_commands() {
        assert!(ensure(BROWSER_UI, BROWSER_UI).is_ok());
        assert!(ensure(STUDIO, BROWSER_UI).is_err());
        assert!(ensure("browser-site-3", BROWSER_UI).is_err());
    }
}
