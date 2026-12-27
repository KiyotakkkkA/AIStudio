use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::time::{SystemTime, UNIX_EPOCH};

use async_trait::async_trait;
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;
use tauri::ipc::Channel;
use tauri::webview::{
    DownloadEvent, NewWindowFeatures, NewWindowResponse, PageLoadEvent, PermissionResponse,
    WebviewBuilder,
};
use tauri::window::WindowBuilder;
use tauri::{
    AppHandle, LogicalPosition, LogicalSize, Manager, Url, Webview, WebviewUrl, Window, WindowEvent,
};
use tauri_plugin_dialog::DialogExt;
use tokio_util::sync::CancellationToken;
use zvs_contract::{
    AppError, BrowserAgentStatus, BrowserBounds, BrowserCommand, BrowserCommandOutput,
    BrowserCookie, BrowserNetworkDetail, BrowserNetworkLog, BrowserNetworkSaved, BrowserState,
    BrowserTheme, SiteIconDto, SiteIconInput,
};
use zvs_host::browser::automation::{
    BROWSER_TARGET_CHANGED, ClickGesture, DownloadedFile, HistoryStep, NO_BROWSER_TAB, NO_HISTORY,
    NOT_AGENT_TAB, OpenTab, PageKey, PageMatches, PageScreenshot, PageSnapshot, PageState,
    SharedAutomation, conflict, refused,
};
use zvs_host::browser::network::{NetworkLog, har};
use zvs_host::browser::{
    AgentChange, AutomationPort, BrowserAgent, BrowserDownloads, BrowserLibrary, BrowserLifecycle,
    BrowserLifecycleEvent, BrowserSettings, ElementTarget, LifecycleSubscription, NetworkCapture,
    address_url, navigation_url, site_origin,
};
use zvs_host::platform::ids::new_id;
use zvs_host::platform::navigation::{SharedNavigator, WorkspaceRoute};
use zvs_host::platform::paths::utc_stamp;
use zvs_host::platform::theme::PaletteMode;

use crate::browser::automation::{Document, DownloadHooks, Downloads, Session, Sessions};
use crate::browser::bearer::{BearerTokens, request_filters};
use crate::browser::cdp::{DEFAULT_CALL_TIMEOUT, WebviewCdp};
use crate::browser::cookies::{CookieMeta, cleared_domains};
use crate::browser::model::{
    LinkTabs, Model, NO_ACTIVE_TAB, PageSignal, Placement, Rect, Shortcut, TAB_LIMIT_REACHED, Tab,
    UNKNOWN_TAB, next_zoom,
};
use crate::browser::network::NetworkRecorder;
use crate::platform::site;
use crate::window::{STUDIO, app_origin, focus_studio, same_origin};

pub const BROWSER_UI: &str = "browser-ui";
const CHROME_PAGE: &str = "browser-ui/index.html";
const SITE_PREFIX: &str = "browser-site-";
const BLANK: &str = "about:blank";
const UNAVAILABLE: &str = "Studio window is unavailable";
const CHROME_RADIUS: f64 = 16.0;
const OVERLAY_RADIUS: f64 = 12.0;
const FOCUS_ADDRESS: &str = "window.dispatchEvent(new Event('zvs:focus-address'))";
const BYPASS_CACHE: &str = r#"{"ignoreCache":true}"#;
const ICON_MIME: &str = "image/png";
const HAR_CREATOR: &str = "AI Studio Desktop";
const HAR_FILTER: &str = "Архив HTTP (HAR)";
const HAR_FALLBACK_NAME: &str = "network";
const UNKNOWN_DOWNLOAD: &str = "Unknown download";
const NO_LIBRARY: &str = "Bookmarks are unavailable";
const CLEAR_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);

fn pending_downloads_dir(profile: &std::path::Path) -> PathBuf {
    profile.parent().map_or_else(
        || profile.join("pending-downloads"),
        |browser| browser.join("pending-downloads"),
    )
}

fn apply_chrome_display(chrome: &Webview, (compact, background_blur): (bool, bool)) {
    let _ = chrome.eval(format!(
        "document.documentElement.toggleAttribute('data-browser-compact', {compact});\n\
         document.documentElement.toggleAttribute('data-background-blur', {background_blur});"
    ));
}

enum Work {
    Signal(String, PageSignal),
    Adopt(String),
    Layout,
    Publish,
    Agent(AgentChange),
    Downloads,
    Closed,
}

struct Inner {
    app: AppHandle,
    profile: PathBuf,
    lifecycle: BrowserLifecycle,
    tokens: BearerTokens,
    navigator: SharedNavigator,
    agent: BrowserAgent,
    links: Mutex<LinkTabs>,
    subscription: Mutex<Option<LifecycleSubscription>>,
    model: Mutex<Model>,
    chrome: Mutex<Option<Webview>>,
    creating: Mutex<()>,
    agent_tabs: Mutex<HashSet<String>>,
    sites: Mutex<HashMap<String, Webview>>,
    recorders: Mutex<HashMap<String, Arc<NetworkRecorder>>>,
    sessions: Sessions,
    downloads: Arc<Downloads>,
    shown: Mutex<Option<String>>,
    subscribers: Mutex<Vec<Channel<BrowserState>>>,
    work: Mutex<Sender<Work>>,
    labels: AtomicU64,
    hooked: AtomicBool,
    autofill: Mutex<Option<(bool, bool)>>,
    library: std::sync::OnceLock<BrowserLibrary>,
    icons: std::sync::OnceLock<zvs_host::sites::SiteService>,
    extensions: Mutex<Option<Vec<PathBuf>>>,
    extensions_synced: AtomicBool,
}

#[derive(Clone)]
pub struct BrowserWorkspace(Arc<Inner>, Option<Arc<PinnedTab>>);

