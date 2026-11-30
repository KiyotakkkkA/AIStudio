use std::io::{self, IsTerminal};
use std::time::Duration;

use ratatui::crossterm::event::{
    self, DisableBracketedPaste, DisableMouseCapture, EnableBracketedPaste, EnableMouseCapture,
    Event, KeyCode, KeyEvent, KeyEventKind, KeyModifiers, MouseButton, MouseEventKind,
};
use ratatui::crossterm::execute;
use ratatui::widgets::{Paragraph, Widget};
use ratatui::{TerminalOptions, Viewport};
use serde_json::{Value, json};
use tokio::sync::mpsc;
use zvs_contract::{
    AllowRuleInput, AnswerFolderRequestInput, AppError, AppErrorCode, BindFolderInput,
    CliOpenInput, CreateMcpServerInput, ExecPolicyDto, McpOAuthState, McpServerDetailDto,
    McpServerDto, ProviderDto, ProviderSummaryDto,
};

use crate::args::{self, Args};
use crate::copy;
use crate::keymap_file;
use crate::launch::{self, Connection};
use crate::link::{Incoming, Link};
use crate::preferences_file;
use crate::shell::{self, ShellControl};
use crate::state::shortcuts::{Chord, ChordKey};
use crate::state::transcript::Tone;
use crate::state::{App, Exit, Key, Msg, Pointer, PolicyChange, Request, Selection};
use crate::theme_file;
use crate::ui;
use crate::version;

const TICK: Duration = Duration::from_millis(100);
const THEME_POLL: Duration = Duration::from_secs(1);
const WHEEL_STEP: isize = 3;

enum Signal {
    App(Box<Msg>),
    Meter(u64, Option<u64>),
    Linked(Connection),
}

const BATCH_MAX: usize = 4096;

pub fn typed_later(rest: &[Event]) -> bool {
    rest.iter().any(|event| {
        matches!(
            event,
            Event::Key(later)
                if later.kind != KeyEventKind::Release
                    && !later.modifiers.intersects(KeyModifiers::CONTROL | KeyModifiers::ALT)
                    && matches!(later.code, KeyCode::Char(value) if !value.is_control())
        )
    })
}

pub fn key(event: KeyEvent, pasting: bool) -> Option<Key> {
    let control = event.modifiers.contains(KeyModifiers::CONTROL);
    let alt = event.modifiers.contains(KeyModifiers::ALT);
    let shift = event.modifiers.contains(KeyModifiers::SHIFT);
    let shifted = shift || alt;
    Some(match event.code {
        KeyCode::Char('\u{7f}') if !pasting => Key::DeleteWord,
        KeyCode::Char(value) if control && !alt => match value.to_ascii_lowercase() {
            'c' | 'd' => Key::Interrupt,
            'j' | 'm' if pasting => Key::Newline,
            'j' | 'm' => Key::Enter,
            _ => {
                let chord = Chord::character(value, true, false, shift)?;
                if chord == Chord::ctrl('a') {
                    Key::SelectAll
                } else if chord == Chord::ctrl('w') {
                    Key::DeleteWord
                } else {
                    Key::Chord(chord)
                }
            }
        },
        KeyCode::Char('d') if alt && !control && !shift => return None,
        KeyCode::Char(value) if alt && !control && !pasting && !value.is_control() => {
            Key::Chord(Chord::character(value, false, true, shift)?)
        }
        KeyCode::F(number) => Key::Chord(Chord::function_key(number, control, alt, shift)?),
        KeyCode::Up if control != alt => {
            Key::Chord(Chord::named(ChordKey::Up, control, alt, shift)?)
        }
        KeyCode::Down if control != alt => {
            Key::Chord(Chord::named(ChordKey::Down, control, alt, shift)?)
        }
        KeyCode::Enter | KeyCode::Char('\r' | '\n') if control != alt && !shift && !pasting => {
            Key::Chord(Chord::named(ChordKey::Enter, control, alt, false)?)
        }
        KeyCode::Enter | KeyCode::Char('\r' | '\n') if shifted || pasting => Key::Newline,
        KeyCode::Enter | KeyCode::Char('\r' | '\n') => Key::Enter,
        KeyCode::Char(value) => Key::Char(value),
        KeyCode::Backspace if control && !alt => Key::DeleteWord,
        KeyCode::Backspace => Key::Backspace,
        KeyCode::Delete if !control => Key::Delete,
        KeyCode::Left if control && !alt => Key::WordLeft,
        KeyCode::Right if control && !alt => Key::WordRight,
        KeyCode::Left => Key::Left,
        KeyCode::Right => Key::Right,
        KeyCode::Up | KeyCode::BackTab => Key::Up,
        KeyCode::Down => Key::Down,
        KeyCode::Home => Key::Home,
        KeyCode::End => Key::End,
        KeyCode::Tab => Key::Tab,
        KeyCode::Esc => Key::Esc,
        KeyCode::PageUp => Key::PageUp,
        KeyCode::PageDown => Key::PageDown,
        _ => return None,
    })
}

pub fn translate(batch: &[Event]) -> Vec<Msg> {
    batch
        .iter()
        .enumerate()
        .filter_map(|(index, next)| match next {
            Event::Key(pressed) if pressed.kind != KeyEventKind::Release => {
                key(*pressed, typed_later(&batch[index + 1..])).map(Msg::Key)
            }
            Event::Paste(text) => Some(Msg::Paste(text.clone())),
            Event::Mouse(mouse) => {
                let at = (mouse.column, mouse.row);
                match mouse.kind {
                    MouseEventKind::ScrollUp => Some(Msg::Scroll(WHEEL_STEP, at.0, at.1)),
                    MouseEventKind::ScrollDown => Some(Msg::Scroll(-WHEEL_STEP, at.0, at.1)),
                    MouseEventKind::Down(MouseButton::Left) => {
                        Some(Msg::Pointer(Pointer::Press(at.0, at.1)))
                    }
                    MouseEventKind::Drag(MouseButton::Left) => {
                        Some(Msg::Pointer(Pointer::Drag(at.0, at.1)))
                    }
                    MouseEventKind::Up(MouseButton::Left) => {
                        Some(Msg::Pointer(Pointer::Release(at.0, at.1)))
                    }
                    _ => None,
                }
            }
            Event::Resize(width, height) => Some(Msg::Resize(*width, *height)),
            _ => None,
        })
        .collect()
}

