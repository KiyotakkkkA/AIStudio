#![allow(unsafe_code)]

use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use ::windows::Win32::Foundation::{HWND, RECT};
use ::windows::Win32::Graphics::Gdi::{
    CombineRgn, CreateRectRgnIndirect, CreateRoundRectRgn, DeleteObject, RGN_AND, RGN_DIFF,
    RGN_ERROR, SetWindowRgn,
};
use ::windows::Win32::System::Com::IStream;
use ::windows::Win32::UI::Input::KeyboardAndMouse::{
    GetKeyState, VIRTUAL_KEY, VK_CONTROL, VK_MENU, VK_SHIFT,
};
use ::windows::Win32::UI::WindowsAndMessaging::GetClientRect;
use ::windows::core::{BOOL, Error, HSTRING, Interface, PCWSTR, PWSTR, w};
use tauri::webview::PlatformWebview;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG, COREWEBVIEW2_KEY_EVENT_KIND,
    COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN, COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN,
    COREWEBVIEW2_NAVIGATION_KIND, COREWEBVIEW2_NAVIGATION_KIND_BACK_OR_FORWARD,
    COREWEBVIEW2_PRINT_DIALOG_KIND_BROWSER, COREWEBVIEW2_WEB_ERROR_STATUS,
    COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED, COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN,
    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL, COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_DOCUMENT,
    ICoreWebView2, ICoreWebView2_2, ICoreWebView2_8, ICoreWebView2_13, ICoreWebView2_15,
    ICoreWebView2_16, ICoreWebView2_22, ICoreWebView2BrowserExtensionList, ICoreWebView2Cookie,
    ICoreWebView2CookieList, ICoreWebView2File, ICoreWebView2NavigationStartingEventArgs,
    ICoreWebView2NavigationStartingEventArgs3, ICoreWebView2Profile, ICoreWebView2Profile2,
    ICoreWebView2Profile6, ICoreWebView2Profile7, ICoreWebView2Settings2,
    ICoreWebView2WebMessageReceivedEventArgs2,
};
use webview2_com::{
    AcceleratorKeyPressedEventHandler, BrowserExtensionRemoveCompletedHandler,
    CallDevToolsProtocolMethodCompletedHandler, ClearBrowsingDataCompletedHandler,
    DOMContentLoadedEventHandler, DevToolsProtocolEventReceivedEventHandler,
    DocumentTitleChangedEventHandler, FaviconChangedEventHandler, GetCookiesCompletedHandler,
    GetFaviconCompletedHandler, HistoryChangedEventHandler,
    IsDocumentPlayingAudioChangedEventHandler, IsMutedChangedEventHandler,
    NavigationCompletedEventHandler, NavigationStartingEventHandler, ProcessFailedEventHandler,
    ProfileAddBrowserExtensionCompletedHandler, ProfileGetBrowserExtensionsCompletedHandler,
    SourceChangedEventHandler, WebMessageReceivedEventHandler, WebResourceRequestedEventHandler,
    WindowCloseRequestedEventHandler, ZoomFactorChangedEventHandler, take_pwstr,
};
use zvs_contract::SITE_ICON_BYTES_MAX;
use zvs_host::browser::is_web_url;

use crate::browser::bearer::Sighting;
use crate::browser::cdp::{CdpEventSink, CdpReply};
use crate::browser::cookies::CookieMeta;
use crate::browser::model::{LoadFailure, PageSignal, PageSnapshot, shortcut};

pub type SignalSink = Arc<dyn Fn(PageSignal) + Send + Sync>;
pub type SightingSink = Arc<dyn Fn(Sighting) + Send + Sync>;
pub type CookieReply = Box<dyn FnOnce(Result<Vec<CookieMeta>, String>)>;
pub type CookieFilter = Box<dyn Fn(&CookieMeta) -> bool + Send>;
pub type DoneReply = Box<dyn FnOnce(Result<(), String>)>;

