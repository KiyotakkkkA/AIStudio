use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::Duration;

use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use tokio::sync::{oneshot, watch};
use tokio_util::sync::CancellationToken;
use zvs_contract::{AppError, BrowserDownloadState, BrowserPendingDownload};
use zvs_host::browser::automation::{
    AUTOMATION_FAILED, BLOCKED_ADDRESS, ClickGesture, DIALOG_OPEN, DOWNLOAD_FAILED,
    DOWNLOAD_NOT_STARTED, DownloadedFile, ELEMENT_DISABLED, ElementTarget, FOCUS_MOVED,
    HistoryStep, NAVIGATION_FAILED, NO_FORM, NO_HISTORY, NO_SUCH_OPTION, NOT_A_LINK, NOT_A_SELECT,
    NOT_EDITABLE, NOT_FOCUSABLE, NOT_VISIBLE, OBSCURED, PageKey, PageMatches, PageScreenshot,
    PageSnapshot, PageState, STALE_HANDLE, SUBMITS_FORM, UNKNOWN_HANDLE, conflict, failed, refused,
};
use zvs_host::browser::page::{self, AxNode, ElementRef, FrameNodes, Handles};
use zvs_host::browser::{
    BrowserDownloads, BrowserSettings, DownloadRecord, FieldFacts, is_web_url, move_file,
    navigation_url, secret_field, site_origin, unique_path,
};
use zvs_host::kernel::types::cancelled;
use zvs_host::platform::ids::new_id;

use crate::browser::cdp::{CallFunctionOn, CdpClient, CdpError, RemoteObject};

pub const WORLD: &str = "zvs-automation";
const LOADED: &str = "function () { return document.readyState === 'complete'; }";
pub const OBJECT_GROUP: &str = "zvs-automation";
pub const DOMAINS: [&str; 4] = ["Page", "DOM", "Accessibility", "Overlay"];
pub const LOAD_TIMEOUT: Duration = Duration::from_secs(30);
pub const DOWNLOAD_START: Duration = Duration::from_secs(15);
pub const DOWNLOAD_FINISH: Duration = Duration::from_secs(600);
pub const SCREENSHOT_QUALITY: u8 = 70;
pub const FRAMES_MAX: usize = 10;
const SCROLL_SETTLE: Duration = Duration::from_millis(250);
const DIALOG_OPENED: &str = "Page.javascriptDialogOpening";
const DIALOG_CLOSED: &str = "Page.javascriptDialogClosed";

pub static PRESENCE: LazyLock<&'static str> = LazyLock::new(|| {
    let source = include_str!("automation/presence.js").trim();
    source.strip_prefix("export default ").unwrap_or(source)
});

pub fn presence_source() -> String {
    format!("({})({{\"op\":\"show\"}});", *PRESENCE)
}

const FACTS: &str = r"function () {
  const submitter = (element) => {
    if (!element || !element.localName) return false;
    const type = String(element.type || '').toLowerCase();
    const control = (element.localName === 'button' && type === 'submit')
      || (element.localName === 'input' && (type === 'submit' || type === 'image'));
    return control && !!element.form;
  };
  const tag = this.localName || '';
  const type = String(this.type || '').toLowerCase();
  const text = ['', 'text', 'search', 'email', 'url', 'tel', 'number', 'password'];
  const attribute = (name) => (this.getAttribute && this.getAttribute(name)) || '';
  const labels = this.labels ? Array.from(this.labels).map((label) => label.textContent || '').join(' ') : '';
  const form = this.form || (this.closest ? this.closest('form') : null);
  const labelled = tag === 'label' ? this.control : null;
  return {
    tag,
    inputType: tag === 'input' ? type : '',
    name: attribute('name'),
    id: this.id || '',
    autocomplete: attribute('autocomplete'),
    placeholder: attribute('placeholder'),
    ariaLabel: attribute('aria-label'),
    label: labels,
    editable: !!this.isContentEditable || tag === 'textarea' || (tag === 'input' && text.includes(type)),
    disabled: !!this.disabled || attribute('aria-disabled') === 'true',
    readOnly: !!this.readOnly,
    inForm: !!form,
    submits: submitter(this) || submitter(labelled),
    href: (tag === 'a' || tag === 'area') ? String(this.href || '') : '',
    download: !!(this.hasAttribute && this.hasAttribute('download'))
  };
}";

const HIT: &str = r"function (x, y) {
  const up = (node) => node.parentNode || node.host || null;
  const nearest = (node, names) => {
    for (let at = node; at; at = up(at)) {
      if (at.localName && names.includes(at.localName)) return at;
    }
    return null;
  };
  const submitter = (element) => {
    if (!element || !element.localName) return false;
    const type = String(element.type || '').toLowerCase();
    const control = (element.localName === 'button' && type === 'submit')
      || (element.localName === 'input' && (type === 'submit' || type === 'image'));
    return control && !!element.form;
  };
  const chain = [];
  for (let view = window; view !== view.parent; view = view.parent) {
    let owner = null;
    try { owner = view.frameElement; } catch (error) { owner = null; }
    if (!owner) break;
    chain.unshift(owner);
  }
  let left = x;
  let top = y;
  for (const owner of chain) {
    if (owner.ownerDocument.elementFromPoint(left, top) !== owner) return { inside: false, submits: false };
    const box = owner.getBoundingClientRect();
    const style = owner.ownerDocument.defaultView.getComputedStyle(owner);
    left -= box.left + owner.clientLeft + (parseFloat(style.paddingLeft) || 0);
    top -= box.top + owner.clientTop + (parseFloat(style.paddingTop) || 0);
  }
  let hit = document.elementFromPoint(left, top);
  while (hit && hit.shadowRoot) {
    const inner = hit.shadowRoot.elementFromPoint(left, top);
    if (!inner || inner === hit) break;
    hit = inner;
  }
  if (!hit) return { inside: false, submits: false };
  const control = nearest(hit, ['button', 'input']);
  const label = nearest(hit, ['label']);
  let inside = false;
  for (let at = hit; at; at = up(at)) {
    if (at === this) { inside = true; break; }
  }
  return {
    inside: inside || (!!label && label.control === this),
    submits: submitter(control) || submitter(label ? label.control : null)
  };
}";