fn read_terminal(signals: &mpsc::UnboundedSender<Signal>) {
    while !signals.is_closed() {
        match event::poll(Duration::from_millis(100)) {
            Ok(true) => {}
            Ok(false) => continue,
            Err(_) => return,
        }
        let Ok(first) = event::read() else {
            return;
        };
        let mut batch = vec![first];
        while batch.len() < BATCH_MAX && event::poll(Duration::ZERO).unwrap_or(false) {
            match event::read() {
                Ok(next) => batch.push(next),
                Err(_) => break,
            }
        }
        for message in translate(&batch) {
            if signals.send(Signal::App(Box::new(message))).is_err() {
                return;
            }
        }
    }
}

fn void(result: Result<Value, AppError>) -> Msg {
    Msg::Answered(result.map(drop))
}

async fn providers(link: &Link) -> Result<Vec<ProviderDto>, AppError> {
    let summaries: Vec<ProviderSummaryDto> = link
        .call(
            "providers.list",
            &json!({ "capability": "text", "enabled": true }),
        )
        .await?;
    let mut providers = Vec::with_capacity(summaries.len());
    for summary in summaries {
        let selected_only = matches!(
            summary.adapter,
            zvs_contract::AdapterFamily::QwenWeb | zvs_contract::AdapterFamily::ZaiWeb
        );
        let provider: ProviderDto = link
            .call(
                "providers.get",
                &json!({ "id": summary.id, "selectedOnly": selected_only }),
            )
            .await?;
        providers.push(provider);
    }
    Ok(providers)
}

async fn set_policy(link: &Link, change: &PolicyChange) -> Result<ExecPolicyDto, AppError> {
    let mut policy: ExecPolicyDto = link.call("execPolicy.get", &()).await?;
    match change {
        PolicyChange::Mode(mode) => policy.mode = *mode,
        PolicyChange::Judge(judge) => policy.judge.clone_from(judge),
    }
    link.call("execPolicy.set", &policy).await
}

pub fn find_server<'a>(servers: &'a [McpServerDto], name: &str) -> Option<&'a McpServerDto> {
    let wanted = name.trim().to_lowercase();
    servers
        .iter()
        .find(|server| server.name.to_lowercase() == wanted)
        .or_else(|| servers.iter().find(|server| server.namespace == wanted))
        .or_else(|| {
            servers
                .iter()
                .find(|server| server.id.to_string() == wanted)
        })
}

async fn named_server(link: &Link, name: &str) -> Result<McpServerDto, AppError> {
    let servers: Vec<McpServerDto> = link.call("mcp.list", &()).await?;
    find_server(&servers, name).cloned().ok_or_else(|| {
        AppError::new(
            AppErrorCode::NotFound,
            format!("{}: {name}", copy::MCP_NOT_FOUND),
        )
    })
}

async fn inspect_server(link: &Link, name: &str) -> Result<McpServerDetailDto, AppError> {
    let server = named_server(link, name).await?;
    link.call("mcp.get", &json!({ "id": server.id })).await
}

async fn branch(
    link: &Link,
    id: zvs_contract::ConversationId,
    message: Option<zvs_contract::MessageId>,
) -> Result<zvs_contract::ConversationDto, AppError> {
    let message_id = match message {
        Some(message) => message,
        None => {
            let detail: zvs_contract::ConversationDetailDto = link
                .call("chat.conversations.get", &json!({ "id": id }))
                .await?;
            detail
                .messages
                .iter()
                .rev()
                .find(|message| !message.partial)
                .map(|message| message.id)
                .ok_or_else(|| AppError::new(AppErrorCode::NotFound, copy::BRANCH_EMPTY))?
        }
    };
    link.call(
        "chat.conversations.branch",
        &zvs_contract::BranchConversationInput { id, message_id },
    )
    .await
}

async fn inspect_skill(link: &Link, name: &str) -> Result<zvs_contract::SkillDetailDto, AppError> {
    let skills: Vec<zvs_contract::SkillDto> = link.call("skills.list", &()).await?;
    let wanted = name.to_lowercase();
    let skill = skills
        .iter()
        .find(|skill| skill.key.eq_ignore_ascii_case(name))
        .or_else(|| {
            skills
                .iter()
                .find(|skill| skill.name.to_lowercase() == wanted)
        })
        .ok_or_else(|| AppError::new(AppErrorCode::NotFound, copy::SKILL_NOT_FOUND))?;
    link.call("skills.get", &zvs_contract::SkillRef { id: skill.id })
        .await
}