const HOST_SCRIPT_IDS: u32 = 64;
const BLANK: &str = "about:blank";
const SRCDOC: &str = "about:srcdoc";

fn core(platform: &PlatformWebview) -> ::windows::core::Result<ICoreWebView2> {
    unsafe { platform.controller().CoreWebView2() }
}

fn string(read: impl FnOnce(*mut PWSTR) -> ::windows::core::Result<()>) -> String {
    let mut value = PWSTR::null();
    if read(&raw mut value).is_err() {
        return String::new();
    }
    take_pwstr(value)
}

pub(crate) fn enable_chat_file_drop(
    platform: &PlatformWebview,
    origin: tauri::Url,
) -> ::windows::core::Result<()> {
    const MESSAGE: &str = "zvs:chat-file-drop";
    let webview = core(platform)?;
    let handler = WebMessageReceivedEventHandler::create(Box::new(move |sender, args| {
        let (Some(sender), Some(args)) = (sender, args) else {
            return Ok(());
        };
        let message = string(|value| unsafe { args.TryGetWebMessageAsString(value) });
        if message != MESSAGE {
            return Ok(());
        }
        let source = string(|value| unsafe { args.Source(value) });
        if !tauri::Url::parse(&source)
            .is_ok_and(|source| crate::window::same_origin(&source, &origin))
        {
            return Ok(());
        }

        let args = args.cast::<ICoreWebView2WebMessageReceivedEventArgs2>()?;
        let objects = unsafe { args.AdditionalObjects()? };
        let mut count = 0;
        unsafe { objects.Count(&raw mut count)? };
        let paths: Vec<_> = (0..count)
            .filter_map(|index| unsafe { objects.GetValueAtIndex(index).ok() })
            .filter_map(|object| object.cast::<ICoreWebView2File>().ok())
            .map(|file| string(|value| unsafe { file.Path(value) }))
            .filter(|path| std::path::Path::new(path).is_absolute())
            .collect();
        let reply = serde_json::json!({ "type": MESSAGE, "paths": paths });
        unsafe { sender.PostWebMessageAsJson(&HSTRING::from(reply.to_string())) }
    }));
    let mut token = 0;
    unsafe { webview.add_WebMessageReceived(&handler, &raw mut token) }
}

fn flag(read: impl FnOnce(*mut BOOL) -> ::windows::core::Result<()>) -> bool {
    let mut value = BOOL::default();
    read(&raw mut value).is_ok() && value.as_bool()
}

fn snapshot(webview: &ICoreWebView2) -> PageSnapshot {
    unsafe {
        PageSnapshot {
            url: string(|value| webview.Source(value)),
            title: string(|value| webview.DocumentTitle(value)),
            can_go_back: flag(|value| webview.CanGoBack(value)),
            can_go_forward: flag(|value| webview.CanGoForward(value)),
        }
    }
}

fn starting_uri(args: &ICoreWebView2NavigationStartingEventArgs) -> String {
    unsafe { string(|value| args.Uri(value)) }
}

fn is_history(args: &ICoreWebView2NavigationStartingEventArgs) -> bool {
    let Ok(args) = args.cast::<ICoreWebView2NavigationStartingEventArgs3>() else {
        return false;
    };
    let mut kind = COREWEBVIEW2_NAVIGATION_KIND::default();
    unsafe { args.NavigationKind(&raw mut kind) }.is_ok()
        && kind == COREWEBVIEW2_NAVIGATION_KIND_BACK_OR_FORWARD
}

pub fn failure(status: COREWEBVIEW2_WEB_ERROR_STATUS, history: bool) -> LoadFailure {
    if status == COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED {
        LoadFailure::Aborted
    } else if status == COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN && history {
        LoadFailure::CacheMiss
    } else {
        LoadFailure::Other(status.0)
    }
}

