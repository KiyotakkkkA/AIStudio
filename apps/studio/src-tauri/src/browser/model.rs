use std::collections::HashMap;

use zvs_contract::{
    BrowserAppearance, BrowserArea, BrowserBounds, BrowserSecurity, BrowserState, BrowserTab,
    BrowserTheme, BrowserZoomStep,
};
use zvs_host::browser::{
    AGENT_PANEL_WIDTH, APPROVAL_HEIGHT, CHROME_HEIGHT, NAVIGATION_BLOCKED, TAB_LIMIT,
    devtools_height,
};
use zvs_host::platform::theme::PaletteMode;

pub const NEW_TAB_TITLE: &str = "Новая вкладка";
pub const PROCESS_GONE: &str = "Процесс страницы остановлен. Требуется перезагрузка страницы.";
pub const LOAD_FAILED: &str = "Не удалось загрузить страницу";
pub const FORM_RESUBMISSION: &str = "Для загрузки страницы требуется повторная отправка формы";
pub const TAB_LIMIT_REACHED: &str = "Достигнут лимит открытых вкладок: 30";
pub const UNKNOWN_TAB: &str = "Вкладка не найдена";
pub const INVALID_ORDER: &str = "Некорректный порядок вкладок";
pub const NO_ACTIVE_TAB: &str = "Нет активной вкладки";

const BLANK: &str = "about:blank";
const COMPACT_CHROME_HEIGHT: f64 = 84.0;
const CLOSED_TABS_KEPT: usize = 25;
const DEFAULT_ZOOM: u16 = 100;
const ZOOM_STEPS: [u16; 17] = [
    25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500,
];