pub async fn execute(link: Link, request: Request, folder: String) -> Msg {
    match request {
        Request::Open => Msg::Opened(
            link.call(
                "cli.open",
                &CliOpenInput {
                    cwd: folder,
                    grant_always: None,
                },
            )
            .await,
        ),
        Request::GrantFolder => {
            #[cfg(windows)]
            zvs_pipe::allow_foreground();
            Msg::FolderGranted(
                link.call(
                    "cli.open",
                    &CliOpenInput {
                        cwd: folder,
                        grant_always: Some(true),
                    },
                )
                .await,
            )
        }
        Request::Providers => Msg::Providers(providers(&link).await),
        Request::LinkAccount(family) => {
            #[cfg(windows)]
            zvs_pipe::allow_foreground();
            let result: Result<zvs_contract::AccountLinkResult, AppError> = link
                .call("cli.accounts.link", &json!({ "adapter": family }))
                .await;
            Msg::AccountLinked(
                family,
                match result {
                    Ok(zvs_contract::AccountLinkResult::Linked { .. }) => providers(&link).await,
                    Ok(
                        zvs_contract::AccountLinkResult::Cancelled { detail }
                        | zvs_contract::AccountLinkResult::Timeout { detail },
                    ) => Err(AppError::new(
                        zvs_contract::AppErrorCode::RunCancelled,
                        detail,
                    )),
                    Err(error) => Err(error),
                },
            )
        }
        Request::CancelLink(family) => {
            let result: Result<zvs_contract::AccountsCancelLinkOutput, AppError> = link
                .call("cli.accounts.cancelLink", &json!({ "adapter": family }))
                .await;
            Msg::Answered(result.map(|_| ()))
        }
        Request::Policy => Msg::Policy(link.call("execPolicy.get", &()).await),
        Request::Compact { id, instructions } => {
            let mut input = json!({ "conversationId": id });
            if let Some(instructions) = instructions {
                input["instructions"] = json!(instructions);
            }
            Msg::CompactStarted(link.call("chat.compact", &input).await)
        }
        Request::Assistant => Msg::Assistant(link.call("assistant.get", &()).await),
        Request::SetAssistant(preferences) => {
            Msg::Assistant(link.call("assistant.set", &preferences).await)
        }
        Request::Create { provider, model } => Msg::Created(
            link.call(
                "chat.conversations.create",
                &json!({ "providerId": provider, "modelId": model }),
            )
            .await,
        ),
        Request::Bind { id, grant } => Msg::Bound(
            link.call(
                "chat.bindFolder",
                &BindFolderInput {
                    id,
                    path: folder,
                    grant,
                },
            )
            .await,
        ),
        Request::AttachmentOptions { images } => {
            let stores: Result<Vec<zvs_contract::VectorStoreDto>, AppError> =
                link.call("vectorStores.list", &()).await;
            let result = match stores {
                Ok(stores) => {
                    let mut options: Vec<_> = stores
                        .into_iter()
                        .map(|s| crate::state::attachments::Attachment::Store {
                            id: s.id,
                            name: s.name,
                        })
                        .collect();
                    if images {
                        options.extend(
                            tokio::task::spawn_blocking(move || {
                                crate::state::attachments::discover(&folder)
                            })
                            .await
                            .unwrap_or_default(),
                        );
                    }
                    Ok(options)
                }
                Err(_) if images => Ok(tokio::task::spawn_blocking(move || {
                    crate::state::attachments::discover(&folder)
                })
                .await
                .unwrap_or_default()),
                Err(error) => Err(error),
            };
            Msg::AttachmentOptions(result)
        }
        Request::SendAttachments {
            mut input,
            attachments,
        } => {
            let text = input.text.clone();
            let result = send_attachments(&link, &mut input, &attachments).await;
            Msg::AttachmentsSent {
                result,
                text,
                attachments,
            }
        }
        Request::Send(input) => Msg::Sent(link.call("chat.send", &*input).await),
        Request::Rename(input) => {
            Msg::Renamed(link.call("chat.conversations.rename", &input).await)
        }
        Request::Pin(input) => Msg::Pinned(link.call("chat.conversations.pin", &input).await),
        Request::Branch { id, message } => Msg::Branched(branch(&link, id, message).await),
        Request::Cancel(id) => void(link.call("chat.cancel", &json!({ "id": id })).await),
        Request::StopSubagent(id) => void(
            link.call("cli.subagents.cancel", &json!({ "runId": id }))
                .await,
        ),
        Request::StopGoal(id) => Msg::GoalStopped(
            link.call("chat.goal.stop", &json!({ "conversationId": id }))
                .await,
        ),
        Request::QueueList(id) => Msg::Queue(
            link.call("chat.queue.list", &json!({ "conversationId": id }))
                .await,
        ),
        Request::QueueAdd { id, text } => Msg::Queue(
            link.call(
                "chat.queue.add",
                &json!({ "conversationId": id, "text": text }),
            )
            .await,
        ),
        Request::QueueEdit { id, message, text } => Msg::Queue(
            link.call(
                "chat.queue.edit",
                &json!({ "conversationId": id, "messageId": message, "text": text }),
            )
            .await,
        ),
        Request::QueueRemove { id, message } => Msg::Queue(
            link.call(
                "chat.queue.remove",
                &json!({ "conversationId": id, "messageId": message }),
            )
            .await,
        ),
        Request::QueueSend(id) => Msg::Queue(
            link.call("chat.queue.flush", &json!({ "conversationId": id }))
                .await,
        ),
        Request::ContinueGoal(id) => Msg::Sent(
            link.call("chat.goal.continue", &json!({ "conversationId": id }))
                .await,
        ),
        Request::Approve { run, approval } => void(
            link.call(
                "runs.approve",
                &json!({ "id": run, "approvalId": approval, "always": false }),
            )
            .await,
        ),
        Request::Deny { run, approval } => void(
            link.call("runs.deny", &json!({ "id": run, "approvalId": approval }))
                .await,
        ),
        Request::AllowRule {
            run,
            approval,
            scope,
        } => {
            let rule = link
                .call(
                    "execPolicy.allowRule",
                    &AllowRuleInput {
                        run_id: run,
                        approval_id: approval.clone(),
                        scope,
                    },
                )
                .await;
            let approved: Result<Value, AppError> = link
                .call(
                    "runs.approve",
                    &json!({ "id": run, "approvalId": approval, "always": false }),
                )
                .await;
            match approved {
                Ok(_) => Msg::RuleAdded(rule),
                Err(error) => Msg::Answered(Err(error)),
            }
        }
        Request::AnswerFolder {
            run,
            approval,
            answer,
        } => void(
            link.call(
                "folders.answer",
                &AnswerFolderRequestInput {
                    id: run,
                    approval_id: approval,
                    answer,
                },
            )
            .await,
        ),
        Request::Answer(input) => void(link.call("chat.answer", &input).await),
        Request::Skip(input) => void(link.call("chat.skip", &input).await),
        Request::Conversations => {
            Msg::Conversations(link.call("chat.conversations.list", &()).await)
        }
        Request::Load(id) => Msg::Loaded(
            link.call("chat.conversations.get", &json!({ "id": id }))
                .await,
        ),
        Request::Attach(id) => Msg::Attached(
            link.call("chat.attach", &json!({ "conversationId": id }))
                .await,
        ),
        Request::Context {
            conversation,
            provider,
            model,
        } => {
            let mut input = json!({ "providerId": provider, "modelId": model });
            if let Some(id) = conversation {
                input["conversationId"] = json!(id);
            }
            Msg::Context(link.call("chat.context", &input).await)
        }
        Request::Activity => Msg::Activity(link.call("chat.activity", &()).await),
        Request::Skills => Msg::Skills(link.call("skills.list", &()).await),
        Request::InspectSkill(name) => Msg::SkillInspected(inspect_skill(&link, &name).await),
        Request::GetSkill(id) => Msg::SkillDetail(
            id,
            link.call("skills.get", &zvs_contract::SkillRef { id })
                .await,
        ),
        Request::GetServer(id) => {
            Msg::ServerDetail(id, link.call("mcp.get", &json!({ "id": id })).await)
        }
        Request::Notes(id) => Msg::Notes(link.call("notes.list", &json!({ "id": id })).await),
        Request::ReadNote {
            conversation,
            name,
            id,
        } => {
            let mut input = json!({ "conversationId": conversation });
            if let Some(name) = name {
                input["name"] = json!(name);
            }
            if let Some(id) = id {
                input["id"] = json!(id);
            }
            Msg::Note(link.call("notes.read", &input).await)
        }
        Request::RemoveNote { conversation, name } => {
            let result: Result<(), AppError> = link
                .call(
                    "notes.remove",
                    &json!({ "conversationId": conversation, "name": name }),
                )
                .await;
            Msg::NoteRemoved(name, result)
        }
        Request::Processes(owner) => Msg::Processes(
            owner,
            link.call("shells.list", &json!({ "ownerId": owner })).await,
        ),
        Request::ProcessOutput { id, since } => Msg::ProcessOutput(
            link.call(
                "shells.output",
                &match since {
                    Some(since) => json!({ "id": id, "sinceSeq": since }),
                    None => json!({ "id": id }),
                },
            )
            .await,
        ),
        Request::KillProcess(id) => {
            Msg::ProcessKilled(link.call("shells.kill", &json!({ "id": id })).await)
        }
        Request::Usage(provider) => Msg::Usage(
            link.call("providers.usage", &json!({ "id": provider }))
                .await,
        ),
        Request::Servers => Msg::Servers(link.call("mcp.list", &()).await),
        Request::SetSkill { id, enabled } => Msg::SkillChanged(
            link.call(
                "skills.setEnabled",
                &json!({ "id": id, "enabled": enabled }),
            )
            .await,
        ),
        Request::StartServer(id) => {
            Msg::ServerChanged(link.call("mcp.start", &json!({ "id": id })).await)
        }
        Request::StopServer(id) => {
            Msg::ServerChanged(link.call("mcp.stop", &json!({ "id": id })).await)
        }
        Request::AddServer(input) => Msg::ServerAdded(link.call("cli.mcp.create", &*input).await),
        Request::InspectServer(name) => Msg::Inspected(inspect_server(&link, &name).await),
        Request::FindAuthServer(name) => Msg::AuthServer(named_server(&link, &name).await),
        Request::SignIn(id) => {
            #[cfg(windows)]
            zvs_pipe::allow_foreground();
            Msg::SignedIn(link.call("mcp.signIn", &json!({ "id": id })).await)
        }
        Request::CancelSignIn(id) => {
            let result: Result<McpServerDto, AppError> =
                link.call("mcp.cancelSignIn", &json!({ "id": id })).await;
            Msg::Answered(result.map(drop))
        }
        Request::SetPolicy(change) => {
            let result = set_policy(&link, &change).await;
            Msg::PolicySet(change, result)
        }
        Request::Shell(_)
        | Request::RetryHost
        | Request::OpenDesktop(_)
        | Request::OpenUrl(_)
        | Request::StopShell
        | Request::Copy(_)
        | Request::CopyInput(_)
        | Request::SaveShortcuts(_)
        | Request::SaveTheme(_)
        | Request::SavePreferences(_) => Msg::Tick,
        Request::FocusVerification => {
            #[cfg(windows)]
            zvs_pipe::allow_foreground();
            link.focus_verification();
            Msg::Tick
        }
    }
}