pub fn allowed_main(uri: &str) -> bool {
    is_web_url(uri) || uri == BLANK
}

pub fn allowed_frame(uri: &str) -> bool {
    is_web_url(uri) || uri == BLANK || uri == SRCDOC
}

pub fn strip_host_bridge(platform: &PlatformWebview) -> ::windows::core::Result<()> {
    let webview = core(platform)?;
    for id in 1..=HOST_SCRIPT_IDS {
        let _ = unsafe {
            webview.RemoveScriptToExecuteOnDocumentCreated(&HSTRING::from(id.to_string()))
        };
    }
    unsafe { webview.Settings()?.SetIsWebMessageEnabled(false) }
}

pub fn observe_site(platform: &PlatformWebview, sink: SignalSink) -> ::windows::core::Result<()> {
    let webview = core(platform)?;
    let history = Arc::new(AtomicBool::new(false));
    let mut token = 0_i64;
    unsafe {
        let (signal, started) = (Arc::clone(&sink), Arc::clone(&history));
        webview.add_NavigationStarting(
            &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let cancelled = flag(|value| args.Cancel(value));
                if cancelled || !allowed_main(&starting_uri(&args)) {
                    args.SetCancel(true)?;
                    signal(PageSignal::Blocked);
                    return Ok(());
                }
                started.store(is_history(&args), Ordering::SeqCst);
                signal(PageSignal::Started);
                Ok(())
            })),
            &raw mut token,
        )?;

        let signal = Arc::clone(&sink);
        webview.add_FrameNavigationStarting(
            &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                if !allowed_frame(&starting_uri(&args)) {
                    args.SetCancel(true)?;
                    signal(PageSignal::Blocked);
                }
                Ok(())
            })),
            &raw mut token,
        )?;

        let (signal, finished) = (Arc::clone(&sink), Arc::clone(&history));
        webview.add_NavigationCompleted(
            &NavigationCompletedEventHandler::create(Box::new(move |sender, args| {
                let Some(args) = args else { return Ok(()) };
                let failed = if flag(|value| args.IsSuccess(value)) {
                    None
                } else {
                    let mut status = COREWEBVIEW2_WEB_ERROR_STATUS::default();
                    args.WebErrorStatus(&raw mut status)?;
                    Some(failure(status, finished.load(Ordering::SeqCst)))
                };
                if let Some(sender) = sender {
                    signal(PageSignal::Snapshot(snapshot(&sender)));
                }
                signal(PageSignal::Finished(failed));
                Ok(())
            })),
            &raw mut token,
        )?;

        let signal = Arc::clone(&sink);
        webview.add_SourceChanged(
            &SourceChangedEventHandler::create(Box::new(move |sender, _| {
                if let Some(sender) = sender {
                    signal(PageSignal::Snapshot(snapshot(&sender)));
                }
                Ok(())
            })),
            &raw mut token,
        )?;

        let signal = Arc::clone(&sink);
        webview.add_HistoryChanged(
            &HistoryChangedEventHandler::create(Box::new(move |sender, _| {
                if let Some(sender) = sender {
                    signal(PageSignal::Snapshot(snapshot(&sender)));
                }
                Ok(())
            })),
            &raw mut token,
        )?;

        let signal = Arc::clone(&sink);
        webview.add_DocumentTitleChanged(
            &DocumentTitleChangedEventHandler::create(Box::new(move |sender, _| {
                if let Some(sender) = sender {
                    signal(PageSignal::Snapshot(snapshot(&sender)));
                }
                Ok(())
            })),
            &raw mut token,
        )?;

        let signal = Arc::clone(&sink);
        webview.cast::<ICoreWebView2_2>()?.add_DOMContentLoaded(
            &DOMContentLoadedEventHandler::create(Box::new(move |_, _| {
                signal(PageSignal::Interactive);
                Ok(())
            })),
            &raw mut token,
        )?;

        let signal = Arc::clone(&sink);
        webview.add_ProcessFailed(
            &ProcessFailedEventHandler::create(Box::new(move |_, _| {
                signal(PageSignal::Crashed);
                Ok(())
            })),
            &raw mut token,
        )?;

        webview.add_WindowCloseRequested(
            &WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
                sink(PageSignal::CloseRequested);
                Ok(())
            })),
            &raw mut token,
        )?;
    }
    Ok(())
}

