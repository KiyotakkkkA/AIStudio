use std::sync::Arc;

use async_trait::async_trait;
use tokio_util::sync::CancellationToken;
use zvs_contract::{AppError, AppErrorCode};

use super::page::PageElement;

pub const NO_BROWSER_TAB: &str = "Нет открытой вкладки браузера";
pub const BROWSER_TARGET_CHANGED: &str =
    "Вкладка или страница изменилась. Выберите вкладку снова и повторите действие";
pub const UNKNOWN_HANDLE: &str = "Элемент не найден: получите его заново через browser.read_page";
pub const STALE_HANDLE: &str =
    "Страница изменилась: получите элемент заново через browser.read_page";
pub const BLOCKED_ADDRESS: &str = "Адрес заблокирован: разрешены только адреса HTTP и HTTPS";
pub const SUBMITS_FORM: &str = "Элемент отправляет форму: для этого служит browser.submit";
pub const NOT_EDITABLE: &str = "Элемент не принимает ввод текста";
pub const ELEMENT_DISABLED: &str = "Элемент недоступен для действий";
pub const FOCUS_MOVED: &str = "Ввод отменён: выбранное поле потеряло фокус";
pub const OBSCURED: &str = "Элемент перекрыт другим элементом страницы, действие отменено";
pub const NOT_VISIBLE: &str = "Элемент не отображается на странице";
pub const NO_FORM: &str = "Элемент не относится к форме";
pub const NOT_FOCUSABLE: &str = "Элемент не принимает фокус";
pub const NOT_A_SELECT: &str = "Элемент не является списком выбора";
pub const NO_SUCH_OPTION: &str = "Указанного значения нет в списке";
pub const NO_HISTORY: &str = "В истории вкладки нет такой страницы";
pub const NOT_AGENT_TAB: &str = "Закрывать можно только вкладки, открытые агентом";
pub const DIALOG_OPEN: &str =
    "На странице открыто диалоговое окно. Ответить на него может только пользователь";
pub const NOT_A_LINK: &str = "Элемент не является ссылкой на файл";
pub const DOWNLOAD_NOT_STARTED: &str = "Загрузка не началась";
pub const DOWNLOAD_FAILED: &str = "Загрузка не завершилась";
pub const NAVIGATION_FAILED: &str = "Страница не открылась";
pub const AUTOMATION_FAILED: &str = "Браузер не выполнил действие";
pub const BROWSER_DENIED: &str = "Действие в браузере отклонено";

pub fn refused(message: &str) -> AppError {
    AppError::new(AppErrorCode::PermissionDenied, message)
}

pub fn conflict(message: &str) -> AppError {
    AppError::new(AppErrorCode::Conflict, message)
}