fn run_shell(
    line: String,
    folder: String,
    control: ShellControl,
    signals: &mpsc::UnboundedSender<Signal>,
) {
    let output = signals.clone();
    let ended = signals.clone();
    tokio::spawn(async move {
        let end = shell::run(line, folder, control, move |text| {
            let _ = output.send(Signal::App(Box::new(Msg::ShellOutput(text))));
        })
        .await;
        let _ = ended.send(Signal::App(Box::new(Msg::ShellEnded(end))));
    });
}

pub fn selected_text(screen: &[String], selection: &Selection) -> String {
    let ((start_x, start_y), (end_x, end_y)) = selection.ordered();
    let mut lines = Vec::new();
    for row in start_y..=end_y {
        let Some(line) = screen.get(usize::from(row)) else {
            break;
        };
        let cells: Vec<char> = line.chars().collect();
        let from = if row == start_y {
            usize::from(start_x)
        } else {
            0
        };
        let to = if row == end_y {
            (usize::from(end_x) + 1).min(cells.len())
        } else {
            cells.len()
        };
        let piece: String = cells
            .get(from.min(to)..to)
            .unwrap_or_default()
            .iter()
            .collect();
        lines.push(piece.trim_end().to_owned());
    }
    lines.join("\n")
}

fn copy_to_clipboard(text: &str) -> io::Result<usize> {
    #[cfg(windows)]
    {
        zvs_pipe::copy_text(text)
    }

    #[cfg(not(windows))]
    {
        let _ = text;
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "Копирование в буфер обмена поддерживается только на Windows",
        ))
    }
}

fn screen_rows(buffer: &ratatui::buffer::Buffer) -> Vec<String> {
    let area = buffer.area;
    (area.top()..area.bottom())
        .map(|y| {
            (area.left()..area.right())
                .map(|x| buffer[(x, y)].symbol().chars().next().unwrap_or(' '))
                .collect()
        })
        .collect()
}

fn dispatch(
    link: Option<&Link>,
    requests: Vec<Request>,
    folder: &str,
    shell: &ShellControl,
    screen: &[String],
    signals: &mpsc::UnboundedSender<Signal>,
) {
    let mut remote = Vec::new();
    for request in requests {
        match request {
            Request::Shell(line) => run_shell(line, folder.to_owned(), shell.clone(), signals),
            Request::StopShell => shell.stop(),
            Request::RetryHost => start_local_host(signals),
            Request::OpenDesktop(id) => {
                let opened = launch::open_conversation(id);
                let _ = signals.send(Signal::App(Box::new(Msg::DesktopOpened(opened))));
            }
            Request::OpenUrl(url) => {
                launch::open_url(&url);
            }
            Request::Copy(selection) => {
                let copied_count =
                    copy_to_clipboard(&selected_text(screen, &selection)).unwrap_or(0);
                let _ = signals.send(Signal::App(Box::new(Msg::Copied(Some(copied_count)))));
            }
            Request::CopyInput(text) => {
                let copied_count = copy_to_clipboard(&text).unwrap_or(0);
                let _ = signals.send(Signal::App(Box::new(Msg::Copied(Some(copied_count)))));
            }
            Request::SaveShortcuts(value) => {
                let saved = keymap_file::save(&value);
                let _ = signals.send(Signal::App(Box::new(Msg::ShortcutsSaved(saved))));
            }
            Request::SaveTheme(theme) => {
                let saved = theme_file::save(theme);
                let _ = signals.send(Signal::App(Box::new(Msg::ThemeSaved(saved))));
            }
            Request::SavePreferences(preferences) => {
                let saved = preferences_file::save(preferences);
                let _ = signals.send(Signal::App(Box::new(Msg::PreferencesSaved(saved))));
            }
            other => remote.push(other),
        }
    }
    let Some(link) = link else {
        return;
    };
    for request in remote {
        let link = link.clone();
        let folder = folder.to_owned();
        let signals = signals.clone();
        tokio::spawn(async move {
            let message = execute(link, request, folder).await;
            let _ = signals.send(Signal::App(Box::new(message)));
        });
    }
}