pub fn next_zoom(current: u16, step: BrowserZoomStep) -> u16 {
    match step {
        BrowserZoomStep::In => ZOOM_STEPS
            .into_iter()
            .find(|zoom| *zoom > current)
            .unwrap_or(current),
        BrowserZoomStep::Out => ZOOM_STEPS
            .into_iter()
            .rfind(|zoom| *zoom < current)
            .unwrap_or(current),
        BrowserZoomStep::Reset => DEFAULT_ZOOM,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shortcut {
    NewTab,
    CloseTab,
    ReopenTab,
    NextTab,
    PreviousTab,
    SelectTab(usize),
    LastTab,
    FocusAddress,
    Bookmark,
}

const VK_TAB: u32 = 0x09;
const VK_PAGE_UP: u32 = 0x21;
const VK_PAGE_DOWN: u32 = 0x22;
const VK_1: u32 = 0x31;
const VK_8: u32 = 0x38;
const VK_9: u32 = 0x39;
const VK_D: u32 = 0x44;
const VK_L: u32 = 0x4C;
const VK_T: u32 = 0x54;
const VK_W: u32 = 0x57;
const VK_F4: u32 = 0x73;
const VK_F6: u32 = 0x75;

pub fn shortcut(key: u32, ctrl: bool, shift: bool, alt: bool) -> Option<Shortcut> {
    match (ctrl, shift, alt, key) {
        (true, false, false, VK_T) => Some(Shortcut::NewTab),
        (true, false, false, VK_W | VK_F4) => Some(Shortcut::CloseTab),
        (true, true, false, VK_T) => Some(Shortcut::ReopenTab),
        (true, false, false, VK_TAB | VK_PAGE_DOWN) => Some(Shortcut::NextTab),
        (true, true, false, VK_TAB) | (true, false, false, VK_PAGE_UP) => {
            Some(Shortcut::PreviousTab)
        }
        (true, false, false, VK_1..=VK_8) => {
            usize::try_from(key - VK_1).ok().map(Shortcut::SelectTab)
        }
        (true, false, false, VK_9) => Some(Shortcut::LastTab),
        (true, false, false, VK_L) | (false, false, true, VK_D) | (false, false, false, VK_F6) => {
            Some(Shortcut::FocusAddress)
        }
        (true, false, false, VK_D) => Some(Shortcut::Bookmark),
        _ => None,
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PageSnapshot {
    pub url: String,
    pub title: String,
    pub can_go_back: bool,
    pub can_go_forward: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoadFailure {
    Aborted,
    CacheMiss,
    Other(i32),
}

pub fn load_error(failure: LoadFailure) -> Option<String> {
    match failure {
        LoadFailure::Aborted => None,
        LoadFailure::CacheMiss => Some(FORM_RESUBMISSION.to_owned()),
        LoadFailure::Other(code) => Some(format!("{LOAD_FAILED} ({code})")),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PageSignal {
    Started,
    Snapshot(PageSnapshot),
    Finished(Option<LoadFailure>),
    Interactive,
    Blocked,
    Crashed,
    CloseRequested,
    Zoomed(u16),
    Audio { muted: bool, audible: bool },
    Icon(Option<Vec<u8>>),
    Shortcut(Shortcut),
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum Placement {
    #[default]
    End,
    After(String),
    At {
        index: usize,
        pinned: bool,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ClosedTab {
    pub url: String,
    pub index: usize,
    pub pinned: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tab {
    pub id: String,
    pub label: String,
    pub page: PageSnapshot,
    pub loading: bool,
    pub error: Option<String>,
    pub pinned: bool,
    pub muted: bool,
    pub audible: bool,
    pub zoom: u16,
    icon: Option<Vec<u8>>,
    icon_revision: u64,
}

impl Tab {
    pub fn new(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            page: PageSnapshot::default(),
            loading: false,
            error: None,
            pinned: false,
            muted: false,
            audible: false,
            zoom: DEFAULT_ZOOM,
            icon: None,
            icon_revision: 0,
        }
    }

    fn state(&self) -> BrowserTab {
        let url = self.page.url.clone();
        let security = if self.error.is_some() {
            BrowserSecurity::Error
        } else if self.loading {
            BrowserSecurity::None
        } else if url.starts_with("https:") {
            BrowserSecurity::Https
        } else if url.starts_with("http:") {
            BrowserSecurity::Http
        } else {
            BrowserSecurity::None
        };
        BrowserTab {
            id: self.id.clone(),
            title: if self.page.title.is_empty() {
                NEW_TAB_TITLE.to_owned()
            } else {
                self.page.title.clone()
            },
            url,
            loading: self.loading,
            can_go_back: self.page.can_go_back,
            can_go_forward: self.page.can_go_forward,
            security,
            pinned: self.pinned,
            muted: self.muted,
            audible: self.audible,
            zoom: self.zoom,
            icon_revision: if self.icon.is_some() {
                self.icon_revision
            } else {
                0
            },
            error: self.error.clone(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Layout {
    pub visible: bool,
    pub chrome: Rect,
    pub site: Option<(String, Rect)>,
    pub overlay: Option<Rect>,
    pub studio_overlays: Vec<Rect>,
}

#[derive(Debug, Default)]
pub struct Model {
    tabs: Vec<Tab>,
    active: Option<String>,
    sites_visible: bool,
    devtools_visible: bool,
    agent_visible: bool,
    approval: bool,
    download_bar: bool,
    visible: bool,
    bounds: BrowserBounds,
    zoom: Option<f64>,
    appearance: BrowserAppearance,
    full_url: bool,
    closed: Vec<ClosedTab>,
    overlay: Option<BrowserArea>,
}

impl Model {
    pub const fn set_overlay(&mut self, area: Option<BrowserArea>) {
        self.overlay = area;
    }

    fn pinned_count(&self) -> usize {
        self.tabs.iter().filter(|tab| tab.pinned).count()
    }

    fn index_of(&self, id: &str) -> Result<usize, &'static str> {
        self.tabs
            .iter()
            .position(|tab| tab.id == id)
            .ok_or(UNKNOWN_TAB)
    }

    pub fn url_of(&self, id: &str) -> Result<String, &'static str> {
        self.index_of(id)
            .map(|index| self.tabs[index].page.url.clone())
    }

    pub fn icon_of(&self, id: &str) -> Option<Vec<u8>> {
        self.tabs.iter().find(|tab| tab.id == id)?.icon.clone()
    }

    pub fn pin(&mut self, id: &str, pinned: bool) -> Result<(), &'static str> {
        let index = self.index_of(id)?;
        if self.tabs[index].pinned == pinned {
            return Ok(());
        }
        let mut tab = self.tabs.remove(index);
        tab.pinned = pinned;
        let target = self.pinned_count();
        self.tabs.insert(target, tab);
        Ok(())
    }

    pub fn others(&self, id: &str) -> Result<Vec<String>, &'static str> {
        self.index_of(id)?;
        Ok(self
            .tabs
            .iter()
            .filter(|tab| tab.id != id && !tab.pinned)
            .map(|tab| tab.id.clone())
            .collect())
    }

    pub fn right_of(&self, id: &str) -> Result<Vec<String>, &'static str> {
        let index = self.index_of(id)?;
        Ok(self.tabs[index + 1..]
            .iter()
            .filter(|tab| !tab.pinned)
            .map(|tab| tab.id.clone())
            .collect())
    }

    pub fn take_closed(&mut self) -> Option<ClosedTab> {
        self.closed.pop()
    }

    pub fn forget_closed(&mut self) {
        self.closed.clear();
    }

    pub fn shortcut_target(&self, shortcut: Shortcut) -> Option<String> {
        let count = self.tabs.len();
        let active = self.index_of(self.active.as_deref()?).ok()?;
        let index = match shortcut {
            Shortcut::NextTab => (active + 1) % count,
            Shortcut::PreviousTab => (active + count - 1) % count,
            Shortcut::SelectTab(index) => index,
            Shortcut::LastTab => count - 1,
            _ => return None,
        };
        self.tabs.get(index).map(|tab| tab.id.clone())
    }

    pub fn set_full_url(&mut self, full_url: bool) -> bool {
        let changed = self.full_url != full_url;
        self.full_url = full_url;
        changed
    }

    pub fn set_theme(&mut self, theme: BrowserTheme) -> bool {
        let changed = self.appearance.theme != theme;
        self.appearance.theme = theme;
        changed
    }

    pub fn set_palette(&mut self, mode: PaletteMode, id: &str) -> bool {
        let slot = match mode {
            PaletteMode::Dark => &mut self.appearance.dark_palette,
            PaletteMode::Light => &mut self.appearance.light_palette,
        };
        if slot == id {
            return false;
        }
        id.clone_into(slot);
        true
    }

    pub fn set_zoom(&mut self, factor: f64) -> bool {
        let next = (factor.is_finite() && factor > 0.0).then_some(factor);
        let changed = next != self.zoom;
        self.zoom = next;
        changed
    }

    pub fn zoom(&self) -> f64 {
        self.zoom.unwrap_or(1.0)
    }

    pub fn mount(&mut self, bounds: BrowserBounds) -> bool {
        let display_changed = self.chrome_display() != (bounds.compact, bounds.background_blur);
        self.bounds = bounds;
        self.visible = true;
        display_changed
    }

    pub fn chrome_display(&self) -> (bool, bool) {
        (self.bounds.compact, self.bounds.background_blur)
    }

    pub const fn hide(&mut self) {
        self.visible = false;
    }

    pub fn has_room(&self) -> bool {
        self.tabs.len() < TAB_LIMIT
    }

    pub fn open(&mut self, tab: Tab) -> Result<(), &'static str> {
        self.open_at(tab, &Placement::End)
    }

    pub fn open_at(&mut self, mut tab: Tab, placement: &Placement) -> Result<(), &'static str> {
        if !self.has_room() {
            return Err(TAB_LIMIT_REACHED);
        }
        let pinned = self.pinned_count();
        let index = match placement {
            Placement::End => self.tabs.len(),
            Placement::After(id) => self
                .index_of(id)
                .map_or(self.tabs.len(), |index| (index + 1).max(pinned)),
            Placement::At {
                index,
                pinned: true,
            } => {
                tab.pinned = true;
                (*index).min(pinned)
            }
            Placement::At {
                index,
                pinned: false,
            } => (*index).clamp(pinned, self.tabs.len()),
        };
        self.active = Some(tab.id.clone());
        self.sites_visible = false;
        self.tabs.insert(index, tab);
        Ok(())
    }

    pub fn loaded_page(&self, label: &str) -> Option<PageSnapshot> {
        self.tabs
            .iter()
            .find(|tab| tab.label == label && !tab.loading && tab.error.is_none())
            .map(|tab| tab.page.clone())
    }

    pub fn active(&self) -> Option<&Tab> {
        let active = self.active.as_deref()?;
        self.tabs.iter().find(|tab| tab.id == active)
    }

    pub fn switch(&mut self, id: &str) -> Result<(), &'static str> {
        if !self.tabs.iter().any(|tab| tab.id == id) {
            return Err(UNKNOWN_TAB);
        }
        self.active = Some(id.to_owned());
        self.sites_visible = false;
        Ok(())
    }

    pub fn close(&mut self, id: &str) -> Result<Tab, &'static str> {
        let index = self.index_of(id)?;
        let removed = self.tabs.remove(index);
        if !removed.page.url.is_empty() {
            if self.closed.len() == CLOSED_TABS_KEPT {
                self.closed.remove(0);
            }
            self.closed.push(ClosedTab {
                url: removed.page.url.clone(),
                index,
                pinned: removed.pinned,
            });
        }
        if self.active.as_deref() == Some(id) {
            self.active = self
                .tabs
                .get(index.min(self.tabs.len().saturating_sub(1)))
                .map(|tab| tab.id.clone());
        }
        Ok(removed)
    }

    pub fn forget(&mut self, label: &str) -> Option<Tab> {
        let index = self.tabs.iter().position(|tab| tab.label == label)?;
        let removed = self.tabs.remove(index);
        if self.active.as_deref() == Some(removed.id.as_str()) {
            self.active = self
                .tabs
                .get(index.saturating_sub(1))
                .map(|tab| tab.id.clone());
        }
        Some(removed)
    }

    pub fn reorder(&mut self, id: &str, index: u64) -> Result<(), &'static str> {
        let from = self.tabs.iter().position(|tab| tab.id == id);
        let to = usize::try_from(index)
            .ok()
            .filter(|to| *to < self.tabs.len());
        let (Some(from), Some(to)) = (from, to) else {
            return Err(INVALID_ORDER);
        };
        let tab = self.tabs.remove(from);
        let pinned = self.pinned_count();
        let to = if tab.pinned {
            to.min(pinned)
        } else {
            to.max(pinned)
        };
        self.tabs.insert(to, tab);
        Ok(())
    }

    pub const fn set_sites_visible(&mut self, visible: bool) {
        self.sites_visible = visible;
    }

    pub const fn set_devtools_visible(&mut self, visible: bool) {
        self.devtools_visible = visible;
    }

    pub const fn set_agent_visible(&mut self, visible: bool) {
        self.agent_visible = visible;
    }

    pub const fn agent_visible(&self) -> bool {
        self.agent_visible
    }

    pub const fn set_download_bar(&mut self, shown: bool) -> bool {
        let changed = self.download_bar != shown;
        self.download_bar = shown;
        changed
    }

    pub const fn set_approval(&mut self, pending: bool) -> bool {
        let changed = self.approval != pending;
        self.approval = pending;
        changed
    }

    pub fn label_of(&self, id: &str) -> Option<String> {
        self.tabs
            .iter()
            .find(|tab| tab.id == id)
            .map(|tab| tab.label.clone())
    }

    pub fn is_empty(&self) -> bool {
        self.tabs.is_empty()
    }

    pub fn clear(&mut self) -> Vec<Tab> {
        self.active = None;
        self.sites_visible = false;
        self.devtools_visible = false;
        self.agent_visible = false;
        self.approval = false;
        self.visible = false;
        self.overlay = None;
        self.closed.clear();
        std::mem::take(&mut self.tabs)
    }

    pub fn apply(&mut self, label: &str, signal: PageSignal) -> bool {
        let Some(tab) = self.tabs.iter_mut().find(|tab| tab.label == label) else {
            return false;
        };
        match signal {
            PageSignal::Started => {
                tab.error = None;
                tab.loading = true;
            }
            PageSignal::Snapshot(mut page) => {
                if page.url == BLANK {
                    page.url.clear();
                }
                tab.page = page;
            }
            PageSignal::Finished(failure) => {
                tab.loading = false;
                if let Some(message) = failure.and_then(load_error) {
                    tab.error = Some(message);
                }
            }
            PageSignal::Blocked => tab.error = Some(NAVIGATION_BLOCKED.to_owned()),
            PageSignal::Crashed => tab.error = Some(PROCESS_GONE.to_owned()),
            PageSignal::Zoomed(zoom) => {
                let changed = tab.zoom != zoom;
                tab.zoom = zoom;
                return changed;
            }
            PageSignal::Audio { muted, audible } => {
                let changed = (tab.muted, tab.audible) != (muted, audible);
                (tab.muted, tab.audible) = (muted, audible);
                return changed;
            }
            PageSignal::Icon(icon) => {
                if tab.icon == icon {
                    return false;
                }
                tab.icon = icon;
                tab.icon_revision += 1;
            }
            PageSignal::CloseRequested | PageSignal::Interactive | PageSignal::Shortcut(_) => {
                return false;
            }
        }
        true
    }

    pub fn state(&self) -> BrowserState {
        BrowserState {
            tabs: self.tabs.iter().map(Tab::state).collect(),
            active_id: self.active.clone(),
            sites_visible: self.sites_visible,
            devtools_visible: self.devtools_visible,
            agent_visible: self.agent_visible,
            agent: Box::default(),
            appearance: self.appearance.clone(),
            full_url: self.full_url,
            downloads: Vec::new(),
            bookmarked: false,
            bookmarks: Vec::new(),
            can_reopen: !self.closed.is_empty(),
        }
    }

    pub fn layout(&self, window_width: f64, window_height: f64) -> Layout {
        let x = self.bounds.x.round().min(window_width);
        let y = self.bounds.y.round().min(window_height);
        let width = self.bounds.width.round().min(window_width - x);
        let height = self.bounds.height.round().min(window_height - y);
        let chrome = Rect {
            x,
            y,
            width,
            height,
        };
        let site = self
            .active()
            .filter(|tab| self.visible && !self.sites_visible && !tab.page.url.is_empty())
            .map(|tab| {
                let chrome_height = if self.bounds.compact {
                    COMPACT_CHROME_HEIGHT
                } else {
                    CHROME_HEIGHT
                } * self.zoom();
                let content = (height - chrome_height).max(0.0);
                let devtools = if self.devtools_visible {
                    devtools_height(content)
                } else {
                    0.0
                };
                let approval = if self.approval || self.download_bar {
                    APPROVAL_HEIGHT * self.zoom()
                } else {
                    0.0
                };
                let panel = if self.agent_visible {
                    AGENT_PANEL_WIDTH * self.zoom()
                } else {
                    0.0
                };
                (
                    tab.label.clone(),
                    Rect {
                        x,
                        y: y + chrome_height,
                        width: (width - panel).max(0.0),
                        height: (content - devtools - approval).max(0.0),
                    },
                )
            });
        let overlay = self.overlay.map(|area| Rect {
            x: x + area.x * self.zoom(),
            y: y + area.y * self.zoom(),
            width: area.width * self.zoom(),
            height: area.height * self.zoom(),
        });
        Layout {
            visible: self.visible,
            chrome,
            site,
            overlay,
            // Studio sends window coordinates with interface zoom already applied.
            studio_overlays: self
                .bounds
                .overlays
                .iter()
                .map(|area| Rect {
                    x: area.x.min(window_width),
                    y: area.y.min(window_height),
                    width: area.width.min(window_width),
                    height: area.height.min(window_height),
                })
                .collect(),
        }
    }
}

#[derive(Debug, Default)]
pub struct LinkTabs(HashMap<String, String>);

impl LinkTabs {
    pub fn opened(&mut self, label: impl Into<String>, url: impl Into<String>) {
        self.0.insert(label.into(), url.into());
    }

    pub fn closed(&mut self, label: &str) -> Option<String> {
        self.0.remove(label)
    }

    pub fn finished(&mut self, url: &str) {
        self.0.retain(|_, linked| linked != url);
    }

    pub fn clear(&mut self) {
        self.0.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_link_tab_is_reported_once_when_it_closes_and_forgotten_when_linking_finishes() {
        let mut links = LinkTabs::default();
        links.opened("browser-site-1", "https://chat.qwen.ai/");
        links.opened("browser-site-2", "https://chat.qwen.ai/c/second");
        assert_eq!(links.closed("browser-site-9"), None);
        assert_eq!(
            links.closed("browser-site-1").as_deref(),
            Some("https://chat.qwen.ai/")
        );
        assert_eq!(links.closed("browser-site-1"), None);
        links.finished("https://chat.qwen.ai/c/second");
        assert_eq!(links.closed("browser-site-2"), None);
        links.opened("browser-site-3", "https://chat.qwen.ai/");
        links.clear();
        assert_eq!(links.closed("browser-site-3"), None);
    }

    const A: &str = "0199aa11-1111-7111-8111-00000000000a";
    const B: &str = "0199aa11-1111-7111-8111-00000000000b";
    const C: &str = "0199aa11-1111-7111-8111-00000000000c";

    fn page(url: &str, title: &str) -> PageSnapshot {
        PageSnapshot {
            url: url.to_owned(),
            title: title.to_owned(),
            can_go_back: false,
            can_go_forward: false,
        }
    }

    #[test]
    fn appearance_changes_report_whether_the_chrome_needs_a_new_state() {
        let mut model = Model::default();
        assert_eq!(model.state().appearance, BrowserAppearance::default());
        assert!(model.set_theme(BrowserTheme::Dark));
        assert!(!model.set_theme(BrowserTheme::Dark));
        assert!(model.set_palette(PaletteMode::Dark, "basic-grey"));
        assert!(!model.set_palette(PaletteMode::Dark, "basic-grey"));
        assert!(model.set_palette(PaletteMode::Light, "basic-white"));
        assert_eq!(
            model.state().appearance,
            BrowserAppearance {
                theme: BrowserTheme::Dark,
                dark_palette: "basic-grey".to_owned(),
                light_palette: "basic-white".to_owned(),
            }
        );
    }

    fn three() -> Model {
        let mut model = Model::default();
        for (id, label) in [(A, "site-a"), (B, "site-b"), (C, "site-c")] {
            model.open(Tab::new(id, label)).expect("room");
        }
        model
    }

    fn order(model: &Model) -> Vec<String> {
        model.state().tabs.into_iter().map(|tab| tab.id).collect()
    }

    #[test]
    fn a_fresh_tab_is_active_untitled_and_insecure() {
        let mut model = Model::default();
        model.open(Tab::new(A, "site-a")).expect("room");
        model.set_sites_visible(true);
        model.open(Tab::new(B, "site-b")).expect("room");
        let state = model.state();
        assert_eq!(state.active_id.as_deref(), Some(B));
        assert!(!state.sites_visible);
        assert_eq!(
            state.tabs[1],
            BrowserTab {
                id: B.into(),
                title: NEW_TAB_TITLE.into(),
                url: String::new(),
                loading: false,
                can_go_back: false,
                can_go_forward: false,
                security: BrowserSecurity::None,
                pinned: false,
                muted: false,
                audible: false,
                zoom: 100,
                icon_revision: 0,
                error: None,
            }
        );
    }

    #[test]
    fn security_follows_the_error_loading_and_scheme() {
        let mut model = three();
        model.apply(
            "site-a",
            PageSignal::Snapshot(page("https://a.example/", "A")),
        );
        model.apply(
            "site-b",
            PageSignal::Snapshot(page("http://b.example/", "B")),
        );
        model.apply(
            "site-c",
            PageSignal::Snapshot(page("https://c.example/", "C")),
        );
        model.apply("site-c", PageSignal::Started);
        let security: Vec<BrowserSecurity> =
            model.state().tabs.iter().map(|tab| tab.security).collect();
        assert_eq!(
            security,
            [
                BrowserSecurity::Https,
                BrowserSecurity::Http,
                BrowserSecurity::None
            ]
        );
        model.apply(
            "site-a",
            PageSignal::Finished(Some(LoadFailure::Other(-105))),
        );
        let tab = &model.state().tabs[0];
        assert_eq!(tab.security, BrowserSecurity::Error);
        assert_eq!(tab.error, Some(format!("{LOAD_FAILED} (-105)")));
    }

    #[test]
    fn load_failures_map_to_messages() {
        assert_eq!(load_error(LoadFailure::Aborted), None);
        assert_eq!(
            load_error(LoadFailure::CacheMiss).as_deref(),
            Some(FORM_RESUBMISSION)
        );
        assert_eq!(
            load_error(LoadFailure::Other(7)),
            Some(format!("{LOAD_FAILED} (7)"))
        );
    }

    #[test]
    fn a_new_main_navigation_clears_the_error_and_an_abort_keeps_it() {
        let mut model = three();
        model.apply("site-a", PageSignal::Blocked);
        model.apply("site-a", PageSignal::Finished(Some(LoadFailure::Aborted)));
        assert_eq!(
            model.state().tabs[0].error.as_deref(),
            Some(NAVIGATION_BLOCKED)
        );
        model.apply("site-a", PageSignal::Started);
        assert_eq!(model.state().tabs[0].error, None);
        assert!(model.state().tabs[0].loading);
        model.apply("site-a", PageSignal::Crashed);
        assert_eq!(model.state().tabs[0].error.as_deref(), Some(PROCESS_GONE));
    }

    #[test]
    fn a_blank_page_reads_as_an_empty_address() {
        let mut model = three();
        model.apply("site-a", PageSignal::Snapshot(page("about:blank", "")));
        assert_eq!(model.state().tabs[0].url, "");
        assert!(!model.apply("unknown", PageSignal::Started));
    }

    #[test]
    fn closing_the_active_tab_selects_the_one_that_takes_its_place() {
        let mut model = three();
        model.switch(B).expect("known");
        model.close(B).expect("known");
        assert_eq!(model.state().active_id.as_deref(), Some(C));
        model.close(C).expect("known");
        assert_eq!(model.state().active_id.as_deref(), Some(A));
        model.close(A).expect("known");
        assert_eq!(model.state().active_id, None);
        assert!(model.is_empty());
        assert_eq!(model.close(A), Err(UNKNOWN_TAB));
    }

    #[test]
    fn closing_an_inactive_tab_keeps_the_selection() {
        let mut model = three();
        model.close(A).expect("known");
        assert_eq!(model.state().active_id.as_deref(), Some(C));
    }

    #[test]
    fn a_destroyed_tab_hands_the_selection_to_its_left_neighbour() {
        let mut model = three();
        model.switch(B).expect("known");
        assert_eq!(model.forget("site-b").map(|tab| tab.id), Some(B.to_owned()));
        assert_eq!(model.state().active_id.as_deref(), Some(A));
        model.forget("site-a");
        assert_eq!(model.state().active_id.as_deref(), Some(C));
        assert_eq!(model.forget("site-a"), None);
    }

    #[test]
    fn reorder_moves_a_tab_and_rejects_out_of_range_targets() {
        let mut model = three();
        model.reorder(C, 0).expect("valid");
        assert_eq!(order(&model), [C, A, B]);
        model.reorder(C, 2).expect("valid");
        assert_eq!(order(&model), [A, B, C]);
        assert_eq!(model.reorder(C, 3), Err(INVALID_ORDER));
        assert_eq!(
            model.reorder("0199aa11-1111-7111-8111-00000000000d", 0),
            Err(INVALID_ORDER)
        );
    }

    #[test]
    fn pinned_tabs_stay_in_front_of_the_others() {
        let mut model = three();
        model.pin(C, true).expect("known");
        assert_eq!(order(&model), [C, A, B]);
        model.pin(B, true).expect("known");
        assert_eq!(order(&model), [C, B, A]);
        model.reorder(A, 0).expect("valid");
        assert_eq!(order(&model), [C, B, A]);
        model.reorder(C, 2).expect("valid");
        assert_eq!(order(&model), [B, C, A]);
        model
            .open_at(Tab::new("d", "site-d"), &Placement::After(B.to_owned()))
            .expect("room");
        assert_eq!(order(&model), [B, C, "d", A]);
        model.pin(B, false).expect("known");
        assert_eq!(order(&model), [C, B, "d", A]);
        assert_eq!(model.pin("nope", true), Err(UNKNOWN_TAB));
    }

    #[test]
    fn closing_groups_of_tabs_spares_the_pinned_ones() {
        let mut model = three();
        assert_eq!(model.right_of(A).expect("known"), [B, C]);
        assert!(model.right_of(C).expect("known").is_empty());
        model.pin(A, true).expect("known");
        assert_eq!(model.others(C).expect("known"), [B]);
        assert_eq!(model.others("nope"), Err(UNKNOWN_TAB));
    }

    #[test]
    fn closed_pages_reopen_in_place_and_blank_ones_are_not_kept() {
        let mut model = three();
        model.apply(
            "site-b",
            PageSignal::Snapshot(page("https://b.example/", "B")),
        );
        model.close(A).expect("known");
        assert!(!model.state().can_reopen);
        model.close(B).expect("known");
        assert!(model.state().can_reopen);
        let closed = model.take_closed().expect("kept");
        assert_eq!(
            closed,
            ClosedTab {
                url: "https://b.example/".into(),
                index: 0,
                pinned: false,
            }
        );
        model
            .open_at(
                Tab::new(B, "site-b2"),
                &Placement::At {
                    index: closed.index,
                    pinned: closed.pinned,
                },
            )
            .expect("room");
        assert_eq!(order(&model), [B, C]);
        assert_eq!(model.take_closed(), None);
    }

    #[test]
    fn only_the_newest_closed_tabs_are_kept() {
        let mut model = Model::default();
        for index in 0..=CLOSED_TABS_KEPT {
            model.open(Tab::new("x", "site-x")).expect("room");
            let url = format!("https://a.example/{index}");
            model.apply("site-x", PageSignal::Snapshot(page(&url, "A")));
            model.close("x").expect("known");
        }
        let kept: Vec<_> = std::iter::from_fn(|| model.take_closed()).collect();
        assert_eq!(kept.len(), CLOSED_TABS_KEPT);
        assert_eq!(
            kept.last().map(|tab| tab.url.as_str()),
            Some("https://a.example/1")
        );
    }

    #[test]
    fn page_zoom_moves_along_the_steps() {
        assert_eq!(next_zoom(100, BrowserZoomStep::In), 110);
        assert_eq!(next_zoom(100, BrowserZoomStep::Out), 90);
        assert_eq!(next_zoom(104, BrowserZoomStep::Out), 100);
        assert_eq!(next_zoom(500, BrowserZoomStep::In), 500);
        assert_eq!(next_zoom(25, BrowserZoomStep::Out), 25);
        assert_eq!(next_zoom(300, BrowserZoomStep::Reset), 100);
    }

    #[test]
    fn shortcuts_need_their_exact_modifiers() {
        assert_eq!(shortcut(VK_T, true, false, false), Some(Shortcut::NewTab));
        assert_eq!(shortcut(VK_T, true, true, false), Some(Shortcut::ReopenTab));
        assert_eq!(shortcut(VK_T, false, false, false), None);
        assert_eq!(shortcut(VK_W, true, false, true), None);
        assert_eq!(
            shortcut(VK_1 + 2, true, false, false),
            Some(Shortcut::SelectTab(2))
        );
        assert_eq!(shortcut(VK_9, true, false, false), Some(Shortcut::LastTab));
        assert_eq!(
            shortcut(VK_D, false, false, true),
            Some(Shortcut::FocusAddress)
        );
        assert_eq!(shortcut(VK_D, true, false, false), Some(Shortcut::Bookmark));
    }

    #[test]
    fn tab_shortcuts_wrap_around_and_ignore_missing_positions() {
        let mut model = three();
        let target = |model: &Model, shortcut| model.shortcut_target(shortcut);
        assert_eq!(target(&model, Shortcut::NextTab).as_deref(), Some(A));
        assert_eq!(target(&model, Shortcut::PreviousTab).as_deref(), Some(B));
        assert_eq!(target(&model, Shortcut::SelectTab(1)).as_deref(), Some(B));
        assert_eq!(target(&model, Shortcut::SelectTab(7)), None);
        model.switch(A).expect("known");
        assert_eq!(target(&model, Shortcut::PreviousTab).as_deref(), Some(C));
        assert_eq!(target(&model, Shortcut::LastTab).as_deref(), Some(C));
    }

    #[test]
    fn icons_audio_and_zoom_only_publish_when_they_change() {
        let mut model = three();
        assert!(model.apply("site-a", PageSignal::Icon(Some(vec![1]))));
        assert!(!model.apply("site-a", PageSignal::Icon(Some(vec![1]))));
        assert_eq!(model.state().tabs[0].icon_revision, 1);
        assert_eq!(model.icon_of(A), Some(vec![1]));
        assert!(model.apply("site-a", PageSignal::Icon(None)));
        assert_eq!(model.state().tabs[0].icon_revision, 0);
        let audio = PageSignal::Audio {
            muted: true,
            audible: true,
        };
        assert!(model.apply("site-a", audio.clone()));
        assert!(!model.apply("site-a", audio));
        assert!(!model.apply("site-a", PageSignal::Zoomed(100)));
        assert!(model.apply("site-a", PageSignal::Zoomed(125)));
        assert_eq!(model.state().tabs[0].zoom, 125);
    }

    #[test]
    fn an_open_menu_is_placed_in_window_coordinates() {
        let mut model = three();
        model.mount(BrowserBounds {
            x: 100.0,
            y: 10.0,
            width: 800.0,
            height: 600.0,
            overlays: vec![BrowserArea {
                x: 120.0,
                y: 30.0,
                width: 80.0,
                height: 40.0,
            }],
            ..BrowserBounds::default()
        });
        model.set_zoom(1.25);
        model.set_overlay(Some(BrowserArea {
            x: 20.0,
            y: 40.0,
            width: 200.0,
            height: 300.0,
        }));
        assert_eq!(
            model.layout(1000.0, 800.0).overlay,
            Some(Rect {
                x: 125.0,
                y: 60.0,
                width: 250.0,
                height: 375.0,
            })
        );
        model.set_overlay(None);
        assert_eq!(model.layout(1000.0, 800.0).overlay, None);
        assert_eq!(
            model.layout(1000.0, 800.0).studio_overlays,
            vec![Rect {
                x: 120.0,
                y: 30.0,
                width: 80.0,
                height: 40.0
            }]
        );
    }

    #[test]
    fn switching_to_an_unknown_tab_fails() {
        let mut model = three();
        model.set_sites_visible(true);
        assert_eq!(model.switch("nope"), Err(UNKNOWN_TAB));
        assert!(model.state().sites_visible);
        model.switch(A).expect("known");
        assert!(!model.state().sites_visible);
    }

    #[test]
    fn at_most_thirty_tabs_open() {
        let mut model = Model::default();
        for index in 0..TAB_LIMIT {
            model
                .open(Tab::new(index.to_string(), format!("site-{index}")))
                .expect("room");
        }
        assert!(!model.has_room());
        assert_eq!(model.open(Tab::new("x", "site-x")), Err(TAB_LIMIT_REACHED));
    }

    #[test]
    fn the_page_fills_the_space_below_the_chrome() {
        let mut model = three();
        model.mount(BrowserBounds {
            x: 245.0,
            y: 9.0,
            width: 1186.0,
            height: 862.0,
            ..BrowserBounds::default()
        });
        model.apply(
            "site-c",
            PageSignal::Snapshot(page("https://c.example/", "C")),
        );
        let layout = model.layout(1440.0, 900.0);
        assert!(layout.visible);
        assert_eq!(
            layout.chrome,
            Rect {
                x: 245.0,
                y: 9.0,
                width: 1186.0,
                height: 862.0
            }
        );
        assert_eq!(
            layout.site,
            Some((
                "site-c".to_owned(),
                Rect {
                    x: 245.0,
                    y: 157.0,
                    width: 1186.0,
                    height: 714.0
                }
            ))
        );
    }

    #[test]
    fn the_chat_layout_uses_the_space_reclaimed_from_the_heading() {
        let mut model = three();
        let bounds = BrowserBounds {
            width: 800.0,
            height: 600.0,
            ..BrowserBounds::default()
        };
        model.apply(
            "site-c",
            PageSignal::Snapshot(page("https://c.example/", "C")),
        );
        model.set_zoom(1.25);
        assert!(model.mount(BrowserBounds {
            compact: true,
            ..bounds.clone()
        }));
        let site = |model: &Model| model.layout(800.0, 600.0).site.map(|(_, rect)| rect);
        assert_eq!(
            site(&model),
            Some(Rect {
                x: 0.0,
                y: 105.0,
                width: 800.0,
                height: 495.0,
            })
        );
        assert!(model.mount(bounds));
        assert_eq!(site(&model).map(|rect| rect.y), Some(185.0));
    }

    #[test]
    fn the_chrome_scales_with_the_interface_zoom() {
        let mut model = three();
        model.mount(BrowserBounds {
            x: 0.0,
            y: 0.0,
            width: 800.0,
            height: 600.0,
            ..BrowserBounds::default()
        });
        model.apply(
            "site-c",
            PageSignal::Snapshot(page("https://c.example/", "C")),
        );
        assert!(model.set_zoom(1.25));
        assert!(!model.set_zoom(1.25));
        let site = |model: &Model| model.layout(800.0, 600.0).site.map(|(_, rect)| rect);
        assert_eq!(
            site(&model),
            Some(Rect {
                x: 0.0,
                y: 185.0,
                width: 800.0,
                height: 415.0
            })
        );
        model.set_devtools_visible(true);
        assert_eq!(site(&model).map(|rect| rect.height), Some(228.0));
        assert!(model.set_zoom(f64::NAN));
        assert!((model.zoom() - 1.0).abs() < f64::EPSILON);
    }

    #[test]
    fn the_agent_panel_and_the_approval_bar_are_kept_clear_of_the_page() {
        let mut model = three();
        model.mount(BrowserBounds {
            x: 0.0,
            y: 0.0,
            width: 800.0,
            height: 600.0,
            ..BrowserBounds::default()
        });
        model.apply(
            "site-c",
            PageSignal::Snapshot(page("https://c.example/", "C")),
        );
        model.set_zoom(1.25);
        let site = |model: &Model| model.layout(800.0, 600.0).site.map(|(_, rect)| rect);
        model.set_agent_visible(true);
        assert!(model.set_approval(true));
        assert!(!model.set_approval(true));
        assert_eq!(
            site(&model),
            Some(Rect {
                x: 0.0,
                y: 185.0,
                width: 370.0,
                height: 320.0
            })
        );
        assert!(model.state().agent_visible);
        model.set_devtools_visible(true);
        assert_eq!(site(&model).map(|rect| rect.height), Some(133.0));
        assert!(model.set_approval(false));
        model.set_agent_visible(false);
        assert_eq!(site(&model).map(|rect| rect.width), Some(800.0));
        model.set_agent_visible(true);
        model.clear();
        assert!(!model.agent_visible());
    }

    #[test]
    fn layout_is_clamped_to_the_window() {
        let mut model = three();
        model.mount(BrowserBounds {
            x: 900.4,
            y: 2000.0,
            width: 500.0,
            height: 100.0,
            ..BrowserBounds::default()
        });
        let layout = model.layout(1000.0, 800.0);
        assert_eq!(
            layout.chrome,
            Rect {
                x: 900.0,
                y: 800.0,
                width: 100.0,
                height: 0.0
            }
        );
    }

    #[test]
    fn no_page_is_shown_while_hidden_blank_or_on_sites() {
        let mut model = three();
        model.mount(BrowserBounds {
            x: 0.0,
            y: 0.0,
            width: 800.0,
            height: 600.0,
            ..BrowserBounds::default()
        });
        assert_eq!(model.layout(800.0, 600.0).site, None);
        model.apply(
            "site-c",
            PageSignal::Snapshot(page("https://c.example/", "C")),
        );
        assert!(model.layout(800.0, 600.0).site.is_some());
        model.set_sites_visible(true);
        assert_eq!(model.layout(800.0, 600.0).site, None);
        model.set_sites_visible(false);
        model.set_devtools_visible(true);
        assert_eq!(
            model.layout(800.0, 600.0).site.map(|(_, rect)| rect.height),
            Some(249.0)
        );
        assert!(model.state().devtools_visible);
        model.hide();
        let hidden = model.layout(800.0, 600.0);
        assert!(!hidden.visible);
        assert_eq!(hidden.site, None);
        assert_eq!(model.state().tabs.len(), 3);
    }

    #[test]
    fn clearing_drops_every_tab() {
        let mut model = three();
        model.set_devtools_visible(true);
        assert_eq!(model.label_of(A).as_deref(), Some("site-a"));
        assert_eq!(model.clear().len(), 3);
        assert_eq!(model.state(), BrowserState::default());
    }
}