struct PinnedTab {
    id: String,
    label: String,
    session: Arc<Session>,
    document: Document,
    back: Option<String>,
    forward: Option<String>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn failed(error: impl ToString) -> String {
    error.to_string()
}

fn message(error: AppError) -> String {
    error.message
}

fn logical(rect: Rect) -> tauri::Rect {
    tauri::Rect {
        position: LogicalPosition::new(rect.x, rect.y).into(),
        size: LogicalSize::new(rect.width, rect.height).into(),
    }
}

fn clip_browser_frame(
    webview: &Webview,
    viewport: Rect,
    (frame, radius): (Rect, f64),
    holes: &[(Rect, f64)],
    scale: f64,
) {
    let px = |value: f64| (value * scale).round() as i32;
    let local = |rect: Rect| {
        let left = px(rect.x) - px(viewport.x);
        let top = px(rect.y) - px(viewport.y);
        [left, top, left + px(rect.width), top + px(rect.height)]
    };
    let bounds = local(frame);
    let radius = px(radius);
    let holes: Vec<_> = holes
        .iter()
        .map(|&(rect, radius)| (local(rect), px(radius)))
        .collect();
    let _ = webview.with_webview(move |platform| {
        let _ = site::clip_to_rounded_frame(&platform, bounds, radius, &holes);
    });
}

fn blank() -> WebviewUrl {
    WebviewUrl::External(Url::parse(BLANK).expect("a static url"))
}

impl BrowserWorkspace {
    pub fn new(
        app: AppHandle,
        profile: PathBuf,
        lifecycle: BrowserLifecycle,
        tokens: BearerTokens,
        navigator: SharedNavigator,
        agent: BrowserAgent,
    ) -> Self {
        let (sender, receiver) = mpsc::channel();
        let profile_dir = profile.clone();
        let download_dir = app.path().download_dir().unwrap_or_else(|_| {
            profile.parent().map_or_else(
                || profile.join("downloads"),
                |browser| browser.join("downloads"),
            )
        });
        let workspace = Self(
            Arc::new(Inner {
                app,
                profile,
                lifecycle,
                tokens,
                navigator,
                agent,
                links: Mutex::default(),
                subscription: Mutex::default(),
                model: Mutex::default(),
                chrome: Mutex::default(),
                creating: Mutex::default(),
                agent_tabs: Mutex::default(),
                sites: Mutex::default(),
                recorders: Mutex::default(),
                sessions: Sessions::default(),
                downloads: Arc::new(Downloads::with_pending(
                    download_dir,
                    pending_downloads_dir(&profile_dir),
                )),
                shown: Mutex::default(),
                subscribers: Mutex::default(),
                work: Mutex::new(sender),
                labels: AtomicU64::new(0),
                hooked: AtomicBool::new(false),
                autofill: Mutex::default(),
                library: std::sync::OnceLock::new(),
                icons: std::sync::OnceLock::new(),
                extensions: Mutex::default(),
                extensions_synced: AtomicBool::new(false),
            }),
            None,
        );
        let finished = Arc::downgrade(&workspace.0);
        let subscription = workspace.0.lifecycle.subscribe(move |event| {
            if let BrowserLifecycleEvent::LinkFinished { url } = event
                && let Some(inner) = finished.upgrade()
            {
                lock(&inner.links).finished(url);
            }
        });
        *lock(&workspace.0.subscription) = Some(subscription);
        let changes = lock(&workspace.0.work).clone();
        workspace.0.agent.subscribe(move |change| {
            let _ = changes.send(Work::Agent(change));
        });
        let weak = Arc::downgrade(&workspace.0);
        std::thread::Builder::new()
            .name("browser-workspace".to_owned())
            .spawn(move || run(&weak, &receiver))
            .expect("the browser workspace thread starts");
        workspace
    }

    pub fn mount(&self, bounds: BrowserBounds) -> Result<(), String> {
        let _creating = lock(&self.0.creating);
        let display = (bounds.compact, bounds.background_blur);
        let display_changed = lock(&self.0.model).mount(bounds);
        self.ensure_chrome()?;
        if display_changed && let Some(chrome) = lock(&self.0.chrome).clone() {
            apply_chrome_display(&chrome, display);
        }
        if lock(&self.0.model).is_empty() {
            self.open_tab(None, &Placement::End)?;
        }
        self.publish();
        Ok(())
    }

    fn ensure_tab(&self) -> Result<(), String> {
        let _creating = lock(&self.0.creating);
        self.ensure_chrome()?;
        if lock(&self.0.model).is_empty() {
            self.open_tab(None, &Placement::End)?;
        }
        Ok(())
    }

    pub fn open_link_tab(&self, url: &str) -> Result<(), String> {
        self.0.navigator.navigate(WorkspaceRoute::Browser);
        let _creating = lock(&self.0.creating);
        self.ensure_chrome()?;
        let label = self.open_tab(Some(url), &Placement::End)?;
        lock(&self.0.links).opened(label, url);
        focus_studio(&self.0.app);
        Ok(())
    }

    pub fn open_page_tab(&self, url: &str) -> Result<(), String> {
        self.0.navigator.navigate(WorkspaceRoute::Browser);
        let _creating = lock(&self.0.creating);
        self.ensure_chrome()?;
        self.open_tab(Some(url), &Placement::End)?;
        Ok(())
    }

    pub fn zoom(&self, factor: f64) {
        if !lock(&self.0.model).set_zoom(factor) {
            return;
        }
        let chrome = lock(&self.0.chrome).clone();
        if let Some(chrome) = chrome {
            let _ = chrome.set_zoom(lock(&self.0.model).zoom());
        }
        self.post(Work::Layout);
    }

    pub fn set_theme(&self, theme: BrowserTheme) {
        if lock(&self.0.model).set_theme(theme) {
            self.post(Work::Publish);
        }
    }

    pub fn attach_downloads(&self, settings: BrowserSettings, history: BrowserDownloads) {
        let changes = lock(&self.0.work).clone();
        let agent = self.0.agent.clone();
        self.0.downloads.attach(DownloadHooks {
            settings,
            history,
            agent_busy: Arc::new(move || {
                matches!(
                    agent.status(),
                    BrowserAgentStatus::Running
                        | BrowserAgentStatus::Approval
                        | BrowserAgentStatus::Paused
                )
            }),
            changed: Arc::new(move || {
                let _ = changes.send(Work::Downloads);
            }),
        });
    }

    pub fn attach_library(&self, library: BrowserLibrary, icons: zvs_host::sites::SiteService) {
        let _ = self.0.library.set(library);
        let _ = self.0.icons.set(icons);
        self.post(Work::Publish);
    }

    fn toggle_bookmark(&self) -> Result<(), String> {
        let library = self.0.library.get().ok_or(NO_LIBRARY)?;
        let page = lock(&self.0.model)
            .active()
            .map(|tab| tab.page.clone())
            .ok_or(NO_ACTIVE_TAB)?;
        let added = library.toggle(&page.url, &page.title).map_err(message)?;
        if added && let Some(icons) = self.0.icons.get().cloned() {
            tauri::async_runtime::spawn(async move {
                let _ = icons
                    .icon(&SiteIconInput {
                        url: page.url,
                        icon: None,
                    })
                    .await;
            });
        }
        Ok(())
    }

    fn bookmark_icon(&self, id: &str) -> Result<Option<SiteIconDto>, String> {
        let library = self.0.library.get().ok_or(NO_LIBRARY)?;
        let Some(url) = library.bookmark_url(id).map_err(message)? else {
            return Ok(None);
        };
        let Some(icons) = self.0.icons.get() else {
            return Ok(None);
        };
        tauri::async_runtime::block_on(icons.icon(&SiteIconInput { url, icon: None }))
            .map_err(message)
    }

    pub fn set_extensions(&self, folders: Vec<PathBuf>) {
        *lock(&self.0.extensions) = Some(folders.clone());
        let Some(webview) = self.any_site() else {
            self.0.extensions_synced.store(false, Ordering::SeqCst);
            return;
        };
        self.0.extensions_synced.store(true, Ordering::SeqCst);
        let _ = webview.with_webview(move |platform| site::sync_extensions(&platform, folders));
    }

    pub fn set_autofill(&self, passwords: bool, forms: bool) {
        *lock(&self.0.autofill) = Some((passwords, forms));
        let sites: Vec<Webview> = lock(&self.0.sites).values().cloned().collect();
        for webview in sites {
            let _ = webview.with_webview(move |platform| {
                let _ = site::set_autofill(&platform, passwords, forms);
            });
        }
    }

    pub fn clear_data(&self) -> Result<(), String> {
        self.ensure_tab()?;
        let domains: Vec<String> = self
            .cookies()
            .unwrap_or_default()
            .into_iter()
            .map(|cookie| cookie.domain)
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter()
            .collect();
        let webview = self.any_site().ok_or(NO_ACTIVE_TAB)?;
        let (reply, answer) = mpsc::channel();
        webview
            .with_webview(move |platform| {
                site::clear_browsing_data(
                    &platform,
                    Box::new(move |result| {
                        let _ = reply.send(result);
                    }),
                );
            })
            .map_err(failed)?;
        answer.recv_timeout(CLEAR_TIMEOUT).map_err(failed)??;
        lock(&self.0.model).forget_closed();
        self.post(Work::Publish);
        for domain in domains {
            self.0
                .lifecycle
                .emit(&BrowserLifecycleEvent::CookiesCleared { domain });
        }
        Ok(())
    }