fn read_icon(stream: &IStream) -> Option<Vec<u8>> {
    let mut icon = Vec::new();
    let mut chunk = [0_u8; 4096];
    loop {
        let mut read = 0_u32;
        let status = unsafe {
            stream.Read(
                chunk.as_mut_ptr().cast(),
                u32::try_from(chunk.len()).ok()?,
                Some(&raw mut read),
            )
        };
        status.ok().ok()?;
        if read == 0 {
            break;
        }
        icon.extend_from_slice(chunk.get(..usize::try_from(read).ok()?)?);
        if icon.len() > SITE_ICON_BYTES_MAX {
            return None;
        }
    }
    (!icon.is_empty()).then_some(icon)
}

fn audio(webview: &ICoreWebView2) -> Option<PageSignal> {
    let webview = webview.cast::<ICoreWebView2_8>().ok()?;
    Some(PageSignal::Audio {
        muted: flag(|value| unsafe { webview.IsMuted(value) }),
        audible: flag(|value| unsafe { webview.IsDocumentPlayingAudio(value) }),
    })
}

fn pressed(key: VIRTUAL_KEY) -> bool {
    unsafe { GetKeyState(i32::from(key.0)) < 0 }
}

pub fn observe_tab(platform: &PlatformWebview, sink: SignalSink) -> ::windows::core::Result<()> {
    let controller = platform.controller();
    let webview = core(platform)?;
    let mut token = 0_i64;
    unsafe {
        let signal = Arc::clone(&sink);
        controller.add_AcceleratorKeyPressed(
            &AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut kind = COREWEBVIEW2_KEY_EVENT_KIND::default();
                args.KeyEventKind(&raw mut kind)?;
                if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN
                    && kind != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN
                {
                    return Ok(());
                }
                let mut key = 0_u32;
                args.VirtualKey(&raw mut key)?;
                if let Some(shortcut) = shortcut(
                    key,
                    pressed(VK_CONTROL),
                    pressed(VK_SHIFT),
                    pressed(VK_MENU),
                ) {
                    args.SetHandled(true)?;
                    signal(PageSignal::Shortcut(shortcut));
                }
                Ok(())
            })),
            &raw mut token,
        )?;

        let signal = Arc::clone(&sink);
        controller.add_ZoomFactorChanged(
            &ZoomFactorChangedEventHandler::create(Box::new(move |sender, _| {
                let Some(sender) = sender else { return Ok(()) };
                let mut factor = 1.0_f64;
                sender.ZoomFactor(&raw mut factor)?;
                signal(PageSignal::Zoomed((factor * 100.0).round() as u16));
                Ok(())
            })),
            &raw mut token,
        )?;

        if let Ok(audible) = webview.cast::<ICoreWebView2_8>() {
            let signal = Arc::clone(&sink);
            audible.add_IsMutedChanged(
                &IsMutedChangedEventHandler::create(Box::new(move |sender, _| {
                    if let Some(change) = sender.as_ref().and_then(audio) {
                        signal(change);
                    }
                    Ok(())
                })),
                &raw mut token,
            )?;
            let signal = Arc::clone(&sink);
            audible.add_IsDocumentPlayingAudioChanged(
                &IsDocumentPlayingAudioChangedEventHandler::create(Box::new(move |sender, _| {
                    if let Some(change) = sender.as_ref().and_then(audio) {
                        signal(change);
                    }
                    Ok(())
                })),
                &raw mut token,
            )?;
        }

        if let Ok(icons) = webview.cast::<ICoreWebView2_15>() {
            icons.add_FaviconChanged(
                &FaviconChangedEventHandler::create(Box::new(move |sender, _| {
                    let Some(sender) = sender else { return Ok(()) };
                    let sender = sender.cast::<ICoreWebView2_15>()?;
                    if string(|value| sender.FaviconUri(value)).is_empty() {
                        sink(PageSignal::Icon(None));
                        return Ok(());
                    }
                    let signal = Arc::clone(&sink);
                    sender.GetFavicon(
                        COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG,
                        &GetFaviconCompletedHandler::create(Box::new(move |result, stream| {
                            let icon = result.ok().and(stream).as_ref().and_then(read_icon);
                            signal(PageSignal::Icon(icon));
                            Ok(())
                        })),
                    )
                })),
                &raw mut token,
            )?;
        }
    }
    Ok(())
}