fn watch_preferences(signals: mpsc::UnboundedSender<Signal>) {
    let Some(path) = preferences_file::default_path() else {
        return;
    };
    tokio::spawn(async move {
        let mut seen = preferences_file::modified(&path);
        let mut polls = tokio::time::interval(THEME_POLL);
        loop {
            polls.tick().await;
            let current = preferences_file::modified(&path);
            if current == seen {
                continue;
            }
            seen = current;
            let preferences = preferences_file::load_from(&path);
            let _ =
                crate::boot::set_global("auto_copy", toml::Value::Boolean(preferences.auto_copy));
            if signals
                .send(Signal::App(Box::new(Msg::PreferencesChanged(preferences))))
                .is_err()
            {
                break;
            }
        }
    });
}

fn watch_theme(signals: mpsc::UnboundedSender<Signal>) {
    let Some(path) = theme_file::default_path() else {
        return;
    };
    tokio::spawn(async move {
        let mut seen = theme_file::modified(&path);
        let mut polls = tokio::time::interval(THEME_POLL);
        loop {
            polls.tick().await;
            let current = theme_file::modified(&path);
            if current == seen {
                continue;
            }
            seen = current;
            let theme = theme_file::load_from(&path);
            let _ =
                crate::boot::set_global("theme", toml::Value::String(theme.as_str().to_owned()));
            if signals
                .send(Signal::App(Box::new(Msg::ThemeChanged(theme))))
                .is_err()
            {
                break;
            }
        }
    });
}

fn forward(
    mut incoming: mpsc::UnboundedReceiver<Incoming>,
    signals: mpsc::UnboundedSender<Signal>,
) {
    tokio::spawn(async move {
        while let Some(message) = incoming.recv().await {
            let message = match message {
                Incoming::Event(event) => Msg::Event(Box::new(event)),
                Incoming::Notice(notice) => Msg::Notice(notice),
                Incoming::Closed => Msg::Closed,
                Incoming::DesktopClosed(streams) => Msg::DesktopClosed(streams),
            };
            if signals.send(Signal::App(Box::new(message))).is_err() {
                break;
            }
        }
    });
}

async fn local_host() -> Result<Connection, &'static str> {
    #[cfg(windows)]
    {
        let layout = crate::boot::local_layout().map_err(|_| copy::BOOT_FAILED)?;
        Link::open_local(&layout)
            .await
            .map_err(|_| copy::BOOT_FAILED)
    }
    #[cfg(not(windows))]
    {
        Err(copy::BOOT_FAILED)
    }
}

fn start_local_host(signals: &mpsc::UnboundedSender<Signal>) {
    let signals = signals.clone();
    tokio::spawn(async move {
        let signal = match local_host().await {
            Ok(connection) => Signal::Linked(connection),
            Err(message) => Signal::App(Box::new(Msg::Unreachable(message))),
        };
        let _ = signals.send(signal);
    });
}

async fn session(
    terminal: &mut ratatui::DefaultTerminal,
    folder: String,
    resume: Option<zvs_contract::ConversationId>,
    signals: mpsc::UnboundedSender<Signal>,
    mut received: mpsc::UnboundedReceiver<Signal>,
) -> io::Result<App> {
    {
        let signals = signals.clone();
        tokio::spawn(async move {
            let mut ticks = tokio::time::interval(TICK);
            loop {
                ticks.tick().await;
                if signals.send(Signal::App(Box::new(Msg::Tick))).is_err() {
                    break;
                }
            }
        });
    }
    start_local_host(&signals);

    let mut app = App::new(&folder);
    app.keymap = keymap_file::load();
    app.theme = theme_file::load();
    app.auto_copy = preferences_file::load().auto_copy;
    let size = terminal.size()?;
    app.viewport = (size.width, size.height);
    watch_theme(signals.clone());
    watch_preferences(signals.clone());
    app.resume = resume;
    let mut link: Option<Link> = None;
    let shell = ShellControl::default();
    let mut last_measure = None;
    let mut meter_generation = 0_u64;
    loop {
        if let (Some(link), Some(model)) = (&link, &app.model)
            && !app.busy()
            && app.phase == crate::state::Phase::Chat
        {
            let conversation = app.conversation.as_ref().map(|known| known.id);
            let key = (
                conversation,
                model.provider,
                model.model.clone(),
                app.transcript.entries.len(),
            );
            if last_measure.as_ref() != Some(&key) {
                if last_measure
                    .as_ref()
                    .is_some_and(|(id, provider, model, _)| {
                        (*id, *provider, model) != (key.0, key.1, &key.2)
                    })
                {
                    app.context_percent = None;
                }
                last_measure = Some(key);
                meter_generation = meter_generation.wrapping_add(1);
                let generation = meter_generation;
                let request = Request::Context {
                    conversation,
                    provider: model.provider,
                    model: model.model.clone(),
                };
                let (link, folder, signals) = (link.clone(), app.folder.clone(), signals.clone());
                tokio::spawn(async move {
                    let percent = match execute(link, request, folder).await {
                        Msg::Context(Ok(context)) => context
                            .total
                            .saturating_mul(100)
                            .checked_div(context.context_window),
                        _ => None,
                    };
                    let _ = signals.send(Signal::Meter(generation, percent));
                });
            }
        }
        let drawn = terminal.draw(|frame| ui::draw(frame, &app))?;
        let viewport = drawn.area;
        app.viewport = (viewport.width, viewport.height);
        let screen = screen_rows(drawn.buffer);
        let Some(first) = received.recv().await else {
            break;
        };
        let mut batch = vec![first];
        while let Ok(next) = received.try_recv() {
            batch.push(next);
        }
        let mut resized = false;
        for signal in batch {
            let requests = match signal {
                Signal::Linked((connected, incoming)) => {
                    forward(incoming, signals.clone());
                    link = Some(connected);
                    app.update(Msg::Connected)
                }
                Signal::App(message) => match *message {
                    message @ Msg::Resize(..) => {
                        resized = true;
                        app.update(message)
                    }
                    Msg::Scroll(delta, x, y) => {
                        if viewport.contains(ratatui::layout::Position::new(x, y)) {
                            app.update(Msg::Scroll(delta, x - viewport.x, y - viewport.y))
                        } else {
                            Vec::new()
                        }
                    }
                    message => app.update(message),
                },
                Signal::Meter(generation, percent) => {
                    if generation == meter_generation {
                        app.context_percent = percent;
                    }
                    Vec::new()
                }
            };
            dispatch(
                link.as_ref(),
                requests,
                &app.folder,
                &shell,
                &screen,
                &signals,
            );
            if app.exit.is_some() {
                if let Some(link) = &link {
                    link.dispose().await;
                }
                return Ok(app);
            }
        }
        if resized {
            // A shrink and grow can end at the old size after the emulator has reflowed the frame.
            terminal.resize(terminal.size()?.into())?;
        }
    }
    if let Some(link) = &link {
        link.dispose().await;
    }
    Ok(app)
}