    fn keep_download(&self, id: &str) -> Result<(), String> {
        let downloads = Arc::clone(&self.0.downloads);
        let entry = downloads.take_ready(id).ok_or(UNKNOWN_DOWNLOAD)?;
        if !downloads.asks() {
            return downloads.keep(&entry).map(|_| ());
        }
        let mut dialog = self
            .0
            .app
            .dialog()
            .file()
            .set_file_name(&entry.file_name)
            .set_directory(downloads.folder());
        if let Ok(window) = self.studio() {
            dialog = dialog.set_parent(&window);
        }
        dialog.save_file(
            move |picked| match picked.and_then(|path| path.into_path().ok()) {
                Some(path) => {
                    let _ = downloads.keep_at(&entry, &path);
                }
                None => downloads.discard(&entry),
            },
        );
        Ok(())
    }

    fn downloads_changed(&self) {
        let shown = self.0.downloads.has_pending();
        if lock(&self.0.model).set_download_bar(shown) {
            self.layout();
        }
        self.publish();
    }

    pub fn set_full_url(&self, full_url: bool) {
        if lock(&self.0.model).set_full_url(full_url) {
            self.post(Work::Publish);
        }
    }

    pub fn set_palette(&self, mode: PaletteMode, id: &str) {
        if lock(&self.0.model).set_palette(mode, id) {
            self.post(Work::Publish);
        }
    }

    pub fn hide(&self) {
        lock(&self.0.model).hide();
        self.layout();
    }

    pub fn appearance(&self) -> zvs_contract::BrowserAppearance {
        lock(&self.0.model).state().appearance
    }

    pub fn subscribe(&self, channel: Channel<BrowserState>) {
        lock(&self.0.model).set_overlay(None);
        let state = self.state();
        if channel.send(state).is_ok() {
            lock(&self.0.subscribers).push(channel);
        }
    }