pub fn stop(platform: &PlatformWebview) -> ::windows::core::Result<()> {
    unsafe { core(platform)?.Stop() }
}

pub fn print(platform: &PlatformWebview) -> ::windows::core::Result<()> {
    unsafe {
        core(platform)?
            .cast::<ICoreWebView2_16>()?
            .ShowPrintUI(COREWEBVIEW2_PRINT_DIALOG_KIND_BROWSER)
    }
}

pub fn set_muted(platform: &PlatformWebview, muted: bool) -> ::windows::core::Result<()> {
    unsafe { core(platform)?.cast::<ICoreWebView2_8>()?.SetIsMuted(muted) }
}

pub fn clip_to_rounded_frame(
    platform: &PlatformWebview,
    [left, top, right, bottom]: [i32; 4],
    radius: i32,
    hole: Option<([i32; 4], i32)>,
) -> ::windows::core::Result<()> {
    let controller = platform.controller();
    let mut host = HWND::default();
    let mut client = RECT::default();
    unsafe {
        controller.ParentWindow(&raw mut host)?;
        GetClientRect(host, &raw mut client)?;
        let diameter = radius.saturating_mul(2);
        let region = CreateRectRgnIndirect(&raw const client);
        if region.is_invalid() {
            return Err(Error::from_thread());
        }
        let frame = CreateRoundRectRgn(left, top, right + 1, bottom + 1, diameter, diameter);
        if frame.is_invalid() {
            let error = Error::from_thread();
            let _ = DeleteObject(region.into());
            return Err(error);
        }
        let intersection = CombineRgn(Some(region), Some(region), Some(frame), RGN_AND);
        let error = (intersection == RGN_ERROR).then(Error::from_thread);
        let _ = DeleteObject(frame.into());
        if let Some(error) = error {
            let _ = DeleteObject(region.into());
            return Err(error);
        }
        if let Some(([left, top, right, bottom], radius)) = hole {
            let diameter = radius.saturating_mul(2);
            let hole = CreateRoundRectRgn(left, top, right + 1, bottom + 1, diameter, diameter);
            if !hole.is_invalid() {
                let _ = CombineRgn(Some(region), Some(region), Some(hole), RGN_DIFF);
                let _ = DeleteObject(hole.into());
            }
        }
        if SetWindowRgn(host, Some(region), true) == 0 {
            let error = Error::from_thread();
            let _ = DeleteObject(region.into());
            return Err(error);
        }
    }
    Ok(())
}

pub fn go_back(platform: &PlatformWebview) -> ::windows::core::Result<()> {
    let webview = core(platform)?;
    unsafe {
        if flag(|value| webview.CanGoBack(value)) {
            webview.GoBack()?;
        }
    }
    Ok(())
}

pub fn go_forward(platform: &PlatformWebview) -> ::windows::core::Result<()> {
    let webview = core(platform)?;
    unsafe {
        if flag(|value| webview.CanGoForward(value)) {
            webview.GoForward()?;
        }
    }
    Ok(())
}