pub fn failed(message: &str) -> AppError {
    AppError::new(AppErrorCode::NativeError, message)
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PageState {
    pub url: String,
    pub title: String,
}

pub struct OpenTab {
    pub id: String,
    pub title: String,
    pub origin: Option<String>,
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageSnapshot {
    pub page: PageState,
    pub text: String,
    pub elements: u64,
    pub truncated: bool,
    pub next_line: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageMatches {
    pub page: PageState,
    pub matches: Vec<PageElement>,
    pub total: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageScreenshot {
    pub page: PageState,
    pub mime_type: String,
    pub width: u64,
    pub height: u64,
    pub data: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DownloadedFile {
    pub file_name: String,
    pub path: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ElementTarget {
    pub origin: String,
    pub role: String,
    pub name: String,
}

#[derive(Debug, Clone, Copy, serde::Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ScrollDirection {
    Up,
    Down,
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize, schemars::JsonSchema,
)]
#[serde(rename_all = "lowercase")]
pub enum HistoryStep {
    Back,
    Forward,
}

#[derive(
    Debug,
    Clone,
    Copy,
    Default,
    PartialEq,
    Eq,
    serde::Serialize,
    serde::Deserialize,
    schemars::JsonSchema,
)]
#[serde(rename_all = "lowercase")]
pub enum ClickGesture {
    #[default]
    Click,
    Double,
    Hover,
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize, schemars::JsonSchema,
)]
pub enum PageKey {
    Escape,
    Tab,
    Space,
    ArrowUp,
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    PageUp,
    PageDown,
    Home,
    End,
    Backspace,
    Delete,
}

impl PageKey {
    pub const fn name(self) -> &'static str {
        match self {
            Self::Escape => "Escape",
            Self::Tab => "Tab",
            Self::Space => "Space",
            Self::ArrowUp => "ArrowUp",
            Self::ArrowDown => "ArrowDown",
            Self::ArrowLeft => "ArrowLeft",
            Self::ArrowRight => "ArrowRight",
            Self::PageUp => "PageUp",
            Self::PageDown => "PageDown",
            Self::Home => "Home",
            Self::End => "End",
            Self::Backspace => "Backspace",
            Self::Delete => "Delete",
        }
    }

    pub const fn code(self) -> u32 {
        match self {
            Self::Backspace => 8,
            Self::Tab => 9,
            Self::Escape => 27,
            Self::Space => 32,
            Self::PageUp => 33,
            Self::PageDown => 34,
            Self::End => 35,
            Self::Home => 36,
            Self::ArrowLeft => 37,
            Self::ArrowUp => 38,
            Self::ArrowRight => 39,
            Self::ArrowDown => 40,
            Self::Delete => 46,
        }
    }
}

#[async_trait]
pub trait AutomationPort: Send + Sync {
    async fn bind(
        self: Arc<Self>,
        tab_id: Option<&str>,
        allow_empty: bool,
    ) -> Result<SharedAutomation, AppError>;

    async fn verify(&self) -> Result<(), AppError> {
        Ok(())
    }

    /// A snapshot can only be compared within the same tab and loader.
    fn document_key(&self) -> Option<(String, String)> {
        None
    }

    /// URL observations can span navigation, but never a change of site or tab.
    async fn observe_location(&self, require_load: bool) -> Result<Option<PageState>, AppError>;

    fn tabs(&self) -> Vec<OpenTab> {
        Vec::new()
    }

    async fn select_tab(&self) -> Result<PageState, AppError> {
        Err(conflict(NO_BROWSER_TAB))
    }

    fn target(&self, handle: &str) -> Option<ElementTarget>;

    fn origin(&self) -> Option<String>;

    async fn highlight(&self, handle: Option<&str>) -> Result<(), AppError>;

    async fn navigate(&self, url: &str, new_tab: bool) -> Result<PageState, AppError>;

    fn history_url(&self, step: HistoryStep) -> Option<String>;

    async fn travel(&self, step: HistoryStep) -> Result<PageState, AppError>;

    async fn close_tab(&self) -> Result<(), AppError>;

    async fn settle(&self) {}

    async fn read_page(&self, from_line: usize) -> Result<PageSnapshot, AppError>;

    async fn scroll(&self, direction: ScrollDirection) -> Result<(), AppError>;

    async fn screenshot(&self) -> Result<PageScreenshot, AppError>;

    async fn find(&self, query: &str, role: Option<&str>) -> Result<PageMatches, AppError>;

    async fn click(&self, handle: &str, gesture: ClickGesture) -> Result<PageState, AppError>;

    async fn press_key(&self, handle: &str, key: PageKey, count: u8)
    -> Result<PageState, AppError>;

    async fn select(&self, handle: &str, options: &[String]) -> Result<PageState, AppError>;

    async fn type_text(
        &self,
        handle: &str,
        text: &str,
        replace: bool,
    ) -> Result<PageState, AppError>;

    async fn submit(&self, handle: &str, press_enter: bool) -> Result<PageState, AppError>;

    async fn download(
        &self,
        handle: &str,
        cancel: &CancellationToken,
    ) -> Result<DownloadedFile, AppError>;
}

pub type SharedAutomation = Arc<dyn AutomationPort>;