    pub fn command(&self, command: BrowserCommand) -> Result<BrowserCommandOutput, String> {
        match command {
            BrowserCommand::State => {}
            BrowserCommand::New { url, after } => {
                let placement = after.map_or(Placement::End, Placement::After);
                self.open_tab(url.as_deref(), &placement)?;
            }
            BrowserCommand::Navigate { url } => {
                let url = Url::parse(&address_url(&url)?).map_err(failed)?;
                let webview = self.active_webview().ok_or(NO_ACTIVE_TAB)?;
                self.link_closed(webview.label());
                lock(&self.0.model).set_sites_visible(false);
                webview.navigate(url).map_err(failed)?;
            }
            BrowserCommand::Switch { id } => lock(&self.0.model).switch(&id)?,
            BrowserCommand::Close { id } => {
                self.close_tab(&id)?;
                self.refill()?;
            }
            BrowserCommand::TabCloseOthers { id } => {
                let closing = lock(&self.0.model).others(&id)?;
                self.close_tabs(&id, &closing)?;
            }
            BrowserCommand::TabCloseRight { id } => {
                let closing = lock(&self.0.model).right_of(&id)?;
                self.close_tabs(&id, &closing)?;
            }
            BrowserCommand::TabReopen => self.reopen_tab()?,
            BrowserCommand::TabDuplicate { id } => {
                let url = lock(&self.0.model).url_of(&id)?;
                let url = (!url.is_empty()).then_some(url);
                self.open_tab(url.as_deref(), &Placement::After(id))?;
            }
            BrowserCommand::TabPin { id, pinned } => lock(&self.0.model).pin(&id, pinned)?,
            BrowserCommand::TabMute { id, muted } => {
                self.webview_of(&id)?
                    .with_webview(move |platform| {
                        let _ = site::set_muted(&platform, muted);
                    })
                    .map_err(failed)?;
            }
            BrowserCommand::TabReload { id } => {
                self.webview_of(&id)?.reload().map_err(failed)?;
            }
            BrowserCommand::TabIcon { id } => {
                let icon = lock(&self.0.model).icon_of(&id).map(|bytes| SiteIconDto {
                    mime: ICON_MIME.to_owned(),
                    data: STANDARD.encode(bytes),
                });
                return Ok(BrowserCommandOutput::Icon(icon));
            }
            BrowserCommand::HardReload => {
                if let Some(webview) = self.active_webview() {
                    webview
                        .with_webview(|platform| {
                            site::call_devtools(
                                &platform,
                                "Page.reload",
                                BYPASS_CACHE,
                                Box::new(|_| {}),
                            );
                        })
                        .map_err(failed)?;
                }
            }
            BrowserCommand::Stop => {
                if let Some(webview) = self.active_webview() {
                    webview
                        .with_webview(|platform| {
                            let _ = site::stop(&platform);
                        })
                        .map_err(failed)?;
                }
            }
            BrowserCommand::Print => {
                if let Some(webview) = self.active_webview() {
                    webview
                        .with_webview(|platform| {
                            let _ = site::print(&platform);
                        })
                        .map_err(failed)?;
                }
            }
            BrowserCommand::Zoom { step } => {
                let zoom = lock(&self.0.model)
                    .active()
                    .map(|tab| next_zoom(tab.zoom, step))
                    .ok_or(NO_ACTIVE_TAB)?;
                if let Some(webview) = self.active_webview() {
                    webview.set_zoom(f64::from(zoom) / 100.0).map_err(failed)?;
                }
            }
            BrowserCommand::Overlay { area } => lock(&self.0.model).set_overlay(area),
            BrowserCommand::Settings => {
                self.0.navigator.navigate(WorkspaceRoute::BrowserSettings);
            }
            BrowserCommand::Reorder { id, index } => lock(&self.0.model).reorder(&id, index)?,
            BrowserCommand::Back => {
                if let Some(webview) = self.active_webview() {
                    webview
                        .with_webview(|platform| {
                            let _ = site::go_back(&platform);
                        })
                        .map_err(failed)?;
                }
            }
            BrowserCommand::Forward => {
                if let Some(webview) = self.active_webview() {
                    webview
                        .with_webview(|platform| {
                            let _ = site::go_forward(&platform);
                        })
                        .map_err(failed)?;
                }
            }
            BrowserCommand::Reload => {
                if let Some(webview) = self.active_webview() {
                    webview.reload().map_err(failed)?;
                }
            }
            BrowserCommand::Sites { visible } => lock(&self.0.model).set_sites_visible(visible),
            BrowserCommand::Cookies => return self.cookies().map(BrowserCommandOutput::Cookies),
            BrowserCommand::RemoveCookie { id } => {
                self.remove_cookies(Box::new(move |cookie| cookie.id() == id))?;
                return self.cookies().map(BrowserCommandOutput::Cookies);
            }
            BrowserCommand::ClearSite { domain } => {
                let exact = domain.clone();
                self.remove_cookies(Box::new(move |cookie| cookie.domain == exact))?;
                self.0
                    .lifecycle
                    .emit(&BrowserLifecycleEvent::CookiesCleared { domain });
                return self.cookies().map(BrowserCommandOutput::Cookies);
            }
            BrowserCommand::Devtools { visible } => {
                lock(&self.0.model).set_devtools_visible(visible);
            }
            BrowserCommand::Network => {
                return Ok(BrowserCommandOutput::Network(self.active_network_log()));
            }
            BrowserCommand::NetworkRecord { recording } => {
                let id = self.active_id().ok_or(NO_ACTIVE_TAB)?;
                return self
                    .record(&id, recording)
                    .map(BrowserCommandOutput::Network);
            }
            BrowserCommand::NetworkClear => {
                let id = self.active_id().ok_or(NO_ACTIVE_TAB)?;
                return self.clear_network(&id).map(BrowserCommandOutput::Network);
            }
            BrowserCommand::NetworkSave => {
                let id = self.active_id().ok_or(NO_ACTIVE_TAB)?;
                return self
                    .save_network(&id)
                    .map(BrowserCommandOutput::NetworkSaved);
            }
            BrowserCommand::NetworkDetail { id } => {
                let tab = self.active_id().ok_or(NO_ACTIVE_TAB)?;
                return self
                    .network_detail(&tab, &id)
                    .map(|detail| BrowserCommandOutput::NetworkDetail(Box::new(detail)));
            }
            BrowserCommand::Agent { visible } => lock(&self.0.model).set_agent_visible(visible),
            BrowserCommand::AgentApprove { id } => self.0.agent.approve(&id).map_err(message)?,
            BrowserCommand::AgentAlways { id } => self.0.agent.always(&id).map_err(message)?,
            BrowserCommand::AgentDeny { id } => self.0.agent.deny(&id).map_err(message)?,
            BrowserCommand::AgentControl => self.0.agent.take_control().map_err(message)?,
            BrowserCommand::AgentResume => self.0.agent.resume().map_err(message)?,
            BrowserCommand::AgentRevoke { id } => self.0.agent.revoke(&id).map_err(message)?,
            BrowserCommand::DownloadKeep { id } => self.keep_download(&id)?,
            BrowserCommand::BookmarkToggle => self.toggle_bookmark()?,
            BrowserCommand::BookmarkIcon { id } => {
                return self.bookmark_icon(&id).map(BrowserCommandOutput::Icon);
            }
            BrowserCommand::DownloadDiscard { id } => {
                if !self.0.downloads.discard_by_id(&id) {
                    return Err(UNKNOWN_DOWNLOAD.to_owned());
                }
            }
            BrowserCommand::AgentStop => {
                let agent = self.0.agent.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = agent.stop().await;
                });
            }
        }
        self.publish();
        Ok(BrowserCommandOutput::State(self.state()))
    }

    fn webview_of(&self, id: &str) -> Result<Webview, String> {
        let label = lock(&self.0.model).label_of(id).ok_or(UNKNOWN_TAB)?;
        lock(&self.0.sites)
            .get(&label)
            .cloned()
            .ok_or_else(|| UNKNOWN_TAB.to_owned())
    }

    fn close_tab(&self, id: &str) -> Result<(), String> {
        let removed = lock(&self.0.model).close(id)?;
        self.link_closed(&removed.label);
        self.discard(&removed.label);
        Ok(())
    }

    fn close_tabs(&self, kept: &str, closing: &[String]) -> Result<(), String> {
        if self
            .active_id()
            .is_some_and(|active| closing.contains(&active))
        {
            lock(&self.0.model).switch(kept)?;
        }
        for id in closing {
            self.close_tab(id)?;
        }
        Ok(())
    }

    fn reopen_tab(&self) -> Result<(), String> {
        if !lock(&self.0.model).has_room() {
            return Err(TAB_LIMIT_REACHED.to_owned());
        }
        let closed = lock(&self.0.model).take_closed();
        if let Some(closed) = closed {
            let placement = Placement::At {
                index: closed.index,
                pinned: closed.pinned,
            };
            self.open_tab(Some(&closed.url), &placement)?;
        }
        Ok(())
    }

    fn focus_address(&self) {
        let chrome = lock(&self.0.chrome).clone();
        if let Some(chrome) = chrome {
            let _ = chrome.set_focus();
            let _ = chrome.eval(FOCUS_ADDRESS);
        }
    }

    fn focus_page(&self) {
        let blank = lock(&self.0.model)
            .active()
            .is_none_or(|tab| tab.page.url.is_empty());
        if blank {
            self.focus_address();
        } else if let Some(webview) = self.active_webview() {
            let _ = webview.set_focus();
        }
    }

    fn run_shortcut(&self, shortcut: Shortcut) {
        let command = match shortcut {
            Shortcut::FocusAddress => return self.focus_address(),
            Shortcut::NewTab => BrowserCommand::New {
                url: None,
                after: None,
            },
            Shortcut::ReopenTab => BrowserCommand::TabReopen,
            Shortcut::Bookmark => BrowserCommand::BookmarkToggle,
            Shortcut::CloseTab => {
                let Some(id) = self.active_id() else { return };
                BrowserCommand::Close { id }
            }
            Shortcut::NextTab
            | Shortcut::PreviousTab
            | Shortcut::SelectTab(_)
            | Shortcut::LastTab => {
                let target = lock(&self.0.model).shortcut_target(shortcut);
                let Some(id) = target else { return };
                BrowserCommand::Switch { id }
            }
        };
        if self.command(command).is_ok() && shortcut != Shortcut::Bookmark {
            self.focus_page();
        }
    }

    fn active_origin(&self) -> Option<String> {
        lock(&self.0.model)
            .active()
            .and_then(|tab| site_origin(&tab.page.url))
    }

    fn state(&self) -> BrowserState {
        let origin = self.active_origin();
        let mut state = lock(&self.0.model).state();
        state.agent = Box::new(self.0.agent.snapshot(origin.as_deref()));
        state.downloads = self.0.downloads.pending_view();
        if let Some(library) = self.0.library.get() {
            state.bookmarked = lock(&self.0.model)
                .active()
                .is_some_and(|tab| library.is_bookmarked(&tab.page.url));
            state.bookmarks = library.links();
        }
        state
    }

    fn agent_changed(&self, change: AgentChange) {
        let pending = self.0.agent.has_approval();
        {
            let mut model = lock(&self.0.model);
            if change == AgentChange::Started {
                model.set_agent_visible(true);
            }
            model.set_approval(pending);
        }
        self.publish();
        self.withdraw_presence();
    }

    fn withdraw_presence(&self) {
        let status = self.0.agent.snapshot(None).status;
        let active = matches!(
            status,
            BrowserAgentStatus::Running
                | BrowserAgentStatus::Approval
                | BrowserAgentStatus::Paused
                | BrowserAgentStatus::Control
        );
        let sessions = self.0.sessions.all();
        if active || sessions.is_empty() {
            return;
        }
        tauri::async_runtime::spawn(async move {
            for session in sessions {
                let _ = session.present(false).await;
            }
        });
    }

    fn studio(&self) -> Result<Window, String> {
        self.0
            .app
            .get_window(STUDIO)
            .ok_or_else(|| UNAVAILABLE.to_owned())
    }

    fn post(&self, work: Work) {
        let _ = lock(&self.0.work).send(work);
    }

    fn sink(&self, label: &str) -> site::SignalSink {
        let sender = lock(&self.0.work).clone();
        let label = label.to_owned();
        Arc::new(move |signal| {
            let _ = sender.send(Work::Signal(label.clone(), signal));
        })
    }

    fn active_webview(&self) -> Option<Webview> {
        let label = lock(&self.0.model).active()?.label.clone();
        lock(&self.0.sites).get(&label).cloned()
    }

    fn active_id(&self) -> Option<String> {
        lock(&self.0.model).active().map(|tab| tab.id.clone())
    }

    fn recorder(&self, tab_id: &str, create: bool) -> Result<Option<Arc<NetworkRecorder>>, String> {
        let label = lock(&self.0.model).label_of(tab_id).ok_or(UNKNOWN_TAB)?;
        if let Some(recorder) = lock(&self.0.recorders).get(&label) {
            return Ok(Some(Arc::clone(recorder)));
        }
        if !create {
            return Ok(None);
        }
        let webview = lock(&self.0.sites)
            .get(&label)
            .cloned()
            .ok_or(UNKNOWN_TAB)?;
        let recorder = Arc::new(NetworkRecorder::new(Arc::new(WebviewCdp::new(webview))));
        lock(&self.0.recorders).insert(label, Arc::clone(&recorder));
        Ok(Some(recorder))
    }

    fn network_log(&self, tab_id: &str) -> Result<BrowserNetworkLog, String> {
        let id = Some(tab_id.to_owned());
        Ok(self.recorder(tab_id, false)?.map_or_else(
            || NetworkLog::default().snapshot(id.clone()),
            |recorder| recorder.snapshot(id.clone()),
        ))
    }

    fn active_network_log(&self) -> BrowserNetworkLog {
        self.active_id()
            .and_then(|id| self.network_log(&id).ok())
            .unwrap_or_else(|| NetworkLog::default().snapshot(None))
    }

    fn record(&self, tab_id: &str, recording: bool) -> Result<BrowserNetworkLog, String> {
        if let Some(recorder) = self.recorder(tab_id, recording)? {
            if recording {
                recorder.start()?;
            } else {
                recorder.stop();
            }
        }
        self.network_log(tab_id)
    }

    fn clear_network(&self, tab_id: &str) -> Result<BrowserNetworkLog, String> {
        if let Some(recorder) = self.recorder(tab_id, false)? {
            recorder.clear();
        }
        self.network_log(tab_id)
    }

    fn network_detail(&self, tab_id: &str, entry_id: &str) -> Result<BrowserNetworkDetail, String> {
        self.recorder(tab_id, false)?
            .ok_or(zvs_host::browser::network::NO_NETWORK_ENTRY)?
            .detail(entry_id)
    }

    fn network_har(&self, tab_id: &str) -> Result<Value, String> {
        let details = self
            .recorder(tab_id, false)?
            .map(|recorder| recorder.export())
            .unwrap_or_default();
        Ok(har(&details, HAR_CREATOR, env!("CARGO_PKG_VERSION")))
    }

    fn save_network(&self, tab_id: &str) -> Result<BrowserNetworkSaved, String> {
        let archive = self.network_har(tab_id)?;
        let page = lock(&self.0.model)
            .active()
            .map(|tab| tab.page.url.clone())
            .unwrap_or_default();
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| i64::try_from(elapsed.as_millis()).unwrap_or(0));
        let mut dialog = self
            .0
            .app
            .dialog()
            .file()
            .set_file_name(har_file_name(&page, now))
            .add_filter(HAR_FILTER, &["har"]);
        if let Ok(window) = self.studio() {
            dialog = dialog.set_parent(&window);
        }
        let Some(path) = dialog
            .blocking_save_file()
            .and_then(|path| path.into_path().ok())
        else {
            return Ok(BrowserNetworkSaved {
                saved: false,
                file_name: None,
            });
        };
        let bytes = serde_json::to_vec_pretty(&archive).map_err(failed)?;
        std::fs::write(&path, bytes).map_err(failed)?;
        Ok(BrowserNetworkSaved {
            saved: true,
            file_name: path
                .file_name()
                .map(|name| name.to_string_lossy().into_owned()),
        })
    }

    fn any_site(&self) -> Option<Webview> {
        self.active_webview()
            .or_else(|| lock(&self.0.sites).values().next().cloned())
    }

    fn hook(&self, window: &Window) {
        if self.0.hooked.swap(true, Ordering::SeqCst) {
            return;
        }
        let sender = lock(&self.0.work).clone();
        window.on_window_event(move |event| match event {
            WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                let _ = sender.send(Work::Layout);
            }
            WindowEvent::Destroyed => {
                let _ = sender.send(Work::Closed);
            }
            _ => {}
        });
    }

    fn ensure_chrome(&self) -> Result<(), String> {
        if lock(&self.0.chrome).is_some() {
            return Ok(());
        }
        let window = self.studio()?;
        self.hook(&window);
        let origin = app_origin(&self.0.app, false);
        let publisher = Arc::downgrade(&self.0);
        let mut builder = WebviewBuilder::new(BROWSER_UI, WebviewUrl::App(CHROME_PAGE.into()))
            .transparent(cfg!(windows))
            .devtools(cfg!(debug_assertions))
            .on_navigation(move |url| {
                origin
                    .as_ref()
                    .is_some_and(|origin| same_origin(url, origin))
            })
            .on_new_window(|_, _| NewWindowResponse::Deny)
            .on_download(|_, _| false)
            .on_permission_request(|_, _| PermissionResponse::Deny)
            .on_page_load(move |chrome, payload| {
                if let Some(inner) = publisher.upgrade() {
                    if payload.event() == PageLoadEvent::Finished {
                        let display = lock(&inner.model).chrome_display();
                        apply_chrome_display(&chrome, display);
                    }
                    BrowserWorkspace(inner, None).post(Work::Layout);
                }
            });
        if let Some(args) = crate::e2e::browser_args() {
            builder = builder.additional_browser_args(&args);
        }
        if let Some(dir) = crate::window::shell_profile() {
            builder = builder.data_directory(dir);
        }
        let chrome = window
            .add_child(
                builder,
                LogicalPosition::new(0.0, 0.0),
                LogicalSize::new(1.0, 1.0),
            )
            .map_err(failed)?;
        let _ = chrome.set_zoom(lock(&self.0.model).zoom());
        *lock(&self.0.chrome) = Some(chrome);
        Ok(())
    }

    fn next_label(&self) -> String {
        format!(
            "{SITE_PREFIX}{}",
            self.0.labels.fetch_add(1, Ordering::Relaxed)
        )
    }

    fn site_builder(&self, label: &str) -> WebviewBuilder<tauri::Wry> {
        let opener = Arc::downgrade(&self.0);
        let downloads = Arc::clone(&self.0.downloads);
        let owner = label.to_owned();
        WebviewBuilder::new(label, blank())
            .data_directory(self.0.profile.clone())
            .browser_extensions_enabled(true)
            .devtools(cfg!(debug_assertions))
            .on_navigation(|url| site::allowed_main(url.as_str()))
            .on_download(move |_, event| match event {
                DownloadEvent::Requested { url, destination } => {
                    downloads.requested(&owner, url.as_str(), destination)
                }
                DownloadEvent::Finished { path, success, .. } => {
                    downloads.finished(&owner, path.as_deref(), success);
                    false
                }
                _ => false,
            })
            .on_permission_request(|_, _| PermissionResponse::Deny)
            .on_new_window(move |url, features| {
                opener
                    .upgrade()
                    .and_then(|inner| BrowserWorkspace(inner, None).adopt_popup(&url, &features))
                    .unwrap_or(NewWindowResponse::Deny)
            })
    }

    fn harden(&self, webview: &Webview, label: &str) -> Result<(), String> {
        let sink = self.sink(label);
        let tokens = self.0.tokens.clone();
        let sightings: site::SightingSink = Arc::new(move |sighting| {
            tokens.observe(&sighting);
        });
        let autofill = *lock(&self.0.autofill);
        let extensions = if self.0.extensions_synced.swap(true, Ordering::SeqCst) {
            None
        } else {
            lock(&self.0.extensions).clone()
        };
        webview
            .with_webview(move |platform| {
                let _ = site::strip_host_bridge(&platform);
                let _ = site::observe_site(&platform, Arc::clone(&sink));
                let _ = site::observe_tab(&platform, sink);
                let _ = site::observe_bearer(&platform, &request_filters(), sightings);
                if let Some((passwords, forms)) = autofill {
                    let _ = site::set_autofill(&platform, passwords, forms);
                }
                if let Some(folders) = extensions {
                    site::sync_extensions(&platform, folders);
                }
            })
            .map_err(failed)
    }

    fn link_closed(&self, label: &str) {
        let url = lock(&self.0.links).closed(label);
        if let Some(url) = url {
            self.0
                .lifecycle
                .emit(&BrowserLifecycleEvent::LinkTabClosed { url });
        }
    }

    fn open_tab(&self, url: Option<&str>, placement: &Placement) -> Result<String, String> {
        let destination = match url {
            Some(url) => Some(Url::parse(&navigation_url(url)?).map_err(failed)?),
            None => None,
        };
        if !lock(&self.0.model).has_room() {
            return Err(TAB_LIMIT_REACHED.to_owned());
        }
        let window = self.studio()?;
        let label = self.next_label();
        let webview = window
            .add_child(
                self.site_builder(&label),
                LogicalPosition::new(0.0, 0.0),
                LogicalSize::new(1.0, 1.0),
            )
            .map_err(failed)?;
        let _ = webview.hide();
        self.harden(&webview, &label)?;
        let opened =
            lock(&self.0.model).open_at(Tab::new(new_id().to_string(), label.clone()), placement);
        if let Err(error) = opened {
            let _ = webview.close();
            return Err(error.to_owned());
        }
        lock(&self.0.sites).insert(label.clone(), webview.clone());
        if let Some(destination) = destination {
            webview.navigate(destination).map_err(failed)?;
        }
        self.publish();
        Ok(label)
    }

    fn adopt_popup(
        &self,
        url: &Url,
        features: &NewWindowFeatures,
    ) -> Option<NewWindowResponse<tauri::Wry>> {
        if !site::allowed_main(url.as_str()) || !lock(&self.0.model).has_room() {
            return None;
        }
        let label = self.next_label();
        let host = WindowBuilder::new(&self.0.app, &label)
            .visible(false)
            .build()
            .ok()?;
        let builder = self
            .site_builder(&label)
            .with_environment(features.opener().environment.clone());
        let Ok(webview) = host.add_child(
            builder,
            LogicalPosition::new(0.0, 0.0),
            LogicalSize::new(1.0, 1.0),
        ) else {
            let _ = host.destroy();
            return None;
        };
        let window = self
            .harden(&webview, &label)
            .ok()
            .and_then(|()| self.0.app.get_webview_window(&label));
        let opened = window.is_some()
            && lock(&self.0.model)
                .open(Tab::new(new_id().to_string(), label.clone()))
                .is_ok();
        let Some(window) = window.filter(|_| opened) else {
            let _ = webview.close();
            let _ = host.destroy();
            return None;
        };
        lock(&self.0.sites).insert(label.clone(), webview);
        self.post(Work::Adopt(label));
        Some(NewWindowResponse::Create { window })
    }

    fn adopt(&self, label: &str) {
        let Some(webview) = lock(&self.0.sites).get(label).cloned() else {
            return;
        };
        if let Ok(window) = self.studio() {
            let _ = webview.reparent(&window);
            let _ = webview.set_auto_resize(false);
            let _ = webview.hide();
        }
        if let Some(host) = self.0.app.get_window(label)
            && host.label() != STUDIO
        {
            let _ = host.destroy();
        }
        self.publish();
    }

    fn discard(&self, label: &str) {
        if lock(&self.0.shown).as_deref() == Some(label) {
            *lock(&self.0.shown) = None;
        }
        lock(&self.0.recorders).remove(label);
        self.0.sessions.detach(label);
        self.0.downloads.disarm(label);
        lock(&self.0.agent_tabs).remove(label);
        let removed = lock(&self.0.sites).remove(label);
        if let Some(webview) = removed {
            let _ = webview.close();
        }
    }

    fn refill(&self) -> Result<(), String> {
        if lock(&self.0.model).is_empty() && lock(&self.0.chrome).is_some() {
            self.open_tab(None, &Placement::End)?;
        }
        Ok(())
    }

    fn close_label(&self, label: &str) {
        if lock(&self.0.model).forget(label).is_none() {
            return;
        }
        self.link_closed(label);
        self.discard(label);
        let _ = self.refill();
        self.publish();
    }

    fn signal(&self, label: &str, signal: PageSignal) {
        if signal == PageSignal::Crashed {
            self.link_closed(label);
        }
        if signal == PageSignal::CloseRequested {
            self.close_label(label);
        } else if let PageSignal::Shortcut(shortcut) = signal {
            self.run_shortcut(shortcut);
        } else {
            let settled = matches!(signal, PageSignal::Finished(None) | PageSignal::Snapshot(_));
            let changed = lock(&self.0.model).apply(label, signal);
            if settled {
                self.remember(label);
            }
            if changed {
                self.publish();
            }
        }
    }

    fn remember(&self, label: &str) {
        let Some(library) = self.0.library.get() else {
            return;
        };
        let page = lock(&self.0.model).loaded_page(label);
        if let Some(page) = page {
            let _ = library.visit(&page.url, &page.title);
        }
    }

    fn layout(&self) {
        let Some(chrome) = lock(&self.0.chrome).clone() else {
            return;
        };
        let Ok(window) = self.studio() else {
            return;
        };
        let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else {
            return;
        };
        let size = size.to_logical::<f64>(scale);
        let (layout, radius, compact) = {
            let model = lock(&self.0.model);
            (
                model.layout(size.width, size.height),
                CHROME_RADIUS * model.zoom(),
                model.chrome_display().0,
            )
        };
        let mut holes: Vec<_> = layout
            .studio_overlays
            .iter()
            .map(|&rect| (rect, 0.0))
            .collect();
        let mut frame = layout.chrome;
        if compact {
            // The dock meets the chat divider on the left. Only its outer edge is rounded.
            frame.x -= radius;
            frame.width += radius;
        }
        if layout.visible {
            let _ = chrome.set_bounds(logical(layout.chrome));
            clip_browser_frame(&chrome, layout.chrome, (frame, radius), &holes, scale);
            let _ = chrome.show();
        } else {
            let _ = chrome.hide();
        }
        let next = layout.site.as_ref().map(|(label, _)| label.clone());
        let previous = std::mem::replace(&mut *lock(&self.0.shown), next.clone());
        let stale = previous
            .filter(|previous| Some(previous) != next.as_ref())
            .and_then(|previous| lock(&self.0.sites).get(&previous).cloned());
        if let Some(webview) = stale {
            let _ = webview.hide();
        }
        let target = layout.site.and_then(|(label, rect)| {
            lock(&self.0.sites)
                .get(&label)
                .cloned()
                .map(|webview| (webview, rect))
        });
        if let Some((webview, rect)) = target {
            let _ = webview.set_bounds(logical(rect));
            if let Some(rect) = layout.overlay {
                holes.push((rect, OVERLAY_RADIUS * lock(&self.0.model).zoom()));
            }
            clip_browser_frame(&webview, rect, (frame, radius), &holes, scale);
            let _ = webview.show();
        }
    }

    fn publish(&self) {
        self.layout();
        let state = self.state();
        lock(&self.0.subscribers).retain(|channel| channel.send(state.clone()).is_ok());
    }

    fn closed(&self) {
        self.0
            .lifecycle
            .emit(&BrowserLifecycleEvent::WorkspaceClosed);
        lock(&self.0.links).clear();
        lock(&self.0.model).clear();
        lock(&self.0.recorders).clear();
        self.0.sessions.clear();
        lock(&self.0.sites).clear();
        lock(&self.0.subscribers).clear();
        *lock(&self.0.chrome) = None;
        *lock(&self.0.shown) = None;
        self.0.hooked.store(false, Ordering::SeqCst);
    }

    fn cookies(&self) -> Result<Vec<BrowserCookie>, String> {
        let webview = self.any_site().ok_or(NO_ACTIVE_TAB)?;
        let (reply, answer) = mpsc::channel();
        webview
            .with_webview(move |platform| {
                site::list_cookies(
                    &platform,
                    Box::new(move |result| {
                        let _ = reply.send(result);
                    }),
                );
            })
            .map_err(failed)?;
        let mut cookies: Vec<BrowserCookie> = answer
            .recv()
            .map_err(failed)??
            .iter()
            .map(CookieMeta::dto)
            .collect();
        cookies.sort_by(|a, b| (&a.domain, &a.name, &a.path).cmp(&(&b.domain, &b.name, &b.path)));
        Ok(cookies)
    }

    fn remove_cookies(&self, filter: site::CookieFilter) -> Result<(), String> {
        let webview = self.any_site().ok_or(NO_ACTIVE_TAB)?;
        let (reply, answer) = mpsc::channel();
        webview
            .with_webview(move |platform| {
                site::delete_cookies(
                    &platform,
                    filter,
                    Box::new(move |result| {
                        let _ = reply.send(result);
                    }),
                );
            })
            .map_err(failed)?;
        let removed = answer.recv().map_err(failed)??;
        for domain in cleared_domains(&removed) {
            self.0
                .lifecycle
                .emit(&BrowserLifecycleEvent::CookiesCleared { domain });
        }
        Ok(())
    }
}