fn cookie_meta(cookie: &ICoreWebView2Cookie) -> CookieMeta {
    unsafe {
        let mut expires = -1.0;
        let _ = cookie.Expires(&raw mut expires);
        CookieMeta {
            domain: string(|value| cookie.Domain(value)),
            name: string(|value| cookie.Name(value)),
            path: string(|value| cookie.Path(value)),
            secure: flag(|value| cookie.IsSecure(value)),
            http_only: flag(|value| cookie.IsHttpOnly(value)),
            session: flag(|value| cookie.IsSession(value)),
            expires,
        }
    }
}

fn cookie_list(list: Option<&ICoreWebView2CookieList>) -> Vec<(CookieMeta, ICoreWebView2Cookie)> {
    let Some(list) = list else {
        return Vec::new();
    };
    let mut count = 0_u32;
    if unsafe { list.Count(&raw mut count) }.is_err() {
        return Vec::new();
    }
    (0..count)
        .filter_map(|index| unsafe { list.GetValueAtIndex(index) }.ok())
        .map(|cookie| (cookie_meta(&cookie), cookie))
        .collect()
}

fn read_cookies(
    platform: &PlatformWebview,
    then: impl FnOnce(::windows::core::Result<Vec<(CookieMeta, ICoreWebView2Cookie)>>) + 'static,
) -> ::windows::core::Result<()> {
    let manager = unsafe { core(platform)?.cast::<ICoreWebView2_2>()?.CookieManager()? };
    let handler = GetCookiesCompletedHandler::create(Box::new(move |result, list| {
        then(result.map(|()| cookie_list(list.as_ref())));
        Ok(())
    }));
    unsafe { manager.GetCookies(PCWSTR::null(), &handler) }
}

pub fn list_cookies(platform: &PlatformWebview, reply: CookieReply) {
    let reply = Rc::new(RefCell::new(Some(reply)));
    let answer = Rc::clone(&reply);
    let started = read_cookies(platform, move |result| {
        if let Some(reply) = answer.borrow_mut().take() {
            reply(
                result
                    .map(|cookies| cookies.into_iter().map(|(meta, _)| meta).collect())
                    .map_err(|error| error.to_string()),
            );
        }
    });
    if let Err(error) = started
        && let Some(reply) = reply.borrow_mut().take()
    {
        reply(Err(error.to_string()));
    }
}

pub fn delete_cookies(platform: &PlatformWebview, filter: CookieFilter, reply: CookieReply) {
    let manager = match core(platform)
        .and_then(|webview| webview.cast::<ICoreWebView2_2>())
        .and_then(|webview| unsafe { webview.CookieManager() })
    {
        Ok(manager) => manager,
        Err(error) => return reply(Err(error.to_string())),
    };
    let reply = Rc::new(RefCell::new(Some(reply)));
    let answer = Rc::clone(&reply);
    let started = read_cookies(platform, move |result| {
        let outcome = result.map_err(|error| error.to_string()).map(|cookies| {
            cookies
                .into_iter()
                .filter(|(meta, _)| filter(meta))
                .filter(|(_, cookie)| unsafe { manager.DeleteCookie(cookie) }.is_ok())
                .map(|(meta, _)| meta)
                .collect()
        });
        if let Some(reply) = answer.borrow_mut().take() {
            reply(outcome);
        }
    });
    if let Err(error) = started
        && let Some(reply) = reply.borrow_mut().take()
    {
        reply(Err(error.to_string()));
    }
}

fn profile(platform: &PlatformWebview) -> ::windows::core::Result<ICoreWebView2Profile> {
    unsafe { core(platform)?.cast::<ICoreWebView2_13>()?.Profile() }
}