const FOCUSED: &str = r"function (replace) {
  let active = document.activeElement;
  while (active && active.shadowRoot && active.shadowRoot.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  const focused = active === this || (this.contains ? this.contains(active) : false);
  if (focused && replace) {
    if (typeof this.select === 'function') {
      this.select();
    } else {
      const range = document.createRange();
      range.selectNodeContents(this);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }
  return focused;
}";

const SELECT: &str = r"function (wanted) {
  if (this.localName !== 'select') return 'not-select';
  const tidy = (text) => String(text || '').replace(/\s+/g, ' ').trim();
  const options = Array.from(this.options);
  const chosen = [];
  for (const name of wanted) {
    const target = tidy(name);
    const option = options.find((item) => !item.disabled && tidy(item.label || item.text) === target)
      || options.find((item) => !item.disabled && item.value === name);
    if (!option) return 'missing';
    chosen.push(option);
  }
  if (!this.multiple && chosen.length !== 1) return 'missing';
  if (this.multiple) {
    for (const option of options) option.selected = chosen.includes(option);
  } else {
    this.selectedIndex = options.indexOf(chosen[0]);
  }
  this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  this.dispatchEvent(new Event('change', { bubbles: true }));
  return 'done';
}";

const SUBMIT: &str = r"function () {
  const form = this.localName === 'form' ? this : (this.form || (this.closest ? this.closest('form') : null));
  if (!form) return false;
  const type = String(this.type || '').toLowerCase();
  const own = this.form === form && ((this.localName === 'button' && type === 'submit')
    || (this.localName === 'input' && (type === 'submit' || type === 'image')));
  if (typeof form.requestSubmit === 'function') {
    form.requestSubmit(own ? this : null);
  } else {
    form.submit();
  }
  return true;
}";

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn broken(error: &CdpError) -> AppError {
    failed(AUTOMATION_FAILED).with_detail("cause", error.to_string())
}

fn decode<T: DeserializeOwned>(value: Value) -> Result<T, AppError> {
    serde_json::from_value(value)
        .map_err(|error| failed(AUTOMATION_FAILED).with_detail("cause", error.to_string()))
}