async fn off_thread<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(failed)?
}

#[async_trait]
impl NetworkCapture for BrowserWorkspace {
    async fn start(&self, tab_id: Option<String>) -> Result<BrowserNetworkLog, String> {
        let workspace = self.clone();
        off_thread(move || {
            let id = tab_id
                .or_else(|| workspace.active_id())
                .ok_or(NO_ACTIVE_TAB)?;
            workspace.record(&id, true)
        })
        .await
    }

    async fn stop(&self, tab_id: String) -> Result<BrowserNetworkLog, String> {
        let workspace = self.clone();
        off_thread(move || workspace.record(&tab_id, false)).await
    }

    async fn clear(&self, tab_id: String) -> Result<BrowserNetworkLog, String> {
        let workspace = self.clone();
        off_thread(move || workspace.clear_network(&tab_id)).await
    }

    async fn log(&self, tab_id: String) -> Result<BrowserNetworkLog, String> {
        let workspace = self.clone();
        off_thread(move || workspace.network_log(&tab_id)).await
    }

    async fn detail(
        &self,
        tab_id: String,
        entry_id: String,
    ) -> Result<BrowserNetworkDetail, String> {
        let workspace = self.clone();
        off_thread(move || workspace.network_detail(&tab_id, &entry_id)).await
    }