pub fn clear_browsing_data(platform: &PlatformWebview, reply: DoneReply) {
    let profile =
        match profile(platform).and_then(|profile| profile.cast::<ICoreWebView2Profile2>()) {
            Ok(profile) => profile,
            Err(error) => return reply(Err(error.to_string())),
        };
    let reply = Rc::new(RefCell::new(Some(reply)));
    let answer = Rc::clone(&reply);
    let handler = ClearBrowsingDataCompletedHandler::create(Box::new(move |result| {
        if let Some(reply) = answer.borrow_mut().take() {
            reply(result.map_err(|error| error.to_string()));
        }
        Ok(())
    }));
    if let Err(error) = unsafe { profile.ClearBrowsingDataAll(&handler) }
        && let Some(reply) = reply.borrow_mut().take()
    {
        reply(Err(error.to_string()));
    }
}

fn add_extensions(profile: &ICoreWebView2Profile7, folders: &[std::path::PathBuf]) {
    for folder in folders {
        let path = HSTRING::from(folder.as_path());
        let handler = ProfileAddBrowserExtensionCompletedHandler::create(Box::new(|_, _| Ok(())));
        let _ = unsafe { profile.AddBrowserExtension(&path, &handler) };
    }
}

pub fn sync_extensions(platform: &PlatformWebview, folders: Vec<std::path::PathBuf>) {
    let Ok(profile) = profile(platform).and_then(|profile| profile.cast::<ICoreWebView2Profile7>())
    else {
        return;
    };
    let target = profile.clone();
    let handler = ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(
        move |result, list: Option<ICoreWebView2BrowserExtensionList>| {
            let installed: Vec<_> = result
                .ok()
                .and(list)
                .map(|list| {
                    let mut count = 0;
                    let _ = unsafe { list.Count(&raw mut count) };
                    (0..count)
                        .filter_map(|index| unsafe { list.GetValueAtIndex(index) }.ok())
                        .collect()
                })
                .unwrap_or_default();
            if installed.is_empty() {
                add_extensions(&target, &folders);
                return Ok(());
            }
            let pending = Rc::new(RefCell::new(installed.len()));
            let folders = Rc::new(folders);
            for extension in installed {
                let left_after = Rc::clone(&pending);
                let folders_after = Rc::clone(&folders);
                let profile = target.clone();
                let done = BrowserExtensionRemoveCompletedHandler::create(Box::new(move |_| {
                    let mut left = left_after.borrow_mut();
                    *left = left.saturating_sub(1);
                    if *left == 0 {
                        add_extensions(&profile, &folders_after);
                    }
                    Ok(())
                }));
                if unsafe { extension.Remove(&done) }.is_err() {
                    let mut left = pending.borrow_mut();
                    *left = left.saturating_sub(1);
                    if *left == 0 {
                        add_extensions(&target, &folders);
                    }
                }
            }
            Ok(())
        },
    ));
    let _ = unsafe { profile.GetBrowserExtensions(&handler) };
}

pub fn set_autofill(
    platform: &PlatformWebview,
    passwords: bool,
    forms: bool,
) -> ::windows::core::Result<()> {
    let profile = profile(platform)?.cast::<ICoreWebView2Profile6>()?;
    unsafe {
        profile.SetIsPasswordAutosaveEnabled(passwords)?;
        profile.SetIsGeneralAutofillEnabled(forms)
    }
}

pub fn call_devtools(platform: &PlatformWebview, method: &str, params: &str, reply: CdpReply) {
    let reply = Rc::new(RefCell::new(Some(reply)));
    let answer = Rc::clone(&reply);
    let handler =
        CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |result, json| {
            if let Some(reply) = answer.borrow_mut().take() {
                reply(match result {
                    Ok(()) => Ok(json),
                    Err(error) if json.is_empty() => Err(error.to_string()),
                    Err(_) => Err(json),
                });
            }
            Ok(())
        }));
    let started = core(platform).and_then(|webview| unsafe {
        webview.CallDevToolsProtocolMethod(&HSTRING::from(method), &HSTRING::from(params), &handler)
    });
    if let Err(error) = started
        && let Some(reply) = reply.borrow_mut().take()
    {
        reply(Err(error.to_string()));
    }
}