fn value_of<T: DeserializeOwned>(object: RemoteObject) -> Result<T, AppError> {
    decode(object.value.unwrap_or(Value::Null))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct History {
    current_index: usize,
    entries: Vec<HistoryEntry>,
}

#[derive(Debug, Deserialize)]
struct HistoryEntry {
    #[serde(default)]
    id: i64,
    url: String,
    #[serde(default)]
    title: String,
}

#[derive(Debug, Deserialize)]
struct AxTree {
    nodes: Vec<AxNode>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Navigated {
    frame_id: String,
    loader_id: Option<String>,
    error_text: Option<String>,
    #[serde(default)]
    is_download: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LifecycleEvent {
    frame_id: String,
    loader_id: String,
    name: String,
}

#[derive(Debug, Deserialize)]
struct Captured {
    data: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Viewport {
    client_width: f64,
    client_height: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LayoutMetrics {
    css_visual_viewport: Viewport,
}

#[derive(Debug, Deserialize)]
struct Quads {
    quads: Vec<Vec<f64>>,
}

#[derive(Debug, Deserialize)]
struct AddedScript {
    identifier: String,
}

#[derive(Debug, Deserialize)]
struct Hit {
    inside: bool,
    submits: bool,
}

struct Resolved {
    element: ElementRef,
    object_id: String,
}

fn pixels(value: f64) -> u64 {
    if value.is_finite() && value > 0.0 {
        value.round() as u64
    } else {
        0
    }
}

fn center(quad: &[f64]) -> Option<(f64, f64)> {
    if quad.len() < 8 {
        return None;
    }
    let x = (quad[0] + quad[2] + quad[4] + quad[6]) / 4.0;
    let y = (quad[1] + quad[3] + quad[5] + quad[7]) / 4.0;
    (x.is_finite() && y.is_finite()).then_some((x, y))
}

fn candidates(quads: &[Vec<f64>]) -> Vec<(f64, f64)> {
    let mut points: Vec<(f64, f64)> = quads.iter().filter_map(|quad| center(quad)).collect();
    if let Some((quad, (x, y))) = quads
        .iter()
        .find_map(|quad| center(quad).map(|middle| (quad, middle)))
    {
        points.extend(
            quad.as_chunks::<2>()
                .0
                .iter()
                .map(|corner| (f64::midpoint(corner[0], x), f64::midpoint(corner[1], y))),
        );
    }
    points.truncate(8);
    points
}

pub struct Session {
    cdp: CdpClient,
    enabled: tokio::sync::Mutex<bool>,
    handles: Mutex<ObservedHandles>,
    presence: tokio::sync::Mutex<Option<String>>,
    cursor: Mutex<Option<(f64, f64)>>,
    dialog: watch::Sender<bool>,
    watching: Mutex<bool>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub id: String,
    pub loader_id: String,
    pub url: String,
}

impl Document {
    fn same_page(&self, other: &Self) -> bool {
        self.id == other.id
            && self.loader_id == other.loader_id
            && site_origin(&self.url) == site_origin(&other.url)
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DocumentReply {
    frame_tree: DocumentTree,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DocumentTree {
    frame: Document,
    #[serde(default)]
    child_frames: Vec<DocumentTree>,
}

impl DocumentTree {
    fn same_site_frames(&self) -> Vec<(String, Option<String>)> {
        let origin = site_origin(&self.frame.url);
        let mut found = Vec::new();
        let mut waiting: Vec<(&Self, Option<String>)> = self
            .child_frames
            .iter()
            .rev()
            .map(|child| (child, None))
            .collect();
        while let Some((tree, parent)) = waiting.pop() {
            if found.len() == FRAMES_MAX {
                break;
            }
            if origin.is_none() || site_origin(&tree.frame.url) != origin {
                continue;
            }
            found.push((tree.frame.id.clone(), parent));
            waiting.extend(
                tree.child_frames
                    .iter()
                    .rev()
                    .map(|child| (child, Some(tree.frame.id.clone()))),
            );
        }
        found
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FrameOwner {
    backend_node_id: i64,
}

struct ObservedHandles {
    document: Option<Document>,
    handles: Handles,
}

impl ObservedHandles {
    fn shows(&self, document: &Document) -> bool {
        self.document
            .as_ref()
            .is_some_and(|observed| observed.same_page(document))
    }

    fn observe(&mut self, document: Document) -> &mut Handles {
        if !self.shows(&document) {
            self.handles.clear();
        }
        self.document = Some(document);
        &mut self.handles
    }
}

impl Session {
    fn new(cdp: CdpClient, handles: Handles) -> Self {
        Self {
            cdp,
            enabled: tokio::sync::Mutex::new(false),
            handles: Mutex::new(ObservedHandles {
                document: None,
                handles,
            }),
            presence: tokio::sync::Mutex::new(None),
            cursor: Mutex::default(),
            dialog: watch::channel(false).0,
            watching: Mutex::default(),
        }
    }

    fn watch_dialogs(&self) -> Result<(), AppError> {
        {
            let mut watching = lock(&self.watching);
            if *watching {
                return Ok(());
            }
            *watching = true;
        }
        let mut opened = self
            .cdp
            .subscribe(DIALOG_OPENED)
            .map_err(|error| broken(&error))?;
        let mut closed = self
            .cdp
            .subscribe(DIALOG_CLOSED)
            .map_err(|error| broken(&error))?;
        let dialog = self.dialog.clone();
        tokio::spawn(async move {
            loop {
                let open = tokio::select! {
                    event = opened.next() => event.map(|_| true),
                    event = closed.next() => event.map(|_| false),
                };
                match open {
                    Some(open) => {
                        dialog.send_replace(open);
                    }
                    None => break,
                }
            }
        });
        Ok(())
    }

    pub fn close(&self) {
        self.cdp.close();
    }

    pub async fn document(&self) -> Result<Document, AppError> {
        let reply: DocumentReply = decode(self.send("Page.getFrameTree", json!({})).await?)?;
        Ok(reply.frame_tree.frame)
    }

    pub fn target(&self, handle: &str, document: Option<&Document>) -> Option<ElementTarget> {
        let observed = lock(&self.handles);
        if document.is_some_and(|document| !observed.shows(document)) {
            return None;
        }
        observed.handles.get(handle).map(|element| ElementTarget {
            origin: element.origin.clone(),
            role: element.role.clone(),
            name: element.name.clone(),
        })
    }

    async fn send(&self, method: &str, params: Value) -> Result<Value, AppError> {
        self.raw(method, params)
            .await?
            .map_err(|error| broken(&error))
    }

    async fn raw(&self, method: &str, params: Value) -> Result<Result<Value, CdpError>, AppError> {
        self.unless_dialog(self.cdp.send(method, params)).await
    }

    async fn unless_dialog<T>(&self, work: impl Future<Output = T>) -> Result<T, AppError> {
        let mut dialog = self.dialog.subscribe();
        tokio::select! {
            biased;
            done = work => Ok(done),
            _ = dialog.wait_for(|open| *open) => Err(conflict(DIALOG_OPEN)),
        }
    }

    pub async fn ensure_enabled(&self) -> Result<(), AppError> {
        let mut enabled = self.enabled.lock().await;
        if *enabled {
            return Ok(());
        }
        self.watch_dialogs()?;
        for domain in DOMAINS {
            self.send(&format!("{domain}.enable"), json!({})).await?;
        }
        *enabled = true;
        Ok(())
    }

    pub async fn present(&self, shown: bool) -> Result<(), AppError> {
        let mut script = self.presence.lock().await;
        if shown == script.is_some() {
            return Ok(());
        }
        if shown {
            self.ensure_enabled().await?;
            let added: AddedScript = decode(
                self.send(
                    "Page.addScriptToEvaluateOnNewDocument",
                    json!({ "source": presence_source(), "worldName": WORLD }),
                )
                .await?,
            )?;
            *script = Some(added.identifier);
            drop(script);
            self.cue(json!({ "op": "show" })).await;
        } else {
            if let Some(identifier) = script.take() {
                let _ = self
                    .cdp
                    .send(
                        "Page.removeScriptToEvaluateOnNewDocument",
                        json!({ "identifier": identifier }),
                    )
                    .await;
            }
            drop(script);
            *lock(&self.cursor) = None;
            self.cue(json!({ "op": "remove" })).await;
        }
        Ok(())
    }

    async fn presenting(&self) -> bool {
        self.presence.lock().await.is_some()
    }

    async fn cue(&self, command: Value) {
        let _ = async {
            let frame = self.cdp.main_frame().await?;
            let world = self.cdp.create_isolated_world(&frame, WORLD).await?;
            self.cdp
                .call_function_on(CallFunctionOn::new(*PRESENCE, world, vec![command]).awaiting())
                .await
        }
        .await;
    }

    async fn point(&self, x: f64, y: f64, press: bool) {
        if !self.presenting().await {
            return;
        }
        let from = lock(&self.cursor)
            .replace((x, y))
            .map_or(Value::Null, |(left, top)| json!([left, top]));
        self.cue(json!({ "op": "point", "x": x, "y": y, "press": press, "from": from }))
            .await;
    }

    async fn points(&self, backend: i64) -> Result<Vec<(f64, f64)>, AppError> {
        let _ = self
            .send(
                "DOM.scrollIntoViewIfNeeded",
                json!({ "backendNodeId": backend }),
            )
            .await;
        let quads: Quads = decode(
            self.send("DOM.getContentQuads", json!({ "backendNodeId": backend }))
                .await?,
        )?;
        let points = candidates(&quads.quads);
        if points.is_empty() {
            return Err(conflict(NOT_VISIBLE));
        }
        Ok(points)
    }

    async fn aim(&self, backend: i64) -> Result<(f64, f64), AppError> {
        self.points(backend).await.map(|points| points[0])
    }

    pub async fn end(&self) {
        let _ = self.present(false).await;
        let mut enabled = self.enabled.lock().await;
        if *enabled {
            for domain in DOMAINS.iter().rev() {
                let _ = self.cdp.send(&format!("{domain}.disable"), json!({})).await;
            }
            *enabled = false;
        }
        self.dialog.send_replace(false);
        let mut observed = lock(&self.handles);
        observed.handles.clear();
        observed.document = None;
    }

    pub async fn loaded(&self, document: &Document) -> Result<bool, AppError> {
        let world = self
            .cdp
            .create_isolated_world(&document.id, WORLD)
            .await
            .map_err(|error| broken(&error))?;
        let state = self
            .cdp
            .call_function_on(CallFunctionOn::new(LOADED, world, vec![]))
            .await
            .map_err(|error| broken(&error))?;
        value_of(state)
    }

    async fn history(&self) -> Result<History, AppError> {
        decode(self.send("Page.getNavigationHistory", json!({})).await?)
    }

    pub async fn neighbours(&self) -> Result<(Option<String>, Option<String>), AppError> {
        let history = self.history().await?;
        let url = |index: Option<usize>| {
            index
                .and_then(|index| history.entries.get(index))
                .map(|entry| entry.url.clone())
        };
        Ok((
            url(history.current_index.checked_sub(1)),
            url(history.current_index.checked_add(1)),
        ))
    }

    pub async fn travel(&self, step: HistoryStep, expected: &str) -> Result<PageState, AppError> {
        self.ensure_enabled().await?;
        let history = self.history().await?;
        let index = match step {
            HistoryStep::Back => history.current_index.checked_sub(1),
            HistoryStep::Forward => history.current_index.checked_add(1),
        };
        let entry = index
            .and_then(|index| history.entries.get(index))
            .filter(|entry| entry.url == expected)
            .ok_or_else(|| conflict(NO_HISTORY))?;
        self.send(
            "Page.navigateToHistoryEntry",
            json!({ "entryId": entry.id }),
        )
        .await?;
        let arrived: Result<(), AppError> = tokio::time::timeout(LOAD_TIMEOUT, async {
            loop {
                let now = self.history().await?;
                if now
                    .entries
                    .get(now.current_index)
                    .is_some_and(|current| current.id == entry.id)
                {
                    return Ok(());
                }
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
        })
        .await
        .map_err(|_| failed(NAVIGATION_FAILED))?;
        arrived?;
        self.settle().await;
        self.page().await
    }

    pub async fn settle(&self) {
        let _ = tokio::time::timeout(Duration::from_secs(5), async {
            tokio::time::sleep(Duration::from_millis(300)).await;
            loop {
                let Ok(document) = self.document().await else {
                    return;
                };
                if matches!(self.loaded(&document).await, Ok(true)) {
                    return;
                }
                tokio::time::sleep(Duration::from_millis(150)).await;
            }
        })
        .await;
    }

    pub async fn page(&self) -> Result<PageState, AppError> {
        let history = self.history().await?;
        Ok(history
            .entries
            .into_iter()
            .nth(history.current_index)
            .map(|entry| PageState {
                url: entry.url,
                title: entry.title,
            })
            .unwrap_or_default())
    }

    pub async fn navigate(&self, url: &str) -> Result<PageState, AppError> {
        let url = navigation_url(url).map_err(|_| refused(BLOCKED_ADDRESS))?;
        self.ensure_enabled().await?;
        let mut loaded = self
            .cdp
            .subscribe("Page.lifecycleEvent")
            .map_err(|error| broken(&error))?;
        self.send("Page.setLifecycleEventsEnabled", json!({ "enabled": true }))
            .await?;
        let navigated: Navigated =
            decode(self.send("Page.navigate", json!({ "url": url })).await?)?;
        if let Some(error) = navigated.error_text.filter(|text| !text.is_empty()) {
            return Err(failed(NAVIGATION_FAILED).with_detail("cause", error));
        }
        if navigated.is_download {
            return Err(failed(NAVIGATION_FAILED));
        }
        if let Some(loader) = navigated.loader_id {
            tokio::time::timeout(LOAD_TIMEOUT, async {
                while let Some(event) = loaded.next_as::<LifecycleEvent>().await {
                    let event = event.map_err(|error| broken(&error))?;
                    if event.name == "load"
                        && event.loader_id == loader
                        && event.frame_id == navigated.frame_id
                    {
                        return Ok(());
                    }
                }
                Err(failed(NAVIGATION_FAILED))
            })
            .await
            .map_err(|_| failed(NAVIGATION_FAILED))??;
        }
        self.page().await
    }

    async fn tree(&self) -> Result<(PageState, Document, Vec<AxNode>), AppError> {
        self.ensure_enabled().await?;
        let reply: DocumentReply = decode(self.send("Page.getFrameTree", json!({})).await?)?;
        let page = self.page().await?;
        let tree: AxTree = decode(self.send("Accessibility.getFullAXTree", json!({})).await?)?;
        let mut frames = Vec::new();
        for (frame, parent) in reply.frame_tree.same_site_frames() {
            if let Ok(nodes) = self.frame_nodes(&frame, parent).await {
                frames.push(nodes);
            }
        }
        Ok((
            page,
            reply.frame_tree.frame,
            page::merge_frames(tree.nodes, frames),
        ))
    }

    async fn frame_nodes(
        &self,
        frame: &str,
        parent: Option<String>,
    ) -> Result<FrameNodes, AppError> {
        let owner: FrameOwner = decode(
            self.send("DOM.getFrameOwner", json!({ "frameId": frame }))
                .await?,
        )?;
        let tree: AxTree = decode(
            self.send("Accessibility.getFullAXTree", json!({ "frameId": frame }))
                .await?,
        )?;
        Ok(FrameNodes {
            frame: frame.to_owned(),
            parent,
            owner: Some(owner.backend_node_id),
            nodes: tree.nodes,
        })
    }

    pub async fn read_page(&self, from_line: usize) -> Result<PageSnapshot, AppError> {
        let (page, document, nodes) = self.tree().await?;
        let origin = site_origin(&document.url);
        let mut observed = lock(&self.handles);
        let handles = observed.observe(document);
        let outline = match &origin {
            Some(origin) => page::outline_from(&nodes, Some((origin, handles)), from_line),
            None => page::outline_from(&nodes, None, from_line),
        };
        Ok(PageSnapshot {
            page,
            text: outline.text,
            elements: outline.elements,
            truncated: outline.truncated,
            next_line: outline.next_line,
        })
    }

    pub async fn find(&self, query: &str, role: Option<&str>) -> Result<PageMatches, AppError> {
        let (page, document, nodes) = self.tree().await?;
        let origin = site_origin(&document.url);
        let mut observed = lock(&self.handles);
        let handles = observed.observe(document);
        let (matches, total) = match origin {
            Some(origin) => {
                let found = page::find(&nodes, &origin, handles, query, role);
                (found.matches, found.total)
            }
            None => (Vec::new(), 0),
        };
        Ok(PageMatches {
            page,
            matches,
            total,
        })
    }

    pub async fn scroll(
        &self,
        direction: zvs_host::browser::automation::ScrollDirection,
        expected: &Document,
    ) -> Result<(), AppError> {
        use zvs_host::browser::automation::{BROWSER_TARGET_CHANGED, ScrollDirection};

        self.ensure_enabled().await?;
        let metrics: LayoutMetrics = decode(self.send("Page.getLayoutMetrics", json!({})).await?)?;
        let viewport = metrics.css_visual_viewport;
        if viewport.client_width <= 0.0 || viewport.client_height <= 0.0 {
            return Err(conflict(NOT_VISIBLE));
        }
        if self.document().await? != *expected {
            return Err(conflict(BROWSER_TARGET_CHANGED));
        }
        let sign = match direction {
            ScrollDirection::Up => -1.0,
            ScrollDirection::Down => 1.0,
        };
        self.send(
            "Input.dispatchMouseEvent",
            json!({
                "type": "mouseWheel",
                "x": viewport.client_width / 2.0,
                "y": viewport.client_height / 2.0,
                "deltaX": 0,
                "deltaY": sign * viewport.client_height * 0.8,
            }),
        )
        .await?;
        tokio::time::sleep(SCROLL_SETTLE).await;
        Ok(())
    }

    pub async fn screenshot(&self) -> Result<PageScreenshot, AppError> {
        self.ensure_enabled().await?;
        let page = self.page().await?;
        let metrics: LayoutMetrics = decode(self.send("Page.getLayoutMetrics", json!({})).await?)?;
        let presenting = self.presenting().await;
        if presenting {
            self.cue(json!({ "op": "hide" })).await;
        }
        let captured = self
            .send(
                "Page.captureScreenshot",
                json!({ "format": "jpeg", "quality": SCREENSHOT_QUALITY }),
            )
            .await;
        if presenting {
            self.cue(json!({ "op": "show" })).await;
        }
        let captured: Captured = decode(captured?)?;
        Ok(PageScreenshot {
            page,
            mime_type: "image/jpeg".to_owned(),
            width: pixels(metrics.css_visual_viewport.client_width),
            height: pixels(metrics.css_visual_viewport.client_height),
            data: captured.data,
        })
    }

    fn observed_element(&self, handle: &str, document: &Document) -> Result<ElementRef, AppError> {
        let observed = lock(&self.handles);
        let element = observed
            .handles
            .get(handle)
            .ok_or_else(|| conflict(UNKNOWN_HANDLE))?;
        if !observed.shows(document) {
            return Err(conflict(STALE_HANDLE));
        }
        Ok(element.clone())
    }

    async fn resolve(&self, handle: &str) -> Result<Resolved, AppError> {
        self.ensure_enabled().await?;
        let document = self.document().await?;
        let element = self.observed_element(handle, &document)?;
        let world = self
            .unless_dialog(
                self.cdp
                    .create_isolated_world(element.frame.as_deref().unwrap_or(&document.id), WORLD),
            )
            .await?
            .map_err(|error| match error {
                CdpError::Protocol { .. } if element.frame.is_some() => conflict(STALE_HANDLE),
                other => broken(&other),
            })?;
        let object_id = self
            .unless_dialog(
                self.cdp
                    .resolve_node(element.backend_node_id, world, OBJECT_GROUP),
            )
            .await?
            .map_err(|error| match error {
                CdpError::Protocol { .. } => conflict(STALE_HANDLE),
                other => broken(&other),
            })?;
        Ok(Resolved { element, object_id })
    }

    async fn call<T: DeserializeOwned>(
        &self,
        resolved: &Resolved,
        declaration: &'static str,
        arguments: Vec<Value>,
    ) -> Result<T, AppError> {
        let object = self
            .unless_dialog(
                self.cdp
                    .call_on_object(&resolved.object_id, declaration, arguments),
            )
            .await?
            .map_err(|error| broken(&error))?;
        value_of(object)
    }

    async fn facts(&self, resolved: &Resolved) -> Result<FieldFacts, AppError> {
        let mut facts: FieldFacts = self.call(resolved, FACTS, Vec::new()).await?;
        if !resolved.element.name.is_empty() {
            if !facts.label.is_empty() {
                facts.label.push(' ');
            }
            facts.label.push_str(&resolved.element.name);
        }
        Ok(facts)
    }

    async fn reachable(&self, resolved: &Resolved) -> Result<(f64, f64, Hit), AppError> {
        for (x, y) in self.points(resolved.element.backend_node_id).await? {
            let hit: Hit = self.call(resolved, HIT, vec![json!(x), json!(y)]).await?;
            if hit.inside {
                return Ok((x, y, hit));
            }
        }
        Err(refused(OBSCURED))
    }

    async fn press(&self, resolved: &Resolved, gesture: ClickGesture) -> Result<(), AppError> {
        let (x, y, hit) = self.reachable(resolved).await?;
        let presses = match gesture {
            ClickGesture::Hover => 0,
            ClickGesture::Click => 1,
            ClickGesture::Double => 2,
        };
        if hit.submits && presses > 0 {
            return Err(refused(SUBMITS_FORM));
        }
        self.point(x, y, presses > 0).await;
        self.send(
            "Input.dispatchMouseEvent",
            json!({
                "type": "mouseMoved",
                "x": x,
                "y": y,
                "button": "none",
                "buttons": 0,
                "clickCount": 0,
            }),
        )
        .await?;
        for press in 1..=presses {
            for (kind, buttons) in [("mousePressed", 1), ("mouseReleased", 0)] {
                self.send(
                    "Input.dispatchMouseEvent",
                    json!({
                        "type": kind,
                        "x": x,
                        "y": y,
                        "button": "left",
                        "buttons": buttons,
                        "clickCount": press,
                    }),
                )
                .await?;
            }
        }
        Ok(())
    }

    async fn focus(&self, resolved: &Resolved, replace: bool) -> Result<(), AppError> {
        self.raw(
            "DOM.focus",
            json!({ "backendNodeId": resolved.element.backend_node_id }),
        )
        .await?
        .map_err(|error| match error {
            CdpError::Protocol { .. } => conflict(NOT_FOCUSABLE),
            other => broken(&other),
        })?;
        let focused: bool = self.call(resolved, FOCUSED, vec![json!(replace)]).await?;
        if !focused {
            return Err(refused(FOCUS_MOVED));
        }
        Ok(())
    }

    async fn open_facts(&self, resolved: &Resolved) -> Result<FieldFacts, AppError> {
        let facts = self.facts(resolved).await?;
        if let Some(field) = secret_field(&facts) {
            return Err(refused(field.message()));
        }
        if facts.disabled {
            return Err(conflict(ELEMENT_DISABLED));
        }
        Ok(facts)
    }

    async fn stroke(&self, key: &str, code: &str, number: u32, text: &str) -> Result<(), AppError> {
        for kind in ["keyDown", "keyUp"] {
            let mut params = json!({
                "type": kind,
                "key": key,
                "code": code,
                "windowsVirtualKeyCode": number,
            });
            if kind == "keyDown" && !text.is_empty() {
                params["text"] = json!(text);
            }
            self.send("Input.dispatchKeyEvent", params).await?;
        }
        Ok(())
    }

    pub async fn highlight(&self, handle: Option<&str>) -> Result<(), AppError> {
        let Some(handle) = handle else {
            if *self.enabled.lock().await {
                self.send("Overlay.hideHighlight", json!({})).await?;
            }
            return Ok(());
        };
        self.ensure_enabled().await?;
        let document = self.document().await?;
        let element = self.observed_element(handle, &document)?;
        self.send(
            "Overlay.highlightNode",
            json!({
                "backendNodeId": element.backend_node_id,
                "highlightConfig": {
                    "showInfo": false,
                    "contentColor": { "r": 133, "g": 170, "b": 214, "a": 0.12 },
                    "borderColor": { "r": 133, "g": 170, "b": 214, "a": 1.0 },
                },
            }),
        )
        .await
        .map(drop)
    }

    async fn release(&self) {
        self.cdp.release_group(OBJECT_GROUP).await;
    }

    pub async fn click(&self, handle: &str, gesture: ClickGesture) -> Result<PageState, AppError> {
        let resolved = self.resolve(handle).await?;
        let outcome = async {
            if gesture != ClickGesture::Hover {
                let facts = self.facts(&resolved).await?;
                if facts.submits {
                    return Err(refused(SUBMITS_FORM));
                }
                if facts.disabled {
                    return Err(conflict(ELEMENT_DISABLED));
                }
            }
            self.press(&resolved, gesture).await
        }
        .await;
        self.release().await;
        outcome?;
        self.page().await
    }

    pub async fn press_key(
        &self,
        handle: &str,
        key: PageKey,
        count: u8,
    ) -> Result<PageState, AppError> {
        let resolved = self.resolve(handle).await?;
        let outcome = async {
            let facts = self.open_facts(&resolved).await?;
            if key == PageKey::Space && facts.submits {
                return Err(refused(SUBMITS_FORM));
            }
            self.focus(&resolved, false).await?;
            self.open_facts(&resolved).await?;
            let (name, text) = if key == PageKey::Space {
                (" ", " ")
            } else {
                (key.name(), "")
            };
            for _ in 0..count {
                self.stroke(name, key.name(), key.code(), text).await?;
            }
            Ok(())
        }
        .await;
        self.release().await;
        outcome?;
        self.page().await
    }

    pub async fn select(&self, handle: &str, options: &[String]) -> Result<PageState, AppError> {
        let resolved = self.resolve(handle).await?;
        let outcome = async {
            self.open_facts(&resolved).await?;
            let state: String = self.call(&resolved, SELECT, vec![json!(options)]).await?;
            match state.as_str() {
                "done" => Ok(()),
                "missing" => Err(conflict(NO_SUCH_OPTION)),
                _ => Err(conflict(NOT_A_SELECT)),
            }
        }
        .await;
        self.release().await;
        outcome?;
        self.page().await
    }

    pub async fn type_text(
        &self,
        handle: &str,
        text: &str,
        replace: bool,
    ) -> Result<PageState, AppError> {
        let resolved = self.resolve(handle).await?;
        let outcome = async {
            let facts = self.facts(&resolved).await?;
            if let Some(field) = secret_field(&facts) {
                return Err(refused(field.message()));
            }
            if !facts.editable {
                return Err(conflict(NOT_EDITABLE));
            }
            if facts.disabled || facts.read_only {
                return Err(conflict(ELEMENT_DISABLED));
            }
            if self.presenting().await
                && let Ok((x, y)) = self.aim(resolved.element.backend_node_id).await
            {
                self.point(x, y, true).await;
            }
            self.focus(&resolved, replace).await?;
            self.open_facts(&resolved).await?;
            if text.is_empty() {
                self.stroke("Backspace", "Backspace", 8, "").await?;
            } else {
                self.send("Input.insertText", json!({ "text": text }))
                    .await?;
            }
            Ok(())
        }
        .await;
        self.release().await;
        outcome?;
        self.page().await
    }

    pub async fn submit(&self, handle: &str, press_enter: bool) -> Result<PageState, AppError> {
        let resolved = self.resolve(handle).await?;
        if press_enter {
            let outcome = async {
                self.open_facts(&resolved).await?;
                self.focus(&resolved, false).await?;
                self.open_facts(&resolved).await?;
                self.stroke("Enter", "Enter", 13, "\r").await
            }
            .await;
            self.release().await;
            outcome?;
            return self.page().await;
        }
        let outcome = self.call::<bool>(&resolved, SUBMIT, Vec::new()).await;
        self.release().await;
        if !outcome? {
            return Err(conflict(NO_FORM));
        }
        self.page().await
    }

    pub async fn download(
        &self,
        handle: &str,
        downloads: &Downloads,
        label: &str,
        cancel: &CancellationToken,
    ) -> Result<DownloadedFile, AppError> {
        let resolved = self.resolve(handle).await?;
        let pressed = async {
            let facts = self.facts(&resolved).await?;
            if !is_web_url(&facts.href) {
                return Err(conflict(NOT_A_LINK));
            }
            let armed = downloads.arm(label);
            self.press(&resolved, ClickGesture::Click).await?;
            Ok(armed)
        }
        .await;
        self.release().await;
        let (started, finished) = match pressed {
            Ok(armed) => armed,
            Err(error) => {
                downloads.disarm(label);
                return Err(error);
            }
        };
        let began = tokio::select! {
            started = tokio::time::timeout(DOWNLOAD_START, started) => started.ok().and_then(Result::ok),
            () = cancel.cancelled() => {
                downloads.disarm(label);
                return Err(cancelled());
            }
        };
        if began.is_none() {
            downloads.disarm(label);
            return Err(conflict(DOWNLOAD_NOT_STARTED));
        }
        let outcome = tokio::select! {
            outcome = tokio::time::timeout(DOWNLOAD_FINISH, finished) => outcome.ok().and_then(Result::ok),
            () = cancel.cancelled() => {
                downloads.disarm(label);
                return Err(cancelled());
            }
        };
        downloads.disarm(label);
        outcome.ok_or_else(|| failed(DOWNLOAD_FAILED))?
    }
}

type Finished = oneshot::Sender<Result<DownloadedFile, AppError>>;

struct Armed {
    started: Option<oneshot::Sender<()>>,
    finished: Option<Finished>,
    destination: Option<PathBuf>,
    url: String,
}

pub struct DownloadHooks {
    pub settings: BrowserSettings,
    pub history: BrowserDownloads,
    pub agent_busy: Arc<dyn Fn() -> bool + Send + Sync>,
    pub changed: Arc<dyn Fn() + Send + Sync>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingDownload {
    pub id: String,
    pub label: String,
    pub url: String,
    pub file_name: String,
    pub path: PathBuf,
    pub bytes: u64,
    pub ready: bool,
}

pub struct Downloads {
    folder: PathBuf,
    pending_dir: PathBuf,
    armed: Mutex<HashMap<String, Armed>>,
    pending: Mutex<Vec<PendingDownload>>,
    hooks: OnceLock<DownloadHooks>,
}

fn user_download_url(url: &str) -> bool {
    is_web_url(url) || url.starts_with("blob:http://") || url.starts_with("blob:https://")
}

fn url_host(url: &str) -> String {
    let inner = url.strip_prefix("blob:").unwrap_or(url);
    url::Url::parse(inner)
        .ok()
        .and_then(|parsed| parsed.host_str().map(str::to_owned))
        .unwrap_or_default()
}

impl Downloads {
    pub fn new(folder: PathBuf) -> Self {
        let pending_dir = folder.join(".zvs-pending");
        Self::with_pending(folder, pending_dir)
    }

    pub fn with_pending(folder: PathBuf, pending_dir: PathBuf) -> Self {
        let _ = std::fs::remove_dir_all(&pending_dir);
        Self {
            folder,
            pending_dir,
            armed: Mutex::default(),
            pending: Mutex::default(),
            hooks: OnceLock::new(),
        }
    }

    pub fn attach(&self, hooks: DownloadHooks) {
        let _ = self.hooks.set(hooks);
    }

    pub fn folder(&self) -> PathBuf {
        self.hooks
            .get()
            .and_then(|hooks| hooks.settings.get().download_dir)
            .map_or_else(|| self.folder.clone(), PathBuf::from)
    }

    pub fn asks(&self) -> bool {
        self.hooks
            .get()
            .is_some_and(|hooks| hooks.settings.get().ask_download)
    }

    fn changed(&self) {
        if let Some(hooks) = self.hooks.get() {
            (hooks.changed)();
        }
    }

    pub fn record(&self, record: &DownloadRecord) {
        if let Some(hooks) = self.hooks.get() {
            let _ = hooks.history.record(record);
        }
    }

    pub fn arm(
        &self,
        label: &str,
    ) -> (
        oneshot::Receiver<()>,
        oneshot::Receiver<Result<DownloadedFile, AppError>>,
    ) {
        let (started, began) = oneshot::channel();
        let (finished, done) = oneshot::channel();
        lock(&self.armed).insert(
            label.to_owned(),
            Armed {
                started: Some(started),
                finished: Some(finished),
                destination: None,
                url: String::new(),
            },
        );
        (began, done)
    }

    pub fn disarm(&self, label: &str) {
        lock(&self.armed).remove(label);
    }

    pub fn requested(&self, label: &str, url: &str, destination: &mut PathBuf) -> bool {
        let mut armed = lock(&self.armed);
        let Some(entry) = armed.get_mut(label) else {
            drop(armed);
            return self.requested_by_user(label, url, destination);
        };
        let folder = self.folder();
        if entry.started.is_none() || !is_web_url(url) || std::fs::create_dir_all(&folder).is_err()
        {
            return false;
        }
        let Some(started) = entry.started.take() else {
            return false;
        };
        let name = file_name(destination, url);
        let target = unique_destination(&folder, &name);
        destination.clone_from(&target);
        entry.destination = Some(target);
        url.clone_into(&mut entry.url);
        let _ = started.send(());
        true
    }

    fn requested_by_user(&self, label: &str, url: &str, destination: &mut PathBuf) -> bool {
        let Some(hooks) = self.hooks.get() else {
            return false;
        };
        if (hooks.agent_busy)() || !user_download_url(url) {
            return false;
        }
        let id = new_id().hyphenated().to_string();
        let folder = self.pending_dir.join(&id);
        if std::fs::create_dir_all(&folder).is_err() {
            return false;
        }
        let name = file_name(destination, url);
        let path = folder.join(&name);
        destination.clone_from(&path);
        lock(&self.pending).push(PendingDownload {
            id,
            label: label.to_owned(),
            url: url.to_owned(),
            file_name: name,
            path,
            bytes: 0,
            ready: false,
        });
        self.changed();
        true
    }

    pub fn finished(&self, label: &str, path: Option<&Path>, success: bool) {
        let mut armed = lock(&self.armed);
        let Some(entry) = armed.get_mut(label) else {
            drop(armed);
            self.finished_by_user(label, path, success);
            return;
        };
        let Some(expected) = entry.destination.clone() else {
            return;
        };
        let Some(reply) = entry.finished.take() else {
            return;
        };
        let url = entry.url.clone();
        drop(armed);
        let path = path.map_or(expected, Path::to_path_buf);
        let outcome = std::fs::metadata(&path)
            .ok()
            .filter(|metadata| success && metadata.is_file())
            .map(|metadata| DownloadedFile {
                file_name: path
                    .file_name()
                    .map(|name| name.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                path: path.to_string_lossy().into_owned(),
                bytes: metadata.len(),
            });
        if let Some(file) = &outcome {
            self.record(&DownloadRecord {
                url,
                file_name: file.file_name.clone(),
                path: Some(path.clone()),
                bytes: file.bytes,
                state: BrowserDownloadState::Done,
                agent: true,
            });
        } else if !url.is_empty() {
            self.record(&DownloadRecord {
                url,
                file_name: path.file_name().map_or_else(
                    || FALLBACK_NAME.to_owned(),
                    |name| name.to_string_lossy().into_owned(),
                ),
                path: None,
                bytes: 0,
                state: BrowserDownloadState::Failed,
                agent: true,
            });
        }
        let _ = reply.send(outcome.ok_or_else(|| failed(DOWNLOAD_FAILED)));
    }

    fn finished_by_user(&self, label: &str, path: Option<&Path>, success: bool) {
        let failed_entry = {
            let mut pending = lock(&self.pending);
            let Some(index) = pending
                .iter()
                .position(|entry| !entry.ready && path.is_some_and(|path| entry.path == path))
                .or_else(|| {
                    pending
                        .iter()
                        .position(|entry| !entry.ready && entry.label == label)
                })
            else {
                return;
            };
            let bytes = std::fs::metadata(&pending[index].path)
                .ok()
                .filter(|metadata| success && metadata.is_file())
                .map(|metadata| metadata.len());
            match bytes {
                Some(bytes) => {
                    pending[index].ready = true;
                    pending[index].bytes = bytes;
                    None
                }
                None => Some(pending.remove(index)),
            }
        };
        if let Some(entry) = failed_entry {
            self.forget(&entry);
            self.record(&DownloadRecord {
                url: entry.url,
                file_name: entry.file_name,
                path: None,
                bytes: 0,
                state: BrowserDownloadState::Failed,
                agent: false,
            });
        }
        self.changed();
    }

    pub fn pending_view(&self) -> Vec<BrowserPendingDownload> {
        lock(&self.pending)
            .iter()
            .map(|entry| BrowserPendingDownload {
                id: entry.id.clone(),
                file_name: entry.file_name.clone(),
                host: url_host(&entry.url),
                bytes: entry.bytes,
                ready: entry.ready,
            })
            .collect()
    }

    pub fn has_pending(&self) -> bool {
        !lock(&self.pending).is_empty()
    }

    pub fn take_ready(&self, id: &str) -> Option<PendingDownload> {
        let mut pending = lock(&self.pending);
        let index = pending
            .iter()
            .position(|entry| entry.id == id && entry.ready)?;
        Some(pending.remove(index))
    }

    fn forget(&self, entry: &PendingDownload) {
        if let Some(folder) = entry.path.parent() {
            let _ = std::fs::remove_dir_all(folder);
        }
    }

    pub fn keep_at(&self, entry: &PendingDownload, target: &Path) -> Result<PathBuf, String> {
        let outcome = move_file(&entry.path, target).map_err(|error| error.to_string());
        self.forget(entry);
        let kept = outcome.is_ok();
        self.record(&DownloadRecord {
            url: entry.url.clone(),
            file_name: entry.file_name.clone(),
            path: kept.then(|| target.to_path_buf()),
            bytes: entry.bytes,
            state: if kept {
                BrowserDownloadState::Done
            } else {
                BrowserDownloadState::Failed
            },
            agent: false,
        });
        self.changed();
        outcome.map(|()| target.to_path_buf())
    }

    pub fn keep(&self, entry: &PendingDownload) -> Result<PathBuf, String> {
        let folder = self.folder();
        std::fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
        self.keep_at(entry, &unique_path(&folder, &entry.file_name))
    }

    pub fn discard(&self, entry: &PendingDownload) {
        self.forget(entry);
        self.record(&DownloadRecord {
            url: entry.url.clone(),
            file_name: entry.file_name.clone(),
            path: None,
            bytes: entry.bytes,
            state: BrowserDownloadState::Cancelled,
            agent: false,
        });
        self.changed();
    }

    pub fn discard_by_id(&self, id: &str) -> bool {
        let Some(entry) = self.take_ready(id) else {
            return false;
        };
        self.discard(&entry);
        true
    }
}

const RESERVED: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];
const FALLBACK_NAME: &str = "download";
const NAME_CHARS: usize = 120;

pub fn file_name(suggested: &Path, url: &str) -> String {
    let from_url = url::Url::parse(url).ok().and_then(|url| {
        url.path_segments()
            .and_then(|mut segments| segments.next_back().map(str::to_owned))
            .filter(|segment| !segment.is_empty())
    });
    let candidate = suggested
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .or(from_url)
        .unwrap_or_default();
    let cleaned: String = candidate
        .chars()
        .map(|character| {
            if character.is_control() || r#"<>:"/\|?*"#.contains(character) {
                '_'
            } else {
                character
            }
        })
        .collect();
    let trimmed = cleaned
        .trim()
        .trim_end_matches(['.', ' '])
        .trim_start_matches('.');
    let short: String = trimmed.chars().take(NAME_CHARS).collect();
    let stem = short
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    if short.is_empty() || RESERVED.contains(&stem.as_str()) {
        FALLBACK_NAME.to_owned()
    } else {
        short
    }
}

pub fn unique_destination(folder: &Path, name: &str) -> PathBuf {
    let path = Path::new(name);
    let stem = path
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_else(|| FALLBACK_NAME.to_owned());
    let extension = path
        .extension()
        .map(|extension| format!(".{}", extension.to_string_lossy()))
        .unwrap_or_default();
    let mut candidate = folder.join(name);
    let mut counter = 1;
    while candidate.exists() {
        candidate = folder.join(format!("{stem} ({counter}){extension}"));
        counter += 1;
    }
    candidate
}

#[derive(Default)]
pub struct Sessions(Mutex<HashMap<String, Arc<Session>>>);

impl Sessions {
    pub fn get(&self, label: &str) -> Option<Arc<Session>> {
        lock(&self.0).get(label).cloned()
    }

    pub fn open(&self, label: &str, connect: impl FnOnce() -> CdpClient) -> Arc<Session> {
        Arc::clone(
            lock(&self.0)
                .entry(label.to_owned())
                .or_insert_with(|| Arc::new(Session::new(connect(), Handles::for_tab(label)))),
        )
    }

    pub fn all(&self) -> Vec<Arc<Session>> {
        lock(&self.0).values().cloned().collect()
    }

    pub fn detach(&self, label: &str) {
        if let Some(session) = lock(&self.0).remove(label) {
            session.close();
        }
    }

    pub fn clear(&self) {
        for (_, session) in lock(&self.0).drain() {
            session.close();
        }
    }
}

#[cfg(test)]
mod tests;