    async fn har(&self, tab_id: String) -> Result<Value, String> {
        let workspace = self.clone();
        off_thread(move || workspace.network_har(&tab_id)).await
    }
}

impl BrowserWorkspace {
    fn active_label(&self) -> Option<String> {
        lock(&self.0.model).active().map(|tab| tab.label.clone())
    }

    fn session(&self) -> Result<(String, Arc<Session>), AppError> {
        if let Some(tab) = &self.1 {
            return Ok((tab.label.clone(), tab.session.clone()));
        }
        let label = self
            .active_label()
            .ok_or_else(|| conflict(NO_BROWSER_TAB))?;
        let session = self.session_for(&label)?;
        Ok((label, session))
    }

    fn session_for(&self, label: &str) -> Result<Arc<Session>, AppError> {
        let webview = lock(&self.0.sites)
            .get(label)
            .cloned()
            .ok_or_else(|| conflict(NO_BROWSER_TAB))?;
        Ok(self
            .0
            .sessions
            .open(label, || WebviewCdp::client(webview, DEFAULT_CALL_TIMEOUT)))
    }

    async fn engaged(&self) -> Result<(String, Arc<Session>), AppError> {
        let (label, session) = self.session()?;
        if self.active_label().as_deref() != Some(label.as_str()) {
            return Err(conflict(BROWSER_TARGET_CHANGED));
        }
        for other in self.0.sessions.all() {
            if !Arc::ptr_eq(&other, &session) {
                let _ = other.present(false).await;
            }
        }
        let _ = session.present(true).await;
        self.verify().await?;
        if self.active_label().as_deref() != Some(label.as_str()) {
            return Err(conflict(BROWSER_TARGET_CHANGED));
        }
        Ok((label, session))
    }
}