pub fn listen_devtools(
    platform: &PlatformWebview,
    event: &str,
    sink: CdpEventSink,
) -> ::windows::core::Result<()> {
    let webview = core(platform)?;
    let mut token = 0_i64;
    unsafe {
        let receiver = webview.GetDevToolsProtocolEventReceiver(&HSTRING::from(event))?;
        receiver.add_DevToolsProtocolEventReceived(
            &DevToolsProtocolEventReceivedEventHandler::create(Box::new(move |_, args| {
                if let Some(args) = args {
                    sink(string(|value| args.ParameterObjectAsJson(value)));
                }
                Ok(())
            })),
            &raw mut token,
        )
    }
}

pub fn observe_bearer(
    platform: &PlatformWebview,
    origins: &[String],
    sink: SightingSink,
) -> ::windows::core::Result<()> {
    let webview = core(platform)?;
    let scoped = webview.cast::<ICoreWebView2_22>().ok();
    let mut token = 0_i64;
    unsafe {
        for origin in origins {
            let filter = HSTRING::from(format!("{origin}/*"));
            match &scoped {
                Some(scoped) => scoped.AddWebResourceRequestedFilterWithRequestSourceKinds(
                    &filter,
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                    COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_DOCUMENT,
                )?,
                None => {
                    webview.AddWebResourceRequestedFilter(
                        &filter,
                        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                    )?;
                }
            }
        }
        webview.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |sender, args| {
                let (Some(sender), Some(args)) = (sender, args) else {
                    return Ok(());
                };
                let request = args.Request()?;
                let headers = request.Headers()?;
                let authorization = if flag(|value| headers.Contains(w!("Authorization"), value)) {
                    Some(string(|value| {
                        headers.GetHeader(w!("Authorization"), value)
                    }))
                } else {
                    None
                };
                sink(Sighting {
                    request_url: string(|value| request.Uri(value)),
                    page_url: string(|value| sender.Source(value)),
                    authorization,
                });
                Ok(())
            })),
            &raw mut token,
        )
    }
}

pub fn user_agent(platform: &PlatformWebview) -> ::windows::core::Result<String> {
    let settings = unsafe {
        core(platform)?
            .Settings()?
            .cast::<ICoreWebView2Settings2>()?
    };
    let agent = unsafe { string(|value| settings.UserAgent(value)) };
    Ok(agent)
}

#[cfg(test)]
mod tests {
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED;

    use super::*;

    #[test]
    fn only_web_pages_load_in_the_main_frame() {
        for allowed in ["https://example.com/", "http://127.0.0.1:8080/", BLANK] {
            assert!(allowed_main(allowed), "{allowed}");
        }
        for refused in [
            "file:///C:/",
            "javascript:alert(1)",
            "data:text/html,x",
            SRCDOC,
            "http://user:pass@example.com/",
            "tauri://localhost/",
        ] {
            assert!(!allowed_main(refused), "{refused}");
        }
    }

    #[test]
    fn frames_may_also_be_srcdoc() {
        assert!(allowed_frame(SRCDOC));
        assert!(allowed_frame(BLANK));
        assert!(!allowed_frame("data:text/html,x"));
        assert!(!allowed_frame("file:///C:/"));
    }

    #[test]
    fn web_error_statuses_map_to_load_failures() {
        assert_eq!(
            failure(COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED, false),
            LoadFailure::Aborted
        );
        assert_eq!(
            failure(COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN, true),
            LoadFailure::CacheMiss
        );
        assert_eq!(
            failure(COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN, false),
            LoadFailure::Other(COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN.0)
        );
        assert_eq!(
            failure(COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED, false),
            LoadFailure::Other(COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED.0)
        );
    }
}