fn write_history<B: ratatui::backend::Backend>(
    terminal: &mut ratatui::Terminal<B>,
    app: &App,
) -> Result<(), B::Error> {
    ui::theme::activate(app.active_theme());
    terminal.autoresize()?;
    let width = usize::from(terminal.get_frame().area().width);
    let mut lines = ui::transcript::history(app, width);
    if lines.first().is_some_and(|line| line.width() == 0) {
        lines.remove(0);
    }
    for batch in lines.chunks(usize::from(u16::MAX)) {
        let height = u16::try_from(batch.len()).unwrap_or(u16::MAX);
        terminal.insert_before(height, |buffer| {
            Paragraph::new(batch.to_vec()).render(buffer.area, buffer);
        })?;
    }
    let cursor = terminal.get_frame().area().as_position();
    terminal.set_cursor_position(cursor)
}

async fn add_server(input: CreateMcpServerInput) -> i32 {
    if crate::boot::initialize_default().is_err() {
        eprintln!("{}", copy::BOOT_FAILED);
        return 1;
    }
    let (link, _incoming) = match local_host().await {
        Ok(connection) => connection,
        Err(message) => {
            eprintln!("{message}");
            return 1;
        }
    };
    eprintln!("{} «{}»…", copy::MCP_ADDING, input.name);
    let created: McpServerDto = match link.call("cli.mcp.create", &input).await {
        Ok(server) => server,
        Err(error) => {
            eprintln!("{}", error.message);
            return 1;
        }
    };
    let id = json!({ "id": created.id });
    let started: McpServerDto = match link.call("mcp.start", &id).await {
        Ok(server) => server,
        Err(error) => {
            eprintln!("{}", error.message);
            return 1;
        }
    };
    let (server, prefix) = if started.oauth == McpOAuthState::Required {
        eprintln!(
            "{} «{}» {}… {}",
            copy::MCP_SIGNING_IN,
            started.name,
            copy::MCP_IN_BROWSER,
            copy::MCP_SIGN_IN_CANCEL
        );
        #[cfg(windows)]
        zvs_pipe::allow_foreground();
        let signing = link.call::<_, McpServerDto>("mcp.signIn", &id);
        let outcome = tokio::select! {
            result = signing => Some(result),
            _ = tokio::signal::ctrl_c() => None,
        };
        match outcome {
            Some(Ok(server)) => (server, Some(copy::MCP_SIGNED_IN)),
            Some(Err(error)) => {
                eprintln!("{}", error.message);
                return 1;
            }
            None => {
                let _ = link.call::<_, Value>("mcp.cancelSignIn", &id).await;
                eprintln!("{}", copy::MCP_SIGN_IN_CANCELLED);
                return 130;
            }
        }
    } else {
        (started, None)
    };
    let (tone, text) = crate::state::server_outcome(&server, prefix);
    if tone == Tone::Success {
        println!("{text}");
        0
    } else {
        eprintln!("{text}");
        1
    }
}

pub async fn run() -> i32 {
    let folder = std::env::current_dir();
    let resume = match args::parse_with_alias(std::env::args().skip(1), |alias| {
        folder
            .as_ref()
            .ok()
            .and_then(|folder| crate::boot::dialog_alias(folder, alias))
    }) {
        Ok(Args::Run { resume }) => resume,
        Ok(Args::McpAdd(input)) => return add_server(*input).await,
        Ok(Args::McpHelp) => {
            println!("{}", args::mcp_usage());
            return 0;
        }
        Ok(Args::Version) => {
            println!("{}", version::version_line());
            return 0;
        }
        Ok(Args::Help) => {
            println!("{}", args::usage());
            return 0;
        }
        Err(error) => {
            eprintln!("{}", args::report(&error));
            return 2;
        }
    };
    if !std::io::stdout().is_terminal() || !std::io::stdin().is_terminal() {
        eprintln!("{}", copy::NO_TERMINAL);
        return 2;
    }
    if crate::boot::initialize_default().is_err() {
        eprintln!("{}", copy::BOOT_FAILED);
        return 1;
    }
    let folder = folder
        .map(|path| path.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut terminal = match ratatui::try_init() {
        Ok(terminal) => terminal,
        Err(error) => {
            let _ = ratatui::try_restore();
            eprintln!("{error}");
            return 1;
        }
    };
    let previous_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic| {
        let _ = execute!(io::stdout(), DisableMouseCapture, DisableBracketedPaste);
        previous_hook(panic);
    }));
    let _ = execute!(io::stdout(), EnableBracketedPaste, EnableMouseCapture);
    let (signals, received) = mpsc::unbounded_channel();
    let input_signals = signals.clone();
    let input = std::thread::spawn(move || read_terminal(&input_signals));
    let outcome = session(&mut terminal, folder, resume, signals, received).await;
    let _ = input.join();
    let _ = terminal.show_cursor();
    let _ = execute!(io::stdout(), DisableMouseCapture, DisableBracketedPaste);
    let restored = ratatui::try_restore();
    let app = match outcome.and_then(|app| {
        restored?;
        print_history(&app)?;
        Ok(app)
    }) {
        Ok(app) => app,
        Err(error) => {
            eprintln!("{error}");
            return 1;
        }
    };
    if let Some(id) = app.conversation.as_ref().map(|known| known.id) {
        println!("{}: aistudio --resume {id}", copy::RESUME_HINT);
    }
    match app.exit {
        Some(Exit::Message(message)) => {
            eprintln!("{message}");
            1
        }
        _ => 0,
    }
}

fn print_history(app: &App) -> io::Result<()> {
    let mut terminal = ratatui::Terminal::with_options(
        ratatui::backend::CrosstermBackend::new(io::stdout()),
        TerminalOptions {
            viewport: Viewport::Inline(1),
        },
    )?;
    write_history(&mut terminal, app)
}