#[async_trait]
impl AutomationPort for BrowserWorkspace {
    async fn bind(
        self: Arc<Self>,
        tab_id: Option<&str>,
        allow_empty: bool,
    ) -> Result<SharedAutomation, AppError> {
        let target = {
            let model = lock(&self.0.model);
            if let Some(id) = tab_id {
                let label = model.label_of(id).ok_or_else(|| conflict(UNKNOWN_TAB))?;
                Some((id.to_owned(), label))
            } else {
                model
                    .active()
                    .map(|tab| (tab.id.clone(), tab.label.clone()))
            }
        };
        let Some((id, label)) = target else {
            return if allow_empty {
                Ok(self)
            } else {
                Err(conflict(NO_BROWSER_TAB))
            };
        };
        let session = self.session_for(&label)?;
        let document = session.document().await?;
        let (back, forward) = if allow_empty {
            session.neighbours().await?
        } else {
            (None, None)
        };
        Ok(Arc::new(Self(
            self.0.clone(),
            Some(Arc::new(PinnedTab {
                id,
                label,
                session,
                document,
                back,
                forward,
            })),
        )))
    }

    async fn verify(&self) -> Result<(), AppError> {
        if let Some(tab) = &self.1
            && tab.document != tab.session.document().await?
        {
            return Err(conflict(BROWSER_TARGET_CHANGED));
        }
        Ok(())
    }

    fn document_key(&self) -> Option<(String, String)> {
        self.1
            .as_ref()
            .map(|tab| (tab.id.clone(), tab.document.loader_id.clone()))
    }

    async fn observe_location(&self, require_load: bool) -> Result<Option<PageState>, AppError> {
        let tab = self.1.as_ref().ok_or_else(|| conflict(NO_BROWSER_TAB))?;
        let origin = self
            .origin()
            .ok_or_else(|| conflict(BROWSER_TARGET_CHANGED))?;
        let document = tab.session.document().await?;
        if site_origin(&document.url).as_deref() != Some(&origin) {
            return Err(conflict(BROWSER_TARGET_CHANGED));
        }
        let ready = !require_load || tab.session.loaded(&document).await?;
        let page = tab.session.page().await?;
        if self.active_label().as_deref() != Some(&tab.label)
            || site_origin(&page.url).as_deref() != Some(&origin)
        {
            return Err(conflict(BROWSER_TARGET_CHANGED));
        }
        Ok((ready && document == tab.session.document().await?).then_some(page))
    }

    fn tabs(&self) -> Vec<OpenTab> {
        let state = lock(&self.0.model).state();
        state
            .tabs
            .into_iter()
            .filter_map(|tab| {
                let origin = site_origin(&tab.url);
                if origin.is_none() && !tab.url.is_empty() {
                    return None;
                }
                Some(OpenTab {
                    active: state.active_id.as_deref() == Some(tab.id.as_str()),
                    id: tab.id,
                    title: tab.title,
                    origin,
                })
            })
            .collect()
    }

    async fn select_tab(&self) -> Result<PageState, AppError> {
        let tab = self.1.as_ref().ok_or_else(|| conflict(NO_BROWSER_TAB))?;
        let workspace = self.clone();
        let id = tab.id.clone();
        off_thread(move || workspace.command(BrowserCommand::Switch { id }).map(drop))
            .await
            .map_err(|_| conflict(UNKNOWN_TAB))?;
        tab.session.page().await
    }

    fn target(&self, handle: &str) -> Option<ElementTarget> {
        if let Some(tab) = &self.1 {
            return tab.session.target(handle, Some(&tab.document));
        }
        let label = self.active_label()?;
        self.0.sessions.get(&label)?.target(handle, None)
    }

    fn origin(&self) -> Option<String> {
        self.1.as_ref().map_or_else(
            || self.active_origin(),
            |tab| site_origin(&tab.document.url),
        )
    }

    async fn highlight(&self, handle: Option<&str>) -> Result<(), AppError> {
        let (_, session) = self.session()?;
        session.highlight(handle).await
    }

    fn history_url(&self, step: HistoryStep) -> Option<String> {
        let tab = self.1.as_ref()?;
        match step {
            HistoryStep::Back => tab.back.clone(),
            HistoryStep::Forward => tab.forward.clone(),
        }
    }

    async fn travel(&self, step: HistoryStep) -> Result<PageState, AppError> {
        let expected = self.history_url(step).ok_or_else(|| conflict(NO_HISTORY))?;
        let (_, session) = self.engaged().await?;
        session.travel(step, &expected).await
    }

    async fn close_tab(&self) -> Result<(), AppError> {
        let tab = self.1.as_ref().ok_or_else(|| conflict(NO_BROWSER_TAB))?;
        if !lock(&self.0.agent_tabs).contains(&tab.label) {
            return Err(refused(NOT_AGENT_TAB));
        }
        let workspace = self.clone();
        let id = tab.id.clone();
        off_thread(move || workspace.command(BrowserCommand::Close { id }).map(drop))
            .await
            .map_err(|_| conflict(UNKNOWN_TAB))
    }

    async fn settle(&self) {
        if let Some(tab) = &self.1 {
            tab.session.settle().await;
        }
    }

    async fn navigate(&self, url: &str, new_tab: bool) -> Result<PageState, AppError> {
        if new_tab {
            let workspace = self.clone();
            let label = off_thread(move || {
                let _creating = lock(&workspace.0.creating);
                workspace.ensure_chrome()?;
                let label = workspace.open_tab(None, &Placement::End)?;
                lock(&workspace.0.agent_tabs).insert(label.clone());
                Ok(label)
            })
            .await
            .map_err(|reason| conflict(&reason))?;
            let opened = Self(self.0.clone(), None);
            let (active, session) = opened.engaged().await?;
            if active != label {
                return Err(conflict(BROWSER_TARGET_CHANGED));
            }
            return session.navigate(url).await;
        }
        if self.1.is_none() && self.active_label().is_none() {
            let workspace = self.clone();
            off_thread(move || workspace.ensure_tab())
                .await
                .map_err(|reason| conflict(NO_BROWSER_TAB).with_detail("reason", reason))?;
        }
        let (_, session) = self.engaged().await?;
        session.navigate(url).await
    }

    async fn read_page(&self, from_line: usize) -> Result<PageSnapshot, AppError> {
        let (_, session) = self.engaged().await?;
        session.read_page(from_line).await
    }

    async fn scroll(
        &self,
        direction: zvs_host::browser::automation::ScrollDirection,
    ) -> Result<(), AppError> {
        let tab = self.1.as_ref().ok_or_else(|| conflict(NO_BROWSER_TAB))?;
        let (_, session) = self.engaged().await?;
        session.scroll(direction, &tab.document).await
    }

    async fn screenshot(&self) -> Result<PageScreenshot, AppError> {
        let (_, session) = self.engaged().await?;
        session.screenshot().await
    }

    async fn find(&self, query: &str, role: Option<&str>) -> Result<PageMatches, AppError> {
        let (_, session) = self.engaged().await?;
        session.find(query, role).await
    }

    async fn click(&self, handle: &str, gesture: ClickGesture) -> Result<PageState, AppError> {
        let (_, session) = self.engaged().await?;
        session.click(handle, gesture).await
    }

    async fn press_key(
        &self,
        handle: &str,
        key: PageKey,
        count: u8,
    ) -> Result<PageState, AppError> {
        let (_, session) = self.engaged().await?;
        session.press_key(handle, key, count).await
    }

    async fn select(&self, handle: &str, options: &[String]) -> Result<PageState, AppError> {
        let (_, session) = self.engaged().await?;
        session.select(handle, options).await
    }

    async fn type_text(
        &self,
        handle: &str,
        text: &str,
        replace: bool,
    ) -> Result<PageState, AppError> {
        let (_, session) = self.engaged().await?;
        session.type_text(handle, text, replace).await
    }

    async fn submit(&self, handle: &str, press_enter: bool) -> Result<PageState, AppError> {
        let (_, session) = self.engaged().await?;
        session.submit(handle, press_enter).await
    }

    async fn download(
        &self,
        handle: &str,
        cancel: &CancellationToken,
    ) -> Result<DownloadedFile, AppError> {
        let (label, session) = self.engaged().await?;
        session
            .download(handle, &self.0.downloads, &label, cancel)
            .await
    }
}

pub fn har_file_name(page: &str, now: i64) -> String {
    let host = Url::parse(page)
        .ok()
        .and_then(|url| url.host_str().map(str::to_owned))
        .map(|host| {
            host.chars()
                .map(|char| {
                    if char.is_ascii_alphanumeric() || char == '.' || char == '-' {
                        char
                    } else {
                        '-'
                    }
                })
                .collect::<String>()
        })
        .filter(|host| !host.is_empty())
        .unwrap_or_else(|| HAR_FALLBACK_NAME.to_owned());
    format!("{host}_{}.har", utc_stamp(now))
}

fn run(inner: &Weak<Inner>, receiver: &Receiver<Work>) {
    while let Ok(work) = receiver.recv() {
        let Some(inner) = inner.upgrade() else {
            return;
        };
        let workspace = BrowserWorkspace(inner, None);
        match work {
            Work::Signal(label, signal) => workspace.signal(&label, signal),
            Work::Adopt(label) => workspace.adopt(&label),
            Work::Layout => workspace.layout(),
            Work::Publish => workspace.publish(),
            Work::Agent(change) => workspace.agent_changed(change),
            Work::Downloads => workspace.downloads_changed(),
            Work::Closed => workspace.closed(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_har_file_is_named_after_the_page_host_and_the_utc_time() {
        assert_eq!(
            har_file_name("https://chat.qwen.ai/c/1", 1_700_000_000_000),
            "chat.qwen.ai_2023-11-14T22-13-20.har"
        );
        assert_eq!(
            har_file_name("http://[::1]:8080/", 1_700_000_000_000),
            "---1-_2023-11-14T22-13-20.har"
        );
        assert_eq!(
            har_file_name("", 1_700_000_000_000),
            "network_2023-11-14T22-13-20.har"
        );
    }
}