async fn send_attachments(
    link: &Link,
    input: &mut zvs_contract::ChatSendInput,
    attachments: &[crate::state::attachments::Attachment],
) -> Result<zvs_contract::RunHandleDto, AppError> {
    use crate::state::attachments::Attachment;
    let paths: Vec<_> = attachments
        .iter()
        .filter_map(|a| match a {
            Attachment::Image { path, .. } => Some(path.clone()),
            _ => None,
        })
        .collect();
    if !paths.is_empty() {
        input.images = link
            .call(
                "cli.images.import",
                &zvs_contract::CliImageImportInput {
                    id: input.conversation_id,
                    paths,
                },
            )
            .await?;
    }
    let stores: Vec<_> = attachments
        .iter()
        .filter_map(|a| match a {
            Attachment::Store { id, .. } => Some(*id),
            _ => None,
        })
        .collect();
    if !stores.is_empty() {
        let detail: zvs_contract::ConversationDetailDto = link
            .call(
                "chat.conversations.get",
                &json!({ "id": input.conversation_id }),
            )
            .await?;
        let mut ids = detail.conversation.attached_store_ids;
        for id in stores {
            if !ids.contains(&id) {
                ids.push(id);
            }
        }
        let _: zvs_contract::ConversationDto = link
            .call(
                "chat.conversations.updateStores",
                &json!({ "id": input.conversation_id, "attachedStoreIds": ids }),
            )
            .await?;
    }
    link.call("chat.send", &*input).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exiting_writes_contiguous_history_to_the_shell_screen() {
        use ratatui::backend::{Backend, TestBackend};

        let mut backend = TestBackend::with_lines(["previous shell output"]);
        backend.resize(48, 18);
        backend.set_cursor_position((0, 17)).unwrap();
        let mut terminal = ratatui::Terminal::with_options(
            backend,
            TerminalOptions {
                viewport: Viewport::Inline(1),
            },
        )
        .unwrap();
        let mut app = App::new("D:/test");
        app.transcript.push_user("first prompt");
        app.transcript
            .entries
            .push(crate::state::transcript::Entry::Assistant {
                text: "first answer".to_owned(),
                reasoning: String::new(),
            });
        app.transcript.push_user("second prompt");
        write_history(&mut terminal, &app).unwrap();
        let cursor = terminal.get_frame().area().as_position();
        assert_eq!(terminal.get_cursor_position().unwrap(), cursor);
        let backend = terminal.backend();
        let rows: Vec<String> = backend
            .scrollback()
            .content()
            .chunks(48)
            .chain(backend.buffer().content().chunks(48))
            .map(|row| row.iter().map(ratatui::buffer::Cell::symbol).collect())
            .collect();
        let answer = rows
            .iter()
            .position(|row| row.contains("first answer"))
            .unwrap();
        assert!(rows[0].contains("previous shell output"));
        assert!(rows[answer + 1].trim().is_empty());
        assert!(rows[answer + 2].contains("second prompt"));
    }

    #[test]
    fn control_backspace_is_layout_independent_and_control_delete_is_ignored() {
        for code in [
            KeyCode::Backspace,
            KeyCode::Char('w'),
            KeyCode::Char('ц'),
            KeyCode::Char('Ц'),
        ] {
            assert_eq!(
                key(KeyEvent::new(code, KeyModifiers::CONTROL), true),
                Some(Key::DeleteWord)
            );
        }
        assert_eq!(
            key(KeyEvent::new(KeyCode::Delete, KeyModifiers::CONTROL), false),
            None
        );
        assert_eq!(
            key(KeyEvent::new(KeyCode::Char('d'), KeyModifiers::ALT), true),
            None
        );
        assert_ne!(
            key(
                KeyEvent::new(KeyCode::Char('h'), KeyModifiers::CONTROL),
                false
            ),
            Some(Key::DeleteWord)
        );
    }

    #[tokio::test]
    async fn copilot_models_do_not_require_a_desktop_selection() {
        use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

        let cases: Vec<Value> = serde_json::from_str(include_str!(
            "../../../packages/shared/fixtures/providers/ProviderDto.valid.json"
        ))
        .unwrap();
        let mut provider = cases[0]["value"].clone();
        provider["adapter"] = json!("copilot");
        provider["settings"] = json!({});
        let (client, server) = tokio::io::duplex(64 * 1024);
        let fixture = tokio::spawn(async move {
            let (reader, mut writer) = tokio::io::split(server);
            let mut lines = BufReader::new(reader).lines();
            lines.next_line().await.unwrap().unwrap();
            let welcome =
                json!({ "type": "welcome", "version": zvs_contract::CLI_PROTOCOL_VERSION });
            writer
                .write_all(format!("{welcome}\n").as_bytes())
                .await
                .unwrap();

            for channel in ["providers.list", "providers.get"] {
                let call: Value =
                    serde_json::from_str(&lines.next_line().await.unwrap().unwrap()).unwrap();
                assert_eq!(call["channel"], channel);
                let data = if channel == "providers.list" {
                    json!([provider])
                } else {
                    assert_eq!(call["payload"]["selectedOnly"], false);
                    provider.clone()
                };
                let reply = json!({ "type": "result", "id": call["id"], "envelope": { "ok": true, "data": data } });
                writer
                    .write_all(format!("{reply}\n").as_bytes())
                    .await
                    .unwrap();
            }
        });
        let (link, _events) = Link::open(client).await.unwrap();
        let models = providers(&link).await.unwrap();
        assert_eq!(
            models[0].summary.adapter,
            zvs_contract::AdapterFamily::Copilot
        );
        assert!(!models[0].models.is_empty());
        fixture.await.unwrap();
    }

    #[tokio::test]
    async fn attachments_import_then_merge_stores_before_sending_references() {
        use crate::state::attachments::Attachment;
        use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
        let conversation_cases: Vec<Value> = serde_json::from_str(include_str!(
            "../../../packages/shared/fixtures/chat/ConversationDto.valid.json"
        ))
        .unwrap();
        let conversation = conversation_cases[1]["value"].clone();
        let conversation_id =
            zvs_contract::ConversationId::parse(conversation["id"].as_str().unwrap()).unwrap();
        let handles: Vec<Value> = serde_json::from_str(include_str!(
            "../../../packages/shared/fixtures/runs/RunHandleDto.valid.json"
        ))
        .unwrap();
        let handle = handles[0]["value"].clone();
        let image = json!({ "id":"0199aa11-8888-7111-8111-111111111111", "name":"image.png", "mimeType":"image/png", "sizeBytes":33 });
        let mut detail = conversation.clone();
        detail["messages"] = json!([]);
        let (client, server) = tokio::io::duplex(64 * 1024);
        let fixture = tokio::spawn(async move {
            let (reader, mut writer) = tokio::io::split(server);
            let mut lines = BufReader::new(reader).lines();
            lines.next_line().await.unwrap().unwrap();
            writer
                .write_all(
                    format!(
                        "{}\n",
                        json!({ "type":"welcome", "version":zvs_contract::CLI_PROTOCOL_VERSION })
                    )
                    .as_bytes(),
                )
                .await
                .unwrap();
            let mut calls = Vec::new();
            for data in [json!([image]), detail, conversation, handle] {
                let call: Value =
                    serde_json::from_str(&lines.next_line().await.unwrap().unwrap()).unwrap();
                writer.write_all(format!("{}\n", json!({ "type":"result", "id":call["id"], "envelope": { "ok":true, "data":data } })).as_bytes()).await.unwrap();
                calls.push(call);
            }
            calls
        });
        let (link, _events) = Link::open(client).await.unwrap();
        let store =
            zvs_contract::VectorStoreId::parse("0199aa11-5555-7111-8111-222222222222").unwrap();
        let mut input = zvs_contract::ChatSendInput::new(conversation_id, "question");
        let attachments = [
            Attachment::Image {
                path: "C:/image.png".to_owned(),
                name: "image.png".to_owned(),
            },
            Attachment::Store {
                id: store,
                name: "docs".to_owned(),
            },
        ];
        send_attachments(&link, &mut input, &attachments)
            .await
            .unwrap();
        let calls = fixture.await.unwrap();
        let channels: Vec<_> = calls
            .iter()
            .map(|c| c["channel"].as_str().unwrap())
            .collect();
        assert_eq!(
            channels,
            [
                "cli.images.import",
                "chat.conversations.get",
                "chat.conversations.updateStores",
                "chat.send"
            ]
        );
        assert_eq!(
            calls[2]["payload"]["attachedStoreIds"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        assert_eq!(calls[3]["payload"]["images"][0]["name"], "image.png");
        assert!(calls[3]["payload"]["images"][0].get("path").is_none());
    }

    fn pressed(code: KeyCode, modifiers: KeyModifiers) -> KeyEvent {
        KeyEvent::new(code, modifiers)
    }

    fn press(code: KeyCode) -> Event {
        Event::Key(KeyEvent::new(code, KeyModifiers::NONE))
    }

    fn release(code: KeyCode) -> Event {
        Event::Key(KeyEvent::new_with_kind(
            code,
            KeyModifiers::NONE,
            KeyEventKind::Release,
        ))
    }

    #[test]
    fn a_server_is_found_by_name_namespace_or_id() {
        let cases: Vec<Value> = serde_json::from_str(include_str!(
            "../../../packages/shared/fixtures/mcp/McpServerDto.valid.json"
        ))
        .expect("fixture");
        let mut server: McpServerDto =
            serde_json::from_value(cases[0]["value"].clone()).expect("server");
        server.name = "Qdrant Search".to_owned();
        let servers = vec![server.clone()];
        assert_eq!(find_server(&servers, "qdrant search"), Some(&server));
        assert_eq!(find_server(&servers, "qdrant"), Some(&server));
        assert_eq!(find_server(&servers, &server.id.to_string()), Some(&server));
        assert_eq!(find_server(&servers, "other"), None);
    }

    #[test]
    fn a_selection_copies_the_covered_cells_across_rows() {
        let screen = vec![
            "  hello world".to_owned(),
            "second line   ".to_owned(),
            "third".to_owned(),
        ];
        let across = Selection {
            anchor: (8, 0),
            cursor: (5, 1),
        };
        assert_eq!(selected_text(&screen, &across), "world\nsecond");
        let backwards = Selection {
            anchor: (5, 1),
            cursor: (8, 0),
        };
        assert_eq!(selected_text(&screen, &backwards), "world\nsecond");
        let tail = Selection {
            anchor: (0, 2),
            cursor: (40, 2),
        };
        assert_eq!(selected_text(&screen, &tail), "third");
    }

    #[test]
    fn an_enter_delivered_with_its_release_still_submits() {
        let batch = [press(KeyCode::Enter), release(KeyCode::Enter)];
        assert_eq!(translate(&batch), [Msg::Key(Key::Enter)]);
        let lf = [Event::Key(KeyEvent::new(
            KeyCode::Char('j'),
            KeyModifiers::CONTROL,
        ))];
        assert_eq!(translate(&lf), [Msg::Key(Key::Enter)]);
        assert_eq!(
            translate(&[press(KeyCode::Char('\r'))]),
            [Msg::Key(Key::Enter)]
        );
    }

    #[test]
    fn an_enter_followed_by_typed_text_in_one_batch_is_a_pasted_newline() {
        let batch = [
            press(KeyCode::Char('a')),
            press(KeyCode::Enter),
            release(KeyCode::Enter),
            press(KeyCode::Char('b')),
            press(KeyCode::Enter),
        ];
        assert_eq!(
            translate(&batch),
            [
                Msg::Key(Key::Char('a')),
                Msg::Key(Key::Newline),
                Msg::Key(Key::Char('b')),
                Msg::Key(Key::Enter),
            ]
        );
    }

    #[test]
    fn enter_submits_unless_shifted_or_part_of_a_paste() {
        assert_eq!(
            key(pressed(KeyCode::Enter, KeyModifiers::NONE), false),
            Some(Key::Enter)
        );
        assert_eq!(
            key(pressed(KeyCode::Enter, KeyModifiers::SHIFT), false),
            Some(Key::Newline)
        );
        assert_eq!(
            key(pressed(KeyCode::Enter, KeyModifiers::NONE), true),
            Some(Key::Newline)
        );
    }

    #[test]
    fn control_alt_and_function_keys_become_chords() {
        assert_eq!(
            key(pressed(KeyCode::Char('c'), KeyModifiers::CONTROL), false),
            Some(Key::Interrupt)
        );
        assert_eq!(
            key(pressed(KeyCode::Char('O'), KeyModifiers::CONTROL), false),
            Some(Key::Chord(Chord::ctrl('o')))
        );
        assert_eq!(
            key(pressed(KeyCode::Char('ы'), KeyModifiers::ALT), false),
            Some(Key::Chord(Chord::alt('s')))
        );
        assert_eq!(
            key(pressed(KeyCode::F(1), KeyModifiers::NONE), false),
            Some(Key::Chord(Chord::function(1)))
        );
        assert_eq!(
            key(
                pressed(
                    KeyCode::Char('@'),
                    KeyModifiers::CONTROL | KeyModifiers::ALT
                ),
                false
            ),
            Some(Key::Char('@'))
        );
        assert_eq!(
            key(pressed(KeyCode::Enter, KeyModifiers::ALT), false),
            Some(Key::Chord(Chord::alt_key(ChordKey::Enter)))
        );
        assert_eq!(
            key(pressed(KeyCode::Enter, KeyModifiers::SHIFT), false),
            Some(Key::Newline)
        );
        assert_eq!(
            key(pressed(KeyCode::Enter, KeyModifiers::ALT), true),
            Some(Key::Newline)
        );
        assert_eq!(
            key(pressed(KeyCode::Up, KeyModifiers::ALT), false),
            Some(Key::Chord(Chord::alt_key(ChordKey::Up)))
        );
        assert_eq!(
            key(pressed(KeyCode::Down, KeyModifiers::NONE), false),
            Some(Key::Down)
        );
        assert_eq!(
            key(pressed(KeyCode::Char('ж'), KeyModifiers::NONE), false),
            Some(Key::Char('ж'))
        );
    }
}
