pub mod attachments;
mod composer;
pub mod input;
pub mod modal;
pub mod overlay;
pub mod palette;
pub mod prompt;
pub mod shortcuts;
pub mod transcript;

use std::collections::VecDeque;

use zvs_contract::{
    AccountFamily, AllowRuleScope, AppError, BackgroundShellDto, BackgroundShellId,
    BackgroundShellStatusDto, BindFolderResultDto, ChatAnswerInput, ChatAttachDto, ChatCommand,
    ChatContextDto, ChatGoalDto, ChatGoalStepDto, ChatSendInput, ChatSkipInput, ChatWakeStepDto,
    CliSessionDto, CliTheme, ConversationDetailDto, ConversationDto, ConversationId,
    CreateMcpServerInput, ExecJudgeDto, ExecMode, ExecPolicyDto, FolderAccessAnswer,
    FolderGrantScope, GOAL_STEP_DOMAIN, GoalBudgetDto, GoalReason, GoalStatus, GoalUsageDto,
    HostEvent, HostEventDraft, McpOAuthState, McpServerDetailDto, McpServerDto, McpServerId,
    McpServerStatus, MessageId, NoteDto, NoteId, NoteSummaryDto, PinConversationInput,
    PolicyRuleDto, ProviderDto, ProviderId, ProviderUsageDto, RenameConversationInput,
    RunHandleDto, RunId, RunOutcomeStatus, SHELL_STEP_DOMAIN, ShellOutputDto, SkillDto, SkillId,
    ThinkingEffort, WAKE_STEP_DOMAIN, WorkingFolderAccess,
};
use zvs_contract::{
    AssistantPreferencesDto, COMPACTION_STEP_DOMAIN, ChatCompactionStepDto, ChatRecapStepDto,
    CliPreferencesDto, CompactionPhase, CompactionTrigger, RECAP_STEP_DOMAIN,
};
use zvs_contract::{
    CHAT_QUEUE_MAX, ChatQueueDto, ChatQueueStepDto, ChatQueuedMessageDto, QUEUE_STEP_DOMAIN,
};

use self::attachments::Attachment;
use self::input::Input;
use self::modal::{Content, Modal};
use self::overlay::{Action, Detail, Overlay, Panel, ProcessOutput, View};
use self::palette::{Arg, Command, Item, Palette, Pick, Sources, Sub, arg_slot, is_command_text};
use self::prompt::{Choice, Prompt, PromptKind};
use self::shortcuts::{Chord, ChordKey, Keymap, SHORTCUTS, Shortcut};
use self::transcript::{ShellEnd, ShellRun, Tone, Transcript};
use crate::copy;

pub const SCROLL_STEP: usize = 10;
pub const OUTPUT_POLL_TICKS: u64 = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Key {
    Char(char),
    SelectAll,
    WordLeft,
    WordRight,
    DeleteWord,
    Enter,
    Newline,
    Backspace,
    Delete,
    Left,
    Right,
    Up,
    Down,
    Home,
    End,
    Tab,
    Esc,
    PageUp,
    PageDown,
    Interrupt,
    Chord(Chord),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pointer {
    Press(u16, u16),
    Drag(u16, u16),
    Release(u16, u16),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Selection {
    pub anchor: (u16, u16),
    pub cursor: (u16, u16),
}

impl Selection {
    pub fn ordered(&self) -> ((u16, u16), (u16, u16)) {
        let key = |(x, y): (u16, u16)| (y, x);
        if key(self.anchor) <= key(self.cursor) {
            (self.anchor, self.cursor)
        } else {
            (self.cursor, self.anchor)
        }
    }

    pub fn contains(&self, x: u16, y: u16) -> bool {
        let ((start_x, start_y), (end_x, end_y)) = self.ordered();
        (y > start_y || (y == start_y && x >= start_x)) && (y < end_y || (y == end_y && x <= end_x))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    Connecting(&'static str),
    Offline(&'static str),
    Access,
    Chat,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Exit {
    Quiet,
    Message(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModelChoice {
    pub provider: ProviderId,
    pub provider_name: String,
    pub model: String,
    pub model_name: String,
    pub context_window: Option<u64>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum PolicyChange {
    Mode(ExecMode),
    Judge(Option<ExecJudgeDto>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct GoalState {
    pub status: GoalStatus,
    pub reason: Option<GoalReason>,
    pub usage: GoalUsageDto,
    pub budget: GoalBudgetDto,
    pub seen: u64,
}

impl GoalState {
    pub const fn of(goal: &ChatGoalDto, seen: u64) -> Self {
        Self {
            status: goal.status,
            reason: goal.reason,
            usage: goal.usage,
            budget: goal.budget,
            seen,
        }
    }

    pub const fn started(seen: u64) -> Self {
        Self {
            status: GoalStatus::Active,
            reason: None,
            usage: GoalUsageDto {
                rounds: 0,
                tokens: 0,
                elapsed_ms: 0,
            },
            budget: GoalBudgetDto {
                rounds: zvs_contract::GOAL_DEFAULT_ROUNDS,
                tokens: zvs_contract::GOAL_DEFAULT_TOKENS,
                minutes: zvs_contract::GOAL_DEFAULT_MINUTES,
            },
            seen,
        }
    }

    pub const fn active(&self) -> bool {
        matches!(self.status, GoalStatus::Active)
    }

    pub const fn shown(&self) -> bool {
        matches!(self.status, GoalStatus::Active | GoalStatus::Paused)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum Request {
    LinkAccount(AccountFamily),
    CancelLink(AccountFamily),
    RetryHost,
    OpenDesktop(ConversationId),
    OpenUrl(String),
    Open,
    GrantFolder,
    Providers,
    Policy,
    Create {
        provider: ProviderId,
        model: String,
    },
    Bind {
        id: ConversationId,
        grant: Option<FolderGrantScope>,
    },
    Send(Box<ChatSendInput>),
    SendAttachments {
        input: Box<ChatSendInput>,
        attachments: Vec<Attachment>,
    },
    AttachmentOptions {
        images: bool,
    },
    Cancel(RunId),
    StopSubagent(RunId),
    StopGoal(ConversationId),
    ContinueGoal(ConversationId),
    QueueList(ConversationId),
    QueueAdd {
        id: ConversationId,
        text: String,
    },
    QueueEdit {
        id: ConversationId,
        message: String,
        text: String,
    },
    QueueRemove {
        id: ConversationId,
        message: String,
    },
    QueueSend(ConversationId),
    Approve {
        run: RunId,
        approval: String,
    },
    Deny {
        run: RunId,
        approval: String,
    },
    AllowRule {
        run: RunId,
        approval: String,
        scope: AllowRuleScope,
    },
    AnswerFolder {
        run: RunId,
        approval: String,
        answer: FolderAccessAnswer,
    },
    Answer(ChatAnswerInput),
    Skip(ChatSkipInput),
    Conversations,
    Load(ConversationId),
    Rename(RenameConversationInput),
    Pin(PinConversationInput),
    Branch {
        id: ConversationId,
        message: Option<MessageId>,
    },
    Attach(ConversationId),
    Context {
        conversation: Option<ConversationId>,
        provider: ProviderId,
        model: String,
    },
    Skills,
    GetSkill(SkillId),
    InspectSkill(String),
    GetServer(McpServerId),
    Servers,
    Usage(ProviderId),
    Activity,
    SetSkill {
        id: SkillId,
        enabled: bool,
    },
    StartServer(McpServerId),
    StopServer(McpServerId),
    AddServer(Box<CreateMcpServerInput>),
    InspectServer(String),
    FindAuthServer(String),
    SignIn(McpServerId),
    CancelSignIn(McpServerId),
    SetPolicy(PolicyChange),
    FocusVerification,
    Shell(String),
    StopShell,
    Copy(Selection),
    CopyInput(String),
    SaveShortcuts(serde_json::Value),
    SaveTheme(CliTheme),
    Compact {
        id: ConversationId,
        instructions: Option<String>,
    },
    Assistant,
    SetAssistant(AssistantPreferencesDto),
    SavePreferences(CliPreferencesDto),
    Processes(ConversationId),
    ProcessOutput {
        id: BackgroundShellId,
        since: Option<u64>,
    },
    KillProcess(BackgroundShellId),
    Notes(ConversationId),
    ReadNote {
        conversation: ConversationId,
        name: Option<String>,
        id: Option<NoteId>,
    },
    RemoveNote {
        conversation: ConversationId,
        name: String,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub enum Msg {
    AccountLinked(AccountFamily, Result<Vec<ProviderDto>, AppError>),
    DesktopOpened(bool),
    Key(Key),
    Paste(String),
    AttachmentOptions(Result<Vec<Attachment>, AppError>),
    Scroll(isize, u16, u16),
    Resize(u16, u16),
    Tick,
    Connected,
    Unreachable(&'static str),
    Event(Box<HostEvent>),
    Closed,
    DesktopClosed(Vec<zvs_contract::StreamId>),
    Opened(Result<CliSessionDto, AppError>),
    FolderGranted(Result<CliSessionDto, AppError>),
    Providers(Result<Vec<ProviderDto>, AppError>),
    Policy(Result<ExecPolicyDto, AppError>),
    Created(Result<ConversationDto, AppError>),
    Renamed(Result<ConversationDto, AppError>),
    Pinned(Result<ConversationDto, AppError>),
    Branched(Result<ConversationDto, AppError>),
    Bound(Result<BindFolderResultDto, AppError>),
    Sent(Result<RunHandleDto, AppError>),
    AttachmentsSent {
        result: Result<RunHandleDto, AppError>,
        text: String,
        attachments: Vec<Attachment>,
    },
    GoalStopped(Result<ConversationDto, AppError>),
    Queue(Result<ChatQueueDto, AppError>),
    Answered(Result<(), AppError>),
    RuleAdded(Result<PolicyRuleDto, AppError>),
    Conversations(Result<Vec<ConversationDto>, AppError>),
    Loaded(Result<ConversationDetailDto, AppError>),
    Attached(Result<Option<ChatAttachDto>, AppError>),
    Context(Result<ChatContextDto, AppError>),
    Usage(Result<Option<ProviderUsageDto>, AppError>),
    Activity(Result<zvs_contract::ChatActivityDto, AppError>),
    Skills(Result<Vec<SkillDto>, AppError>),
    SkillInspected(Result<zvs_contract::SkillDetailDto, AppError>),
    SkillDetail(SkillId, Result<zvs_contract::SkillDetailDto, AppError>),
    ServerDetail(McpServerId, Result<McpServerDetailDto, AppError>),
    Servers(Result<Vec<McpServerDto>, AppError>),
    SkillChanged(Result<SkillDto, AppError>),
    ServerChanged(Result<McpServerDto, AppError>),
    ServerAdded(Result<McpServerDto, AppError>),
    Inspected(Result<McpServerDetailDto, AppError>),
    AuthServer(Result<McpServerDto, AppError>),
    SignedIn(Result<McpServerDto, AppError>),
    PolicySet(PolicyChange, Result<ExecPolicyDto, AppError>),
    Notice(zvs_contract::CliNotice),
    ShellOutput(String),
    ShellEnded(ShellEnd),
    Pointer(Pointer),
    Copied(Option<usize>),
    ShortcutsSaved(bool),
    ThemeSaved(bool),
    ThemeChanged(CliTheme),
    CompactStarted(Result<RunHandleDto, AppError>),
    Assistant(Result<AssistantPreferencesDto, AppError>),
    PreferencesSaved(bool),
    PreferencesChanged(CliPreferencesDto),
    Processes(ConversationId, Result<Vec<BackgroundShellDto>, AppError>),
    ProcessOutput(Result<ShellOutputDto, AppError>),
    ProcessKilled(Result<BackgroundShellDto, AppError>),
    Notes(Result<Vec<NoteSummaryDto>, AppError>),
    Note(Result<NoteDto, AppError>),
    NoteRemoved(String, Result<(), AppError>),
}

#[derive(Debug, Clone, PartialEq)]
pub struct App {
    pub phase: Phase,
    pub folder: String,
    pub grant: Option<FolderGrantScope>,
    bind_resumed_folder: bool,
    pub conversation: Option<ConversationDto>,
    pub providers: Vec<ProviderDto>,
    pub model: Option<ModelChoice>,
    pub effort: ThinkingEffort,
    pub linking: Option<AccountFamily>,
    pub joining: Option<McpServerId>,
    pub signing: Option<McpServerId>,
    pub lookup_arg: Option<Arg>,
    pub lookup_skills: Option<Vec<SkillDto>>,
    pub lookup_servers: Option<Vec<McpServerDto>>,
    pub lookup_conversations: Option<Vec<ConversationDto>>,
    pub picked_load: bool,
    pub resume: Option<ConversationId>,
    pub mode: ExecMode,
    pub policy: Option<ExecPolicyDto>,
    pub overlay: Option<Overlay>,
    pub verification: Option<String>,
    pub consent_pending: bool,
    pub shell: Option<ShellRun>,
    pub selection: Option<Selection>,
    pub transcript: Transcript,
    pub input: Input,
    pub palette: Palette,
    pub prompts: VecDeque<Prompt>,
    pub prompt_scroll: usize,
    pub run: Option<RunHandleDto>,
    pub awaiting: bool,
    pub held: Vec<HostEvent>,
    pub cancelling: bool,
    pub pending: Option<String>,
    pub pending_command: Option<ChatCommand>,
    pub goal: Option<GoalState>,
    pub goal_stop_armed: bool,
    pub queue: Vec<ChatQueuedMessageDto>,
    pub queue_urgent: bool,
    pub queue_selected: Option<usize>,
    pub queue_editing: Option<(String, Input)>,
    pub expanded: bool,
    pub scroll: usize,
    pub escape_armed: bool,
    pub modal: Option<Modal>,
    pub goal_plan: Vec<zvs_contract::AgenticPlanStepDto>,
    pub attachment_options: Vec<Attachment>,
    pub attachment_lookup: Option<bool>,
    pub attachment_selected: usize,
    pub outgoing_attachments: Vec<Attachment>,
    pub keymap: Keymap,
    pub theme: CliTheme,
    pub compacting: bool,
    pub auto_compacting: bool,
    pub compacted_notice: bool,
    pub assistant: Option<AssistantPreferencesDto>,
    pub auto_copy: bool,
    pub status: Option<(Tone, String)>,
    pub context_percent: Option<u64>,
    pub processes: Vec<BackgroundShellDto>,
    pub subagents: Vec<zvs_contract::ChatToolCallDto>,
    pub viewport: (u16, u16),
    pub frame: u64,
    pub started: u64,
    pub exit: Option<Exit>,
}

pub fn default_model(providers: &[ProviderDto]) -> Option<ModelChoice> {
    providers.iter().find_map(|provider| {
        let models = &provider.models;
        let model = models
            .iter()
            .find(|model| {
                model.available && Some(&model.id) == provider.summary.default_model_id.as_ref()
            })
            .or_else(|| models.iter().find(|model| model.available))?;
        Some(ModelChoice {
            provider: provider.summary.id,
            provider_name: provider.summary.name.clone(),
            model: model.external_id.clone(),
            model_name: model.display_name.clone(),
            context_window: model.context_window,
        })
    })
}

impl App {
    pub fn new(folder: &str) -> Self {
        Self {
            phase: Phase::Connecting(copy::CONNECTING),
            folder: folder.to_owned(),
            grant: None,
            bind_resumed_folder: false,
            conversation: None,
            providers: Vec::new(),
            model: None,
            effort: ThinkingEffort::Auto,
            linking: None,
            joining: None,
            signing: None,
            lookup_arg: None,
            lookup_skills: None,
            lookup_servers: None,
            lookup_conversations: None,
            picked_load: false,
            resume: None,
            mode: ExecMode::AlwaysAsk,
            policy: None,
            overlay: None,
            verification: None,
            consent_pending: false,
            shell: None,
            selection: None,
            transcript: Transcript::default(),
            input: Input::default(),
            palette: Palette::default(),
            prompts: VecDeque::new(),
            prompt_scroll: 0,
            run: None,
            awaiting: false,
            held: Vec::new(),
            cancelling: false,
            pending: None,
            pending_command: None,
            goal: None,
            goal_stop_armed: false,
            queue: Vec::new(),
            queue_urgent: false,
            queue_selected: None,
            queue_editing: None,
            expanded: false,
            scroll: 0,
            escape_armed: false,
            modal: None,
            goal_plan: Vec::new(),
            attachment_options: Vec::new(),
            attachment_lookup: None,
            attachment_selected: 0,
            outgoing_attachments: Vec::new(),
            keymap: Keymap::default(),
            theme: CliTheme::default(),
            compacting: false,
            auto_compacting: false,
            compacted_notice: false,
            assistant: None,
            auto_copy: true,
            status: None,
            context_percent: None,
            processes: Vec::new(),
            subagents: Vec::new(),
            viewport: (80, 24),
            frame: 0,
            started: 0,
            exit: None,
        }
    }

    pub const fn busy(&self) -> bool {
        self.run.is_some() || self.awaiting
    }

    pub fn active_theme(&self) -> CliTheme {
        self.overlay
            .as_ref()
            .filter(|overlay| overlay.panel == Panel::Theme)
            .and_then(|overlay| {
                let rows = overlay.rows(&self.view());
                rows.get(overlay.selected.min(rows.len().saturating_sub(1)))
                    .and_then(|row| CliTheme::parse(&row.key))
            })
            .unwrap_or(self.theme)
    }

    fn palette_allowed(&self) -> bool {
        self.prompts.is_empty() && self.modal.is_none() && self.overlay.is_none()
    }

    pub fn sources(&self) -> Sources<'_> {
        Sources {
            servers: self.lookup_servers.as_deref(),
            skills: self.lookup_skills.as_deref(),
            conversations: self.lookup_conversations.as_deref(),
            folder: &self.folder,
            subagents: &self.subagents,
            goal: self.goal.map(|goal| goal.status),
        }
    }

    pub fn goal_elapsed_ms(&self) -> u64 {
        self.goal.map_or(0, |goal| {
            let running = if goal.active() {
                self.frame.saturating_sub(goal.seen) * 1000
                    / crate::ui::transcript::TICKS_PER_SECOND
            } else {
                0
            };
            goal.usage.elapsed_ms.saturating_add(running)
        })
    }

    pub fn palette_open(&self) -> bool {
        let text = self.input.text();
        self.palette_allowed()
            && is_command_text(text)
            && (palette::loading(text, &self.sources())
                || !palette::matches(text, &self.sources()).is_empty())
    }

    fn lookup(&mut self) -> Vec<Request> {
        if self.attachments_open() {
            let images = self.supports_images();
            if self.attachment_lookup != Some(images) {
                self.attachment_lookup = Some(images);
                return vec![Request::AttachmentOptions { images }];
            }
            return Vec::new();
        }
        self.attachment_lookup = None;
        let wanted = if self.palette_allowed() {
            arg_slot(self.input.text()).map(|slot| slot.arg)
        } else {
            None
        };
        if wanted == self.lookup_arg {
            return Vec::new();
        }
        self.lookup_arg = wanted;
        match wanted {
            Some(Arg::Server) => {
                self.lookup_servers = None;
                vec![Request::Servers]
            }
            Some(Arg::Conversation) => {
                self.lookup_conversations = None;
                vec![Request::Conversations]
            }
            Some(Arg::Skill) => {
                self.lookup_skills = None;
                vec![Request::Skills]
            }
            Some(Arg::Subagent | Arg::Theme) | None => Vec::new(),
        }
    }

    fn pick(&mut self, pick: Pick) -> Vec<Request> {
        match pick {
            Pick::Subagent { run, stop } => {
                self.input.take();
                if stop {
                    self.stop_subagent(run)
                } else {
                    self.modal = Some(Modal::new(Content::Subagent(run.to_string())));
                    Vec::new()
                }
            }
            Pick::Server(id) => {
                self.input.take();
                vec![Request::InspectServer(id.to_string())]
            }
            Pick::ServerAuth(id) => {
                self.input.take();
                let server = self
                    .lookup_servers
                    .as_ref()
                    .and_then(|list| list.iter().find(|s| s.id == id))
                    .cloned();
                server.map_or_else(Vec::new, |server| self.sign_in(&server))
            }
            Pick::Skill(id) => {
                self.input.take();
                self.open_skill(id, None);
                vec![Request::GetSkill(id)]
            }
            Pick::Theme(theme) => {
                self.input.take();
                self.act(Action::SetTheme(theme))
            }
            Pick::Conversation(id) => {
                if self.busy() {
                    self.status = Some((Tone::Info, copy::BUSY.to_owned()));
                    return Vec::new();
                }
                self.input.take();
                self.picked_load = true;
                vec![Request::Load(id)]
            }
        }
    }

    fn typed_argument(&mut self, command: Command, argument: &str) -> Vec<Request> {
        let wanted = argument.to_lowercase();
        match command {
            Command::Theme => {
                let found = CliTheme::ALL.iter().copied().find(|theme| {
                    theme.as_str() == wanted
                        || overlay::theme_label(*theme).to_lowercase() == wanted
                });
                match found {
                    Some(theme) => self.pick(Pick::Theme(theme)),
                    None => {
                        self.status = Some((
                            Tone::Error,
                            format!("{}: {argument}", copy::THEME_NOT_FOUND),
                        ));
                        Vec::new()
                    }
                }
            }
            Command::Resume => {
                if let Some(id) = ConversationId::parse(argument) {
                    return self.pick(Pick::Conversation(id));
                }
                if let Some(id) =
                    crate::boot::dialog_alias(std::path::Path::new(&self.folder), argument)
                {
                    return self.pick(Pick::Conversation(id));
                }
                let found = self.lookup_conversations.as_deref().and_then(|known| {
                    overlay::in_folder(known, &self.folder)
                        .into_iter()
                        .find(|conversation| conversation.title.to_lowercase() == wanted)
                        .map(|conversation| conversation.id)
                });
                match found {
                    Some(id) => self.pick(Pick::Conversation(id)),
                    None => {
                        self.status = Some((
                            Tone::Error,
                            format!("{}: {argument}", copy::RESUME_NOT_FOUND),
                        ));
                        Vec::new()
                    }
                }
            }
            other => self.command(other),
        }
    }

    pub fn capturing(&self) -> bool {
        self.overlay
            .as_ref()
            .is_some_and(|overlay| overlay.capturing.is_some())
    }

    pub fn key_sections(&self) -> Vec<(&'static str, Vec<(String, String)>)> {
        vec![
            (
                copy::SHORTCUTS_TITLE,
                SHORTCUTS
                    .iter()
                    .map(|shortcut| {
                        (
                            self.keymap.label(*shortcut),
                            shortcut.description().to_owned(),
                        )
                    })
                    .collect(),
            ),
            (
                copy::KEYS_TITLE,
                copy::KEYS
                    .iter()
                    .map(|(keys, meaning)| ((*keys).to_owned(), (*meaning).to_owned()))
                    .collect(),
            ),
        ]
    }

    pub fn show_welcome(&self) -> bool {
        self.transcript.entries.is_empty() && self.transcript.live.is_none() && self.shell.is_none()
    }

    pub fn shell_mode(&self) -> bool {
        self.prompts.is_empty() && self.overlay.is_none() && self.input.text().starts_with('!')
    }

    fn submit_shell(&mut self, text: &str) -> Vec<Request> {
        let command = text.trim_start_matches('!').trim();
        if command.is_empty() {
            return Vec::new();
        }
        if self.shell.is_some() {
            self.input.set(text);
            self.status = Some((Tone::Info, copy::SHELL_BUSY.to_owned()));
            return Vec::new();
        }
        self.shell = Some(ShellRun::new(command));
        self.started = self.frame;
        self.scroll = 0;
        vec![Request::Shell(command.to_owned())]
    }

    fn fail(&mut self, error: &AppError) {
        self.transcript.notice(Tone::Error, error.message.clone());
    }

    fn quit(&mut self, message: Option<&str>) {
        self.exit = Some(message.map_or(Exit::Quiet, |text| Exit::Message(text.to_owned())));
    }

    pub fn update(&mut self, message: Msg) -> Vec<Request> {
        let typed = matches!(message, Msg::Key(_) | Msg::Paste(_));
        let mut requests = self.apply(message);
        self.subagents = self.transcript.subagents();
        if let Some(overlay) = &mut self.overlay
            && matches!(overlay.panel, Panel::Subagents | Panel::StopSubagents)
        {
            overlay.subagents.clone_from(&self.subagents);
        }
        if typed && self.exit.is_none() {
            requests.extend(self.lookup());
        }
        requests
    }

    fn apply(&mut self, message: Msg) -> Vec<Request> {
        match message {
            Msg::Key(key) => self.key(key),
            Msg::AttachmentOptions(result) => {
                match result {
                    Ok(options) => self.attachment_options = options,
                    Err(error) => self.status = Some((Tone::Error, error.message)),
                }
                Vec::new()
            }
            Msg::Paste(text) => {
                if let Some(other) = self.question_input() {
                    other.insert(&text);
                } else if self.prompts.is_empty() && self.modal.is_none() && self.overlay.is_none()
                {
                    if self.supports_images()
                        && let Some(image) = attachments::image_path(&text)
                    {
                        if self
                            .input
                            .attachments()
                            .iter()
                            .filter(|a| a.image())
                            .count()
                            < zvs_contract::IMAGES_MAX
                        {
                            self.input.attach(image, self.input.cursor());
                        } else {
                            self.status = Some((Tone::Error, copy::ATTACHMENTS_LIMIT.to_owned()));
                        }
                    } else {
                        self.input.insert(&text);
                    }
                }
                Vec::new()
            }
            Msg::Resize(width, height) => {
                self.viewport = (width, height);
                Vec::new()
            }
            Msg::Scroll(delta, x, y) => {
                self.scroll = crate::ui::scroll_transcript(self, delta, Some((x, y)));
                Vec::new()
            }
            Msg::Tick => {
                self.frame = self.frame.wrapping_add(1);
                self.poll_output()
            }
            Msg::Processes(owner, result) => {
                self.adopt_processes(owner, result);
                Vec::new()
            }
            Msg::Notes(result) => {
                match result {
                    Ok(list) => {
                        if let Some(overlay) = self.overlay_for(Panel::Notes) {
                            overlay.notes = list;
                            overlay.loading = false;
                        }
                    }
                    Err(error) => {
                        if self.overlay_for(Panel::Notes).is_some() {
                            self.panel_failed(&error);
                        }
                    }
                }
                Vec::new()
            }
            Msg::Note(result) => {
                self.adopt_note(result);
                Vec::new()
            }
            Msg::NoteRemoved(name, result) => self.note_removed(&name, result),
            Msg::ProcessOutput(result) => {
                self.adopt_output(result);
                Vec::new()
            }
            Msg::ProcessKilled(result) => {
                match result {
                    Ok(shell) => {
                        self.replace_process(shell);
                        self.status = Some((Tone::Success, copy::PROCESS_STOPPED.to_owned()));
                    }
                    Err(error) => self.status = Some((Tone::Error, error.message)),
                }
                Vec::new()
            }
            Msg::Connected => vec![Request::Open, Request::Providers, Request::Policy],
            Msg::AccountLinked(family, result) => {
                self.linking = None;
                match result {
                    Ok(providers) => {
                        let linked: Vec<_> = providers
                            .iter()
                            .filter(|provider| {
                                provider.summary.adapter.account_family() == Some(family)
                                    && provider.summary.enabled
                            })
                            .cloned()
                            .collect();
                        self.providers = providers;
                        if let Some(choice) = default_model(&linked)
                            && self.can_select_model(&choice)
                        {
                            self.model = Some(choice);
                        }
                        self.effort = ThinkingEffort::Auto;
                        self.status = Some((
                            Tone::Success,
                            format!(
                                "{} {}",
                                overlay::account_label(family),
                                copy::CONNECT_LINKED
                            ),
                        ));
                    }
                    Err(error)
                        if error.code == zvs_contract::AppErrorCode::Conflict
                            && error
                                .details
                                .as_ref()
                                .and_then(|details| details.get("reason"))
                                == Some(&serde_json::json!("browser_disabled")) =>
                    {
                        self.transcript.notice(Tone::Info, error.message);
                    }
                    Err(error) => self.fail(&error),
                }
                Vec::new()
            }
            Msg::DesktopOpened(opened) => {
                self.status = Some(if opened {
                    (Tone::Success, copy::DESKTOP_OPENED.to_owned())
                } else {
                    (Tone::Error, copy::DESKTOP_FAILED.to_owned())
                });
                Vec::new()
            }
            Msg::Pointer(pointer) => self.pointer(pointer),
            Msg::ShortcutsSaved(saved) => {
                if !saved {
                    self.status = Some((Tone::Error, copy::SHORTCUTS_SAVE_FAILED.to_owned()));
                }
                Vec::new()
            }
            Msg::ThemeSaved(saved) => {
                if !saved {
                    self.status = Some((Tone::Error, copy::THEME_SAVE_FAILED.to_owned()));
                }
                Vec::new()
            }
            Msg::ThemeChanged(theme) => {
                self.theme = theme;
                Vec::new()
            }
            Msg::CompactStarted(result) => {
                self.awaiting = false;
                match result {
                    Ok(handle) => {
                        let stream = handle.stream_id;
                        self.run = Some(handle);
                        let held = std::mem::take(&mut self.held);
                        held.into_iter()
                            .filter(|event| event.stream_id == stream)
                            .flat_map(|event| self.event(event))
                            .collect()
                    }
                    Err(error) => {
                        self.compacting = false;
                        self.held.clear();
                        self.fail(&error);
                        Vec::new()
                    }
                }
            }
            Msg::Assistant(result) => {
                match result {
                    Ok(preferences) => {
                        self.assistant = Some(preferences);
                        if let Some(overlay) = self.overlay_for(Panel::Config) {
                            overlay.loading = false;
                        }
                    }
                    Err(error) => self.panel_failed(&error),
                }
                Vec::new()
            }
            Msg::PreferencesSaved(saved) => {
                if !saved {
                    self.status = Some((Tone::Error, copy::PREFERENCES_SAVE_FAILED.to_owned()));
                }
                Vec::new()
            }
            Msg::PreferencesChanged(preferences) => {
                self.auto_copy = preferences.auto_copy;
                Vec::new()
            }
            Msg::Copied(copied_opt) => {
                self.status = Some(match copied_opt {
                    Some(n) => {
                        let message = format!("{} ({})", copy::COPIED, n);
                        (Tone::Success, message)
                    }
                    None => (Tone::Error, copy::COPY_FAILED.to_owned()),
                });
                Vec::new()
            }
            Msg::ShellOutput(line) => {
                if let Some(shell) = self.shell.as_mut() {
                    shell.push(line);
                }
                Vec::new()
            }
            Msg::ShellEnded(end) => {
                if let Some(mut shell) = self.shell.take() {
                    shell.end = Some(end);
                    self.transcript
                        .entries
                        .push(transcript::Entry::Shell(Box::new(shell)));
                }
                Vec::new()
            }
            Msg::Notice(zvs_contract::CliNotice::AccountVerification { origin, shown }) => {
                if shown {
                    self.verification = Some(origin);
                    return vec![Request::FocusVerification];
                }
                if self.verification.as_deref() == Some(origin.as_str()) {
                    self.verification = None;
                }
                Vec::new()
            }
            Msg::Notice(zvs_contract::CliNotice::Consent { pending }) => {
                self.consent_pending = pending;
                Vec::new()
            }
            Msg::Unreachable(message) => {
                self.phase = Phase::Offline(message);
                Vec::new()
            }
            Msg::DesktopClosed(streams) => {
                self.verification = None;
                self.consent_pending = false;
                for provider in &mut self.providers {
                    if matches!(
                        provider.summary.adapter,
                        zvs_contract::AdapterFamily::QwenWeb | zvs_contract::AdapterFamily::ZaiWeb
                    ) {
                        for model in &mut provider.models {
                            model.available = false;
                            model.unavailable_reason = Some(copy::BROWSER_DISCONNECTED.to_owned());
                        }
                    }
                }
                if let Some(run) = &self.run
                    && streams.contains(&run.stream_id)
                {
                    return self.event(HostEvent::new(
                        run.stream_id,
                        0,
                        0,
                        HostEventDraft::End {
                            outcome: zvs_contract::RunOutcomeDto {
                                status: RunOutcomeStatus::Failed,
                                code: None,
                                message: Some(copy::DISCONNECTED.to_owned()),
                            },
                        },
                    ));
                }
                Vec::new()
            }
            Msg::Closed => {
                self.quit(Some(copy::DISCONNECTED));
                Vec::new()
            }
            Msg::FolderGranted(result) => {
                match result {
                    Ok(session) if session.access == WorkingFolderAccess::Granted => {
                        self.folder = session.folder;
                        self.phase = Phase::Chat;
                        self.bind_resumed_folder = self.resume.is_some();
                        return self.pending_resume();
                    }
                    Ok(_) => self.quit(Some(copy::ACCESS_SAVE_FAILED)),
                    Err(error) => self.quit(Some(&error.message)),
                }
                Vec::new()
            }
            Msg::Opened(result) => {
                match result {
                    Ok(session) => {
                        self.folder = session.folder;
                        if session.access == WorkingFolderAccess::Granted {
                            self.phase = Phase::Chat;
                            return self.pending_resume();
                        }
                        self.phase = Phase::Access;
                        self.prompts.push_back(Prompt::access(&self.folder));
                    }
                    Err(error) => self.quit(Some(&error.message)),
                }
                Vec::new()
            }
            Msg::Providers(result) => {
                match result {
                    Ok(providers) => {
                        self.providers = providers;
                        self.model = self
                            .saved_model()
                            .or_else(|| default_model(&self.providers));
                    }
                    Err(error) => self.fail(&error),
                }
                Vec::new()
            }
            Msg::Policy(result) => {
                match result {
                    Ok(policy) => self.adopt_policy(policy),
                    Err(error) => self.panel_failed(&error),
                }
                Vec::new()
            }
            Msg::PolicySet(change, result) => {
                match result {
                    Ok(policy) => {
                        self.adopt_policy(policy);
                        let text = match change {
                            PolicyChange::Judge(_) => copy::JUDGE_SET,
                            PolicyChange::Mode(_) => copy::MODE_SET,
                        };
                        self.status = Some((Tone::Success, text.to_owned()));
                    }
                    Err(error) => self.status = Some((Tone::Error, error.message)),
                }
                Vec::new()
            }
            Msg::Conversations(result) => {
                match result {
                    Ok(list) => {
                        if self.lookup_arg == Some(Arg::Conversation) {
                            self.lookup_conversations = Some(list.clone());
                        }
                        if let Some(overlay) = self.overlay_for(Panel::Resume) {
                            overlay.conversations = list;
                            overlay.loading = false;
                        }
                    }
                    Err(error) => {
                        self.lookup_conversations.get_or_insert_with(Vec::new);
                        self.panel_failed(&error);
                    }
                }
                Vec::new()
            }
            Msg::Context(result) => {
                match result {
                    Ok(context) => {
                        self.context_percent = context
                            .total
                            .saturating_mul(100)
                            .checked_div(context.context_window);
                        if let Some(overlay) = self.overlay_for(Panel::Context) {
                            overlay.context = Some(context);
                            overlay.loading = false;
                        }
                    }
                    Err(error) => self.panel_failed(&error),
                }
                Vec::new()
            }
            Msg::Usage(result) => {
                if let (Ok(usage), Some(overlay)) = (result, self.overlay_for(Panel::Context)) {
                    overlay.usage = usage;
                }
                Vec::new()
            }
            Msg::Activity(result) => {
                if let Some(overlay) = self.overlay_for(Panel::Activity) {
                    overlay.activity = result.ok();
                    overlay.loading = false;
                }
                Vec::new()
            }
            Msg::Skills(result) => {
                if self.lookup_arg == Some(Arg::Skill) {
                    self.lookup_skills = Some(result.as_ref().cloned().unwrap_or_default());
                }
                match result {
                    Ok(list) => {
                        if let Some(overlay) = self.overlay_for(Panel::Skills) {
                            overlay.skills = list;
                            overlay.loading = false;
                        }
                    }
                    Err(error) => self.panel_failed(&error),
                }
                Vec::new()
            }
            Msg::SkillInspected(result) => {
                match result {
                    Ok(detail) if self.palette_allowed() => {
                        self.open_skill(detail.skill.id, Some(detail));
                    }
                    Ok(_) => {}
                    Err(error) => self.status = Some((Tone::Error, error.message)),
                }
                Vec::new()
            }
            Msg::SkillDetail(id, result) => {
                if let Some(overlay) = self.overlay_for(Panel::SkillDetail)
                    && let Some(Detail::Skill(target, content)) = &mut overlay.detail
                    && *target == id
                {
                    *content = Some(result.map(Box::new).map_err(|error| error.message));
                }
                Vec::new()
            }
            Msg::ServerDetail(id, result) => {
                if let Some(overlay) = self.overlay_for(Panel::McpDetail)
                    && let Some(Detail::Server(target, content)) = &mut overlay.detail
                    && *target == id
                {
                    *content = Some(result.map(Box::new).map_err(|error| error.message));
                }
                Vec::new()
            }
            Msg::Servers(result) => {
                match result {
                    Ok(list) => {
                        if self.lookup_arg == Some(Arg::Server) {
                            self.lookup_servers = Some(list.clone());
                        }
                        if let Some(overlay) = self.overlay_for(Panel::Mcp) {
                            overlay.servers = list;
                            overlay.loading = false;
                        }
                    }
                    Err(error) => {
                        self.lookup_servers.get_or_insert_with(Vec::new);
                        self.panel_failed(&error);
                    }
                }
                Vec::new()
            }
            Msg::SkillChanged(result) => {
                match result {
                    Ok(skill) => {
                        let text = if skill.enabled {
                            copy::SKILL_ENABLED
                        } else {
                            copy::SKILL_DISABLED
                        };
                        self.status = Some((Tone::Success, text.to_owned()));
                        if let Some(overlay) = self.overlay_for(Panel::Skills)
                            && let Some(known) =
                                overlay.skills.iter_mut().find(|known| known.id == skill.id)
                        {
                            *known = skill;
                        }
                    }
                    Err(error) => self.status = Some((Tone::Error, error.message)),
                }
                Vec::new()
            }
            Msg::ServerChanged(result) => {
                match result {
                    Ok(server) if self.joining == Some(server.id) => {
                        self.joining = None;
                        self.merge_server(&server);
                        return self.joined(&server);
                    }
                    Ok(server) => {
                        let running = matches!(
                            server.status,
                            McpServerStatus::Connected | McpServerStatus::Starting
                        );
                        let text = if running {
                            copy::MCP_STARTED
                        } else {
                            copy::MCP_HALTED
                        };
                        self.status = Some((Tone::Success, text.to_owned()));
                        if let Some(overlay) = self.overlay_for(Panel::Mcp)
                            && let Some(known) = overlay
                                .servers
                                .iter_mut()
                                .find(|known| known.id == server.id)
                        {
                            *known = server;
                        }
                    }
                    Err(error) => {
                        self.joining = None;
                        self.status = Some((Tone::Error, error.message));
                    }
                }
                Vec::new()
            }
            Msg::ServerAdded(result) => match result {
                Ok(server) => {
                    self.joining = Some(server.id);
                    self.status = Some((
                        Tone::Info,
                        format!("{} «{}»…", copy::MCP_STARTING_SERVER, server.name),
                    ));
                    if let Some(overlay) = self.overlay_for(Panel::Mcp) {
                        overlay.servers.push(server.clone());
                    }
                    vec![Request::StartServer(server.id)]
                }
                Err(error) => {
                    self.status = Some((Tone::Error, error.message));
                    Vec::new()
                }
            },
            Msg::Inspected(result) => {
                match result {
                    Ok(detail) => {
                        self.transcript
                            .entries
                            .push(transcript::Entry::Server(Box::new(detail)));
                        self.scroll = 0;
                    }
                    Err(error) => self.status = Some((Tone::Error, error.message)),
                }
                Vec::new()
            }
            Msg::AuthServer(result) => match result {
                Ok(server) => self.sign_in(&server),
                Err(error) => {
                    self.status = Some((Tone::Error, error.message));
                    Vec::new()
                }
            },
            Msg::SignedIn(result) => {
                self.signing = None;
                match result {
                    Ok(server) => {
                        self.merge_server(&server);
                        self.status = Some(server_outcome(&server, Some(copy::MCP_SIGNED_IN)));
                    }
                    Err(error) => self.status = Some((Tone::Error, error.message)),
                }
                Vec::new()
            }
            Msg::Renamed(result) => {
                match result {
                    Ok(updated) => {
                        if let Some(current) =
                            self.conversation.as_mut().filter(|c| c.id == updated.id)
                        {
                            current.title = updated.title;
                        }
                        self.status = Some((Tone::Success, copy::DIALOG_RENAMED.to_owned()));
                    }
                    Err(error) => self.status = Some((Tone::Error, error.message)),
                }
                Vec::new()
            }
            Msg::Pinned(result) => {
                match result {
                    Ok(updated) => {
                        if let Some(current) =
                            self.conversation.as_mut().filter(|c| c.id == updated.id)
                        {
                            current.pinned = updated.pinned;
                        }
                        let message = if updated.pinned {
                            copy::DIALOG_PINNED
                        } else {
                            copy::DIALOG_UNPINNED
                        };
                        self.status = Some((Tone::Success, message.to_owned()));
                    }
                    Err(error) => self.status = Some((Tone::Error, error.message)),
                }
                Vec::new()
            }
            Msg::Branched(result) => {
                self.status = Some(match result {
                    Ok(branch) => (
                        Tone::Success,
                        format!("{} · /resume {}", copy::BRANCH_CREATED, branch.id),
                    ),
                    Err(error) => (Tone::Error, error.message),
                });
                Vec::new()
            }
            Msg::Loaded(result) => match result {
                Ok(detail) => {
                    let id = detail.conversation.id;
                    self.goal = detail
                        .conversation
                        .goal
                        .as_ref()
                        .map(|goal| GoalState::of(goal, self.frame))
                        .filter(GoalState::shown);
                    self.goal_plan = detail
                        .conversation
                        .goal
                        .as_ref()
                        .map(|g| g.plan.clone())
                        .unwrap_or_default();
                    self.goal_stop_armed = false;
                    let compacted = if std::mem::take(&mut self.compacted_notice) {
                        detail.compactions.last().cloned()
                    } else {
                        None
                    };
                    self.transcript = Transcript::from_messages(
                        &detail
                            .messages
                            .into_iter()
                            .filter(|message| !message.partial)
                            .collect::<Vec<_>>(),
                        &detail.compactions,
                    );
                    self.conversation = Some(detail.conversation);
                    if let Some(saved) = self.saved_model() {
                        self.model = Some(saved);
                    }
                    self.scroll = 0;
                    self.overlay = None;
                    self.status = Some(match compacted {
                        Some(compaction) => (
                            Tone::Success,
                            format!(
                                "{}: {} · {} → {}",
                                copy::COMPACT_DONE,
                                crate::format::messages(compaction.messages),
                                crate::format::tokens(compaction.tokens_before),
                                crate::format::tokens(compaction.tokens_after),
                            ),
                        ),
                        None => (Tone::Success, copy::RESUMED.to_owned()),
                    });
                    self.processes.clear();
                    self.clear_queue();
                    let mut requests = vec![
                        Request::Attach(id),
                        Request::Processes(id),
                        Request::QueueList(id),
                    ];
                    if std::mem::take(&mut self.bind_resumed_folder) || self.grant.is_some() {
                        requests.push(Request::Bind {
                            id,
                            grant: self.grant,
                        });
                    }
                    requests
                }
                Err(error) => {
                    if std::mem::take(&mut self.picked_load) {
                        self.status = Some((Tone::Error, error.message));
                    } else if self.overlay.is_none() {
                        self.quit(Some(&error.message.clone()));
                    } else {
                        self.panel_failed(&error);
                    }
                    Vec::new()
                }
            },
            Msg::Attached(result) => {
                let woken = self.awaiting && self.run.is_none();
                let held = if woken {
                    self.awaiting = false;
                    std::mem::take(&mut self.held)
                } else {
                    Vec::new()
                };
                match result {
                    Ok(Some(live)) if live.compacting => {
                        self.transcript.live = None;
                        self.compacting = true;
                        self.started = self.frame;
                        self.run = Some(live.run);
                    }
                    Ok(Some(live)) => {
                        let stream = live.run.stream_id;
                        let seen = live.seq;
                        self.adopt_live(live);
                        return held
                            .into_iter()
                            .filter(|event| {
                                event.stream_id == stream
                                    && seen.is_none_or(|seen| event.seq > seen)
                            })
                            .flat_map(|event| self.event(event))
                            .collect();
                    }
                    Ok(None) => {
                        if woken {
                            self.transcript.live = None;
                        }
                    }
                    Err(error) => {
                        if woken {
                            self.transcript.live = None;
                        }
                        self.fail(&error);
                    }
                }
                Vec::new()
            }
            Msg::Created(result) => match result {
                Ok(conversation) => {
                    let id = conversation.id;
                    self.conversation = Some(conversation);
                    self.processes.clear();
                    vec![Request::Bind {
                        id,
                        grant: self.grant,
                    }]
                }
                Err(error) => self.abandon(&error),
            },
            Msg::Bound(result) => match result {
                Ok(BindFolderResultDto::Bound { conversation }) => {
                    let id = conversation.id;
                    self.conversation = Some(*conversation);
                    self.grant = None;
                    let command = self.pending_command.take();
                    self.pending
                        .take()
                        .map(|text| self.send(id, text, command))
                        .into_iter()
                        .collect()
                }
                Ok(BindFolderResultDto::NeedsGrant { .. }) => {
                    self.pending = None;
                    self.quit(Some(copy::ACCESS_DENIED));
                    Vec::new()
                }
                Err(error) => self.abandon(&error),
            },
            Msg::Queue(result) => match result {
                Ok(queue) => self.set_queue(queue),
                Err(error) => {
                    self.status = Some((Tone::Error, error.message));
                    Vec::new()
                }
            },
            Msg::GoalStopped(result) => {
                match result {
                    Ok(conversation) => {
                        self.goal = conversation
                            .goal
                            .as_ref()
                            .map(|goal| GoalState::of(goal, self.frame));
                        self.conversation = Some(conversation);
                        self.transcript.notice(Tone::Info, copy::GOAL_STOPPED);
                    }
                    Err(error) => self.fail(&error),
                }
                Vec::new()
            }
            Msg::AttachmentsSent {
                result,
                text,
                attachments,
            } => {
                if result.is_err() {
                    self.input.end();
                    self.input.insert(&text);
                    for attachment in attachments {
                        self.input.attach(attachment, self.input.cursor());
                    }
                }
                self.apply(Msg::Sent(result))
            }
            Msg::Sent(result) => {
                self.awaiting = false;
                match result {
                    Ok(handle) => {
                        let stream = handle.stream_id;
                        self.run = Some(handle);
                        let held = std::mem::take(&mut self.held);
                        held.into_iter()
                            .filter(|event| event.stream_id == stream)
                            .flat_map(|event| self.event(event))
                            .collect()
                    }
                    Err(error) => {
                        self.transcript.live = None;
                        self.held.clear();
                        if self
                            .goal
                            .is_some_and(|goal| goal.active() && goal.usage.rounds == 0)
                        {
                            self.goal = None;
                            self.goal_plan.clear();
                            self.outgoing_attachments.clear();
                        }
                        self.fail(&error);
                        Vec::new()
                    }
                }
            }
            Msg::Event(event) => {
                if self.recap_event(&event) {
                    return Vec::new();
                }
                if let Some(requests) = self.process_event(&event) {
                    return requests;
                }
                if let Some(requests) = self.wake_event(&event) {
                    return requests;
                }
                if let Some(requests) = self.queue_event(&event) {
                    return requests;
                }
                if self.awaiting && self.run.is_none() {
                    self.held.push(*event);
                    return Vec::new();
                }
                self.event(*event)
            }
            Msg::Answered(result) => {
                if let Err(error) = result {
                    self.fail(&error);
                }
                Vec::new()
            }
            Msg::RuleAdded(result) => {
                match result {
                    Ok(_) => self.transcript.notice(Tone::Success, copy::RULE_ADDED),
                    Err(error) => self.fail(&error),
                }
                Vec::new()
            }
        }
    }

    pub fn running_processes(&self) -> usize {
        self.processes
            .iter()
            .filter(|shell| shell.status.running())
            .count()
    }

    fn conversation_id(&self) -> Option<ConversationId> {
        self.conversation
            .as_ref()
            .map(|conversation| conversation.id)
    }

    fn clear_queue(&mut self) {
        self.queue.clear();
        self.queue_urgent = false;
        self.queue_selected = None;
        if let Some((_, saved)) = self.queue_editing.take() {
            self.input = saved;
        }
    }

    pub fn set_queue(&mut self, queue: ChatQueueDto) -> Vec<Request> {
        if self.conversation_id() != Some(queue.conversation_id) {
            return Vec::new();
        }
        let before = std::mem::replace(&mut self.queue, queue.messages);
        self.queue_urgent = queue.urgent && !self.queue.is_empty();
        self.queue_selected = match self.queue_selected {
            _ if self.queue.is_empty() => None,
            Some(index) => Some(index.min(self.queue.len() - 1)),
            None => None,
        };
        if let Some((editing, saved)) = self.queue_editing.clone()
            && !self.queue.iter().any(|message| message.id == editing)
        {
            self.queue_editing = None;
            self.input = saved;
        }
        if before.is_empty() || !self.queue.is_empty() || self.busy() {
            return Vec::new();
        }
        for message in &before {
            self.transcript.push_user(&message.text);
        }
        self.transcript.start();
        self.started = self.frame;
        self.scroll = 0;
        self.awaiting = true;
        vec![Request::Attach(queue.conversation_id)]
    }

    fn queue_event(&mut self, event: &HostEvent) -> Option<Vec<Request>> {
        let HostEventDraft::Step { step } = &event.body else {
            return None;
        };
        if step.get("domain").and_then(|domain| domain.as_str()) != Some(QUEUE_STEP_DOMAIN) {
            return None;
        }
        let Ok(parsed) =
            serde_json::from_value::<ChatQueueStepDto>(serde_json::Value::Object(step.clone()))
        else {
            return Some(Vec::new());
        };
        Some(self.set_queue(parsed.queue))
    }

    fn move_queue(&mut self, delta: isize) {
        if self.queue.is_empty() {
            self.status = Some((Tone::Info, copy::QUEUE_EMPTY.to_owned()));
            return;
        }
        let last = self.queue.len() - 1;
        self.queue_selected = Some(match self.queue_selected {
            None if delta < 0 => last,
            None => 0,
            Some(index) => index.saturating_add_signed(delta).min(last),
        });
    }

    fn selected_queued(&self) -> Option<&ChatQueuedMessageDto> {
        self.queue_selected.and_then(|index| self.queue.get(index))
    }

    fn edit_queued(&mut self) {
        let Some(message) = self.selected_queued().cloned() else {
            self.status = Some((Tone::Info, copy::QUEUE_EMPTY.to_owned()));
            return;
        };
        let saved = match self.queue_editing.take() {
            Some((_, saved)) => saved,
            None => self.input.clone(),
        };
        self.input.set(&message.text);
        self.queue_editing = Some((message.id, saved));
        self.palette.reset();
        self.status = Some((Tone::Info, copy::QUEUE_EDITING.to_owned()));
    }

    fn remove_queued(&mut self) -> Vec<Request> {
        let (Some(id), Some(message)) = (self.conversation_id(), self.selected_queued().cloned())
        else {
            self.status = Some((Tone::Info, copy::QUEUE_EMPTY.to_owned()));
            return Vec::new();
        };
        vec![Request::QueueRemove {
            id,
            message: message.id,
        }]
    }

    fn send_queue(&mut self) -> Vec<Request> {
        match self.conversation_id() {
            Some(id) if !self.queue.is_empty() => vec![Request::QueueSend(id)],
            _ => {
                self.status = Some((Tone::Info, copy::QUEUE_EMPTY.to_owned()));
                Vec::new()
            }
        }
    }

    fn wake_event(&mut self, event: &HostEvent) -> Option<Vec<Request>> {
        let HostEventDraft::Step { step } = &event.body else {
            return None;
        };
        if step.get("domain").and_then(|domain| domain.as_str()) != Some(WAKE_STEP_DOMAIN) {
            return None;
        }
        let Ok(wake) =
            serde_json::from_value::<ChatWakeStepDto>(serde_json::Value::Object(step.clone()))
        else {
            return Some(Vec::new());
        };
        let conversation = self
            .conversation
            .as_ref()
            .map(|conversation| conversation.id);
        if conversation != Some(wake.message.conversation_id) || self.busy() {
            return Some(Vec::new());
        }
        if let Some(result) = &wake.message.event {
            self.transcript
                .notice(Tone::Info, copy::process_event(result));
        }
        self.transcript.start();
        self.started = self.frame;
        self.awaiting = true;
        Some(vec![Request::Attach(wake.message.conversation_id)])
    }

    fn process_event(&mut self, event: &HostEvent) -> Option<Vec<Request>> {
        let HostEventDraft::Step { step } = &event.body else {
            return None;
        };
        if step.get("domain").and_then(|domain| domain.as_str()) != Some(SHELL_STEP_DOMAIN) {
            return None;
        }
        let Ok(status) = serde_json::from_value::<BackgroundShellStatusDto>(
            serde_json::Value::Object(step.clone()),
        ) else {
            return Some(Vec::new());
        };
        let Some(conversation) = self
            .conversation
            .as_ref()
            .map(|conversation| conversation.id)
        else {
            return Some(Vec::new());
        };
        if status.owner_id != conversation.to_string() {
            return Some(Vec::new());
        }
        let Some(known) = self
            .processes
            .iter_mut()
            .find(|shell| shell.id == status.id)
        else {
            return Some(vec![Request::Processes(conversation)]);
        };
        known.status = status.status;
        known.exit_code = status.exit_code;
        if !status.status.running() {
            known.ended_at = known.ended_at.or(Some(event.ts));
        }
        let shell = known.clone();
        self.replace_process(shell);
        Some(Vec::new())
    }

    fn adopt_processes(
        &mut self,
        owner: ConversationId,
        result: Result<Vec<BackgroundShellDto>, AppError>,
    ) {
        if self
            .conversation
            .as_ref()
            .map(|conversation| conversation.id)
            != Some(owner)
        {
            return;
        }
        match result {
            Ok(list) => {
                self.processes.clone_from(&list);
                if let Some(overlay) = self.overlay_for(Panel::Processes) {
                    overlay.processes = list;
                    overlay.loading = false;
                }
            }
            Err(error) => {
                if self.overlay_for(Panel::Processes).is_some() {
                    self.panel_failed(&error);
                }
            }
        }
    }

    fn replace_process(&mut self, shell: BackgroundShellDto) {
        if let Some(known) = self.processes.iter_mut().find(|known| known.id == shell.id) {
            known.clone_from(&shell);
        }
        if let Some(overlay) = self.overlay.as_mut() {
            if let Some(known) = overlay
                .processes
                .iter_mut()
                .find(|known| known.id == shell.id)
            {
                known.clone_from(&shell);
            }
            if let Some(output) = overlay
                .output
                .as_mut()
                .filter(|output| output.id == shell.id)
            {
                output.running = shell.status.running();
            }
        }
    }

    fn adopt_output(&mut self, result: Result<ShellOutputDto, AppError>) {
        let output = match result {
            Ok(output) => output,
            Err(error) => {
                if self.overlay_for(Panel::ProcessOutput).is_some() {
                    self.panel_failed(&error);
                }
                return;
            }
        };
        let shell = output.shell.clone();
        if let Some(overlay) = self.overlay_for(Panel::ProcessOutput)
            && let Some(view) = overlay.output.as_mut().filter(|view| view.id == shell.id)
        {
            view.absorb(&output.text, output.next_seq, output.truncated);
            view.running = shell.status.running();
            let follow = view.follow;
            let count = view.shown().len() + usize::from(view.truncated);
            overlay.loading = false;
            if follow {
                overlay.selected = count.saturating_sub(1);
            }
        }
        self.replace_process(shell);
    }

    fn poll_output(&self) -> Vec<Request> {
        if !self.frame.is_multiple_of(OUTPUT_POLL_TICKS) {
            return Vec::new();
        }
        self.overlay
            .as_ref()
            .filter(|overlay| overlay.panel == Panel::ProcessOutput && !overlay.loading)
            .and_then(|overlay| overlay.output.as_ref())
            .filter(|output| output.running)
            .map(|output| {
                vec![Request::ProcessOutput {
                    id: output.id,
                    since: output.next_seq,
                }]
            })
            .unwrap_or_default()
    }

    fn saved_model(&self) -> Option<ModelChoice> {
        let dialog = self.conversation.as_ref()?;
        let provider = self
            .providers
            .iter()
            .find(|provider| provider.summary.id == dialog.provider_id)?;
        let saved_id = zvs_contract::ModelId::parse(&dialog.model_id);
        let model = provider
            .models
            .iter()
            .find(|model| model.external_id == dialog.model_id || Some(model.id) == saved_id)?;
        Some(ModelChoice {
            provider: provider.summary.id,
            provider_name: provider.summary.name.clone(),
            model: model.external_id.clone(),
            model_name: model.display_name.clone(),
            context_window: model.context_window,
        })
    }

    fn pending_resume(&mut self) -> Vec<Request> {
        self.resume
            .take()
            .map(|id| vec![Request::Load(id)])
            .unwrap_or_default()
    }

    fn abandon(&mut self, error: &AppError) -> Vec<Request> {
        self.awaiting = false;
        if let Some(text) = self.pending.take() {
            self.input.insert(&text);
            for attachment in std::mem::take(&mut self.outgoing_attachments) {
                self.input.attach(attachment, self.input.cursor());
            }
        }
        self.transcript.live = None;
        self.fail(error);
        Vec::new()
    }

    fn event(&mut self, event: HostEvent) -> Vec<Request> {
        let Some(run) = self.run.as_ref() else {
            return Vec::new();
        };
        if event.stream_id != run.stream_id {
            return Vec::new();
        }
        let run_id = run.id;
        match &event.body {
            HostEventDraft::Approval { request } => {
                if let Some(prompt) = prompt::from_request(request, self.mode) {
                    self.prompts.push_back(prompt);
                }
            }
            HostEventDraft::Question { request } if request.run_id == run_id => {
                self.prompts.push_back(prompt::question(request.clone()));
            }
            HostEventDraft::Step { step }
                if step.get("domain").and_then(serde_json::Value::as_str)
                    == Some(GOAL_STEP_DOMAIN) =>
            {
                self.goal_step(step);
            }
            HostEventDraft::Step { step }
                if step.get("domain").and_then(serde_json::Value::as_str)
                    == Some(COMPACTION_STEP_DOMAIN) =>
            {
                self.compaction_step(step);
            }
            HostEventDraft::End { outcome } if self.compacting => {
                self.compacting = false;
                self.run = None;
                self.cancelling = false;
                match outcome.status {
                    RunOutcomeStatus::Ok => {
                        if let Some(id) = self.conversation_id() {
                            self.compacted_notice = true;
                            return vec![Request::Load(id)];
                        }
                    }
                    RunOutcomeStatus::Cancelled => {
                        self.transcript.notice(Tone::Info, copy::CANCELLED);
                    }
                    RunOutcomeStatus::Failed => self.transcript.notice(
                        Tone::Error,
                        outcome
                            .message
                            .clone()
                            .unwrap_or_else(|| copy::FAILED.to_owned()),
                    ),
                }
            }
            HostEventDraft::End { outcome } => {
                self.auto_compacting = false;
                self.transcript.finish();
                let yielded = outcome.status == RunOutcomeStatus::Ok
                    && self.queue_urgent
                    && !self.queue.is_empty();
                if let Some(goal) = self.goal.as_mut().filter(|goal| goal.active() && !yielded) {
                    match outcome.status {
                        RunOutcomeStatus::Cancelled => {
                            goal.status = GoalStatus::Stopped;
                            goal.reason = Some(GoalReason::User);
                        }
                        RunOutcomeStatus::Failed | RunOutcomeStatus::Ok => {
                            goal.status = GoalStatus::Failed;
                            goal.reason = Some(GoalReason::Error);
                            self.transcript.notice(Tone::Error, copy::GOAL_FAILED);
                        }
                    }
                    self.goal_stop_armed = false;
                }
                match outcome.status {
                    RunOutcomeStatus::Ok => {}
                    RunOutcomeStatus::Cancelled => {
                        self.transcript.notice(Tone::Info, copy::CANCELLED);
                    }
                    RunOutcomeStatus::Failed => self.transcript.notice(
                        Tone::Error,
                        outcome
                            .message
                            .clone()
                            .unwrap_or_else(|| copy::FAILED.to_owned()),
                    ),
                }
                self.run = None;
                self.cancelling = false;
                self.prompts
                    .retain(|prompt| matches!(prompt.kind, PromptKind::Access { .. }));
            }
            body => self.transcript.absorb(body),
        }
        Vec::new()
    }

    fn compaction_step(&mut self, step: &serde_json::Map<String, serde_json::Value>) {
        let Ok(progress) = serde_json::from_value::<ChatCompactionStepDto>(
            serde_json::Value::Object(step.clone()),
        ) else {
            return;
        };
        if self.conversation_id() != Some(progress.conversation_id)
            || progress.trigger != CompactionTrigger::Auto
        {
            return;
        }
        self.auto_compacting = progress.phase == CompactionPhase::Started;
        if progress.phase == CompactionPhase::Finished {
            self.transcript.notice(Tone::Info, copy::AUTO_COMPACTED);
        }
    }

    fn recap_event(&mut self, event: &HostEvent) -> bool {
        let HostEventDraft::Step { step } = &event.body else {
            return false;
        };
        if step.get("domain").and_then(serde_json::Value::as_str) != Some(RECAP_STEP_DOMAIN) {
            return false;
        }
        if let Ok(recap) =
            serde_json::from_value::<ChatRecapStepDto>(serde_json::Value::Object(step.clone()))
            && self.conversation_id() == Some(recap.conversation_id)
        {
            self.transcript.add_recap(&recap.recap);
        }
        true
    }

    fn compact_command(&mut self, argument: &str) -> Vec<Request> {
        self.palette.reset();
        let Some(id) = self.conversation_id() else {
            self.status = Some((Tone::Info, copy::COMPACT_NO_CONVERSATION.to_owned()));
            return Vec::new();
        };
        if self.busy() {
            self.status = Some((Tone::Info, copy::BUSY.to_owned()));
            return Vec::new();
        }
        let focus = argument.trim();
        self.awaiting = true;
        self.compacting = true;
        self.started = self.frame;
        self.scroll = 0;
        vec![Request::Compact {
            id,
            instructions: (!focus.is_empty()).then(|| focus.to_owned()),
        }]
    }

    fn set_assistant(&mut self, change: impl FnOnce(&mut AssistantPreferencesDto)) -> Vec<Request> {
        let Some(mut preferences) = self.assistant.clone() else {
            return Vec::new();
        };
        change(&mut preferences);
        self.assistant = Some(preferences.clone());
        vec![Request::SetAssistant(preferences)]
    }

    fn goal_step(&mut self, step: &serde_json::Map<String, serde_json::Value>) {
        let Ok(progress) =
            serde_json::from_value::<ChatGoalStepDto>(serde_json::Value::Object(step.clone()))
        else {
            return;
        };
        if self
            .conversation
            .as_ref()
            .map(|conversation| conversation.id)
            != Some(progress.conversation_id)
        {
            return;
        }
        self.goal_plan.clone_from(&progress.plan);
        let before = self.goal.map(|goal| goal.status);
        self.goal = Some(GoalState {
            status: progress.status,
            reason: progress.reason,
            usage: progress.usage,
            budget: progress.budget,
            seen: self.frame,
        });
        if before == Some(progress.status) {
            return;
        }
        match progress.status {
            GoalStatus::Paused => self.transcript.notice(
                Tone::Info,
                crate::format::with_reason(copy::GOAL_PAUSED, progress.reason),
            ),
            GoalStatus::Stopped => self.transcript.notice(
                Tone::Info,
                crate::format::with_reason(copy::GOAL_STOPPED, progress.reason),
            ),
            GoalStatus::Active | GoalStatus::Done | GoalStatus::Failed => {}
        }
        if !progress.status.eq(&GoalStatus::Active) {
            self.goal_stop_armed = false;
        }
    }

    fn goal_command(&mut self, argument: &str) -> Vec<Request> {
        let word = argument.to_lowercase();
        if word == Sub::GoalPlan.name() {
            return self.goal_sub(Sub::GoalPlan);
        }
        if word == Sub::GoalStop.name() {
            return self.goal_sub(Sub::GoalStop);
        }
        if word == Sub::GoalContinue.name() {
            return self.goal_sub(Sub::GoalContinue);
        }
        if argument.is_empty() {
            self.input.set("/goal ");
            self.status = Some((Tone::Info, copy::GOAL_HINT.to_owned()));
            return Vec::new();
        }
        if self.goal.is_some_and(|goal| goal.active()) {
            self.status = Some((Tone::Info, copy::GOAL_RUNNING.to_owned()));
            return Vec::new();
        }
        self.submit_with(argument.to_owned(), Some(ChatCommand::Goal))
    }

    fn goal_sub(&mut self, sub: Sub) -> Vec<Request> {
        self.palette.reset();
        if sub == Sub::GoalPlan {
            self.modal = Some(Modal::new(Content::GoalPlan));
            return Vec::new();
        }
        let id = self
            .conversation
            .as_ref()
            .map(|conversation| conversation.id);
        let status = self.goal.map(|goal| goal.status);
        match (sub, id) {
            (Sub::GoalStop, Some(id)) if sub.offered(status) => {
                self.goal_stop_armed = false;
                self.status = Some((Tone::Info, copy::GOAL_STOPPING.to_owned()));
                vec![Request::StopGoal(id)]
            }
            (Sub::GoalContinue, Some(id)) if sub.offered(status) => {
                if self.busy() {
                    self.status = Some((Tone::Info, copy::BUSY.to_owned()));
                    return Vec::new();
                }
                self.awaiting = true;
                self.transcript.notice(Tone::Info, copy::GOAL_CONTINUED);
                self.transcript.start();
                self.scroll = 0;
                self.started = self.frame;
                if let Some(goal) = self.goal.as_mut() {
                    goal.status = GoalStatus::Active;
                    goal.reason = None;
                    goal.seen = self.frame;
                }
                vec![Request::ContinueGoal(id)]
            }
            (Sub::GoalStop, _) => {
                self.status = Some((Tone::Info, copy::GOAL_NOT_STOPPABLE.to_owned()));
                Vec::new()
            }
            _ => {
                self.status = Some((Tone::Info, copy::GOAL_NOT_PAUSED.to_owned()));
                Vec::new()
            }
        }
    }

    fn send(&mut self, id: ConversationId, text: String, command: Option<ChatCommand>) -> Request {
        self.awaiting = true;
        self.transcript.start();
        if command == Some(ChatCommand::Goal) {
            self.goal_plan.clear();
            self.goal = Some(GoalState::started(self.frame));
            self.goal_stop_armed = false;
        }
        let mut input = ChatSendInput::new(id, text);
        input.commands = command.into_iter().collect();
        input.vendor.effort = Some(self.effort);
        if let Some(model) = &self.model
            && self
                .providers
                .iter()
                .find(|provider| provider.summary.id == model.provider)
                .is_some_and(|provider| {
                    provider.summary.adapter == zvs_contract::AdapterFamily::Copilot
                        && !provider.models.iter().any(|known| {
                            known.external_id == model.model
                                && known
                                    .capabilities
                                    .contains(&zvs_contract::ModelCapability::Reasoning)
                        })
                })
        {
            input.vendor.effort = Some(ThinkingEffort::Auto);
        }
        if let Some(model) = &self.model {
            input.provider_id = Some(model.provider);
            input.model_id = Some(model.model.clone());
        }
        if self.outgoing_attachments.is_empty() {
            Request::Send(Box::new(input))
        } else {
            Request::SendAttachments {
                input: Box::new(input),
                attachments: std::mem::take(&mut self.outgoing_attachments),
            }
        }
    }

    fn submit_message(&mut self, text: String) -> Vec<Request> {
        if let Some((message, saved)) = self.queue_editing.take() {
            self.input = saved;
            let Some(id) = self.conversation_id() else {
                return Vec::new();
            };
            self.status = Some((Tone::Success, copy::QUEUE_SAVED.to_owned()));
            return vec![Request::QueueEdit { id, message, text }];
        }
        let goal_running = self.goal.is_some_and(|goal| goal.active());
        if let Some(id) = self.conversation_id()
            && (self.busy() || goal_running)
        {
            if self.queue.len() >= CHAT_QUEUE_MAX {
                self.input.set(&text);
                self.status = Some((Tone::Info, copy::QUEUE_FULL.to_owned()));
                return Vec::new();
            }
            self.status = Some((Tone::Info, copy::QUEUE_ADDED.to_owned()));
            return vec![Request::QueueAdd { id, text }];
        }
        if goal_running {
            self.input.set(&text);
            self.status = Some((Tone::Info, copy::GOAL_RUNNING.to_owned()));
            return Vec::new();
        }
        self.submit_with(text, None)
    }

    fn submit_with(&mut self, text: String, command: Option<ChatCommand>) -> Vec<Request> {
        if self.busy() {
            self.input.set(&text);
            self.status = Some((Tone::Info, copy::BUSY.to_owned()));
            return Vec::new();
        }
        let Some(model) = self.model.clone() else {
            self.input.set(&text);
            self.transcript.notice(Tone::Error, copy::NO_PROVIDER);
            return Vec::new();
        };
        self.transcript.push_user(&match command {
            Some(command) => format!("/{} {text}", command.as_str()),
            None => text.clone(),
        });
        self.transcript.push_attachments(&self.outgoing_attachments);
        self.scroll = 0;
        self.started = self.frame;
        if let Some(id) = self
            .conversation
            .as_ref()
            .map(|conversation| conversation.id)
        {
            return vec![self.send(id, text, command), Request::Policy];
        }
        self.awaiting = true;
        self.pending = Some(text);
        self.pending_command = command;
        if command == Some(ChatCommand::Goal) {
            self.goal = Some(GoalState::started(self.frame));
        }
        vec![
            Request::Create {
                provider: model.provider,
                model: model.model,
            },
            Request::Policy,
        ]
    }

    fn conversation_command(&mut self, command: Command, argument: &str) -> Vec<Request> {
        if self.busy() {
            self.status = Some((Tone::Info, copy::BUSY.to_owned()));
            return Vec::new();
        }
        let Some(conversation) = &self.conversation else {
            self.status = Some((Tone::Info, copy::DESKTOP_NO_CONVERSATION.to_owned()));
            return Vec::new();
        };
        let id = conversation.id;
        let request = match command {
            Command::Rename if !argument.is_empty() => Request::Rename(RenameConversationInput {
                id,
                title: argument.to_owned(),
            }),
            Command::Rename => {
                self.status = Some((Tone::Info, copy::RENAME_USAGE.to_owned()));
                return Vec::new();
            }
            Command::Pin => Request::Pin(PinConversationInput {
                id,
                pinned: !conversation.pinned,
            }),
            Command::Branch => {
                let message = MessageId::parse(argument);
                if message.is_none() && !argument.is_empty() {
                    self.status = Some((Tone::Error, copy::BRANCH_USAGE.to_owned()));
                    return Vec::new();
                }
                Request::Branch { id, message }
            }
            Command::Desktop => Request::OpenDesktop(id),
            _ => unreachable!("conversation command"),
        };
        vec![request]
    }

    fn open_skill(&mut self, id: SkillId, detail: Option<zvs_contract::SkillDetailDto>) {
        let mut overlay = Overlay::new(Panel::SkillDetail);
        overlay.detail = Some(Detail::Skill(id, detail.map(|detail| Ok(Box::new(detail)))));
        self.overlay = Some(overlay);
    }

    fn command(&mut self, command: Command) -> Vec<Request> {
        self.palette.reset();
        match command {
            Command::Help => return self.open_panel(Panel::Shortcuts),
            Command::Exit => self.quit(None),
            Command::Clear => {
                self.transcript.clear();
                self.scroll = 0;
                self.status = Some((Tone::Info, copy::CHAT_CLEARED.to_owned()));
            }
            Command::New => {
                if self.busy() {
                    self.status = Some((Tone::Info, copy::BUSY.to_owned()));
                } else {
                    self.conversation = None;
                    self.goal = None;
                    self.goal_plan.clear();
                    self.outgoing_attachments.clear();
                    self.goal_stop_armed = false;
                    self.clear_queue();
                    self.transcript = Transcript::default();
                    self.scroll = 0;
                    self.status = Some((Tone::Success, copy::NEW_CHAT.to_owned()));
                }
            }
            Command::Resume => return self.open_panel(Panel::Resume),
            Command::Models => return self.open_panel(Panel::Models),
            Command::Effort => return self.open_panel(Panel::Effort),
            Command::Connect => {
                if self.busy() || self.linking.is_some() || self.signing.is_some() {
                    self.status = Some((Tone::Info, copy::BUSY.to_owned()));
                } else {
                    return self.open_panel(Panel::Connect);
                }
            }
            Command::Rename | Command::Pin | Command::Branch | Command::Desktop => {
                return self.conversation_command(command, "");
            }
            Command::Status => return self.open_panel(Panel::Activity),
            Command::Context => return self.open_panel(Panel::Context),
            Command::Goal => return self.goal_command(""),
            Command::Skills => return self.open_panel(Panel::Skills),
            Command::Mcp => return self.open_panel(Panel::Mcp),
            Command::Processes => return self.open_panel(Panel::Processes),
            Command::Notes => return self.open_panel(Panel::Notes),
            Command::Permissions => return self.open_panel(Panel::Permissions),
            Command::Shortcuts => return self.open_reference_keys(false),
            Command::Theme => return self.open_panel(Panel::Theme),
            Command::Config => return self.open_panel(Panel::Config),
            Command::Compact => return self.compact_command(""),
            Command::Subagents => return self.subagents_command(""),
        }
        Vec::new()
    }

    pub fn view(&self) -> View<'_> {
        View {
            providers: &self.providers,
            model: self.model.as_ref(),
            folder: &self.folder,
            policy: self.policy.as_ref(),
            mode: self.mode,
            effort: self.effort,
            keymap: &self.keymap,
            theme: self.theme,
            assistant: self.assistant.as_ref(),
            auto_copy: self.auto_copy,
        }
    }

    fn open_link(&mut self, link: String) -> Vec<Request> {
        let Some(id) = link.strip_prefix(crate::ui::transcript::NOTE_LINK) else {
            return vec![Request::OpenUrl(link)];
        };
        match (&self.conversation, NoteId::parse(id)) {
            (Some(conversation), Some(id)) => vec![Request::ReadNote {
                conversation: conversation.id,
                name: None,
                id: Some(id),
            }],
            _ => Vec::new(),
        }
    }

    fn adopt_note(&mut self, result: Result<NoteDto, AppError>) {
        match result {
            Ok(note) => {
                let notes = self
                    .overlay
                    .as_ref()
                    .filter(|overlay| overlay.panel == Panel::Notes)
                    .map(|overlay| overlay.notes.clone())
                    .unwrap_or_default();
                let mut overlay = Overlay::new(Panel::Note);
                overlay.notes = notes;
                overlay.note = Some(note);
                self.overlay = Some(overlay);
            }
            Err(error) if error.code == zvs_contract::AppErrorCode::NotFound => {
                self.status = Some((Tone::Info, copy::NOTE_REMOVED.to_owned()));
            }
            Err(error) => self.status = Some((Tone::Error, error.message)),
        }
    }

    fn note_removed(&mut self, name: &str, result: Result<(), AppError>) -> Vec<Request> {
        match result {
            Ok(()) => {
                self.status = Some((Tone::Success, copy::NOTE_REMOVED.to_owned()));
                let reopen = self
                    .overlay
                    .as_ref()
                    .is_some_and(|overlay| matches!(overlay.panel, Panel::Notes | Panel::Note));
                if !reopen {
                    return Vec::new();
                }
                let mut overlay = Overlay::new(Panel::Notes);
                if let Some(current) = &self.overlay {
                    overlay.notes = current
                        .notes
                        .iter()
                        .filter(|note| note.name != name)
                        .cloned()
                        .collect();
                }
                self.overlay = Some(overlay);
                self.conversation
                    .as_ref()
                    .map(|conversation| vec![Request::Notes(conversation.id)])
                    .unwrap_or_default()
            }
            Err(error) => {
                self.status = Some((Tone::Error, error.message));
                Vec::new()
            }
        }
    }

    fn note_key(&mut self, key: Key, rows: &[overlay::Row]) -> Option<Vec<Request>> {
        let conversation = self
            .conversation
            .as_ref()
            .map(|conversation| conversation.id);
        let overlay = self.overlay.as_mut()?;
        match (overlay.panel, key) {
            (Panel::Note, Key::Left) => {
                let mut back = Overlay::new(Panel::Notes);
                back.notes = std::mem::take(&mut overlay.notes);
                back.loading = false;
                let name = overlay.note.as_ref().map(|note| note.name.clone());
                if let Some(index) = back
                    .notes
                    .iter()
                    .position(|note| Some(&note.name) == name.as_ref())
                {
                    back.selected = index;
                }
                self.overlay = Some(back);
                Some(Vec::new())
            }
            (Panel::Note, Key::Enter) => {
                self.overlay = None;
                Some(Vec::new())
            }
            (_, Key::Delete) => {
                let name = if overlay.panel == Panel::Note {
                    overlay.note.as_ref().map(|note| note.name.clone())
                } else {
                    rows.get(overlay.selected).map(|row| row.key.clone())
                };
                let (Some(name), Some(conversation)) = (name, conversation) else {
                    return Some(Vec::new());
                };
                if !overlay.armed {
                    overlay.armed = true;
                    self.status = Some((Tone::Error, copy::NOTE_DELETE_CONFIRM.to_owned()));
                    return Some(Vec::new());
                }
                overlay.armed = false;
                Some(vec![Request::RemoveNote { conversation, name }])
            }
            _ => None,
        }
    }

    fn overlay_for(&mut self, panel: Panel) -> Option<&mut Overlay> {
        self.overlay
            .as_mut()
            .filter(|overlay| overlay.panel == panel)
    }

    fn panel_failed(&mut self, error: &AppError) {
        if let Some(overlay) = self.overlay.as_mut() {
            overlay.loading = false;
        }
        self.status = Some((Tone::Error, error.message.clone()));
    }

    fn adopt_policy(&mut self, policy: ExecPolicyDto) {
        self.mode = policy.mode;
        self.policy = Some(policy);
        if let Some(mut overlay) = self.overlay.take() {
            if overlay.panel == Panel::Permissions && overlay.loading {
                overlay.loading = false;
                overlay.select_current(&self.view());
            }
            self.overlay = Some(overlay);
        }
    }

    fn adopt_live(&mut self, live: ChatAttachDto) {
        let run = live.run.id;
        self.transcript.live = Some(transcript::Live::attached(
            live.content,
            live.reasoning,
            live.tool_calls,
        ));
        for request in &live.approvals {
            if let Some(prompt) = prompt::from_request(request, self.mode) {
                self.prompts.push_back(prompt);
            }
        }
        for request in live
            .questions
            .into_iter()
            .filter(|request| request.run_id == run)
        {
            self.prompts.push_back(prompt::question(request));
        }
        self.started = self.frame;
        self.run = Some(live.run);
    }

    fn open_reference_keys(&mut self, floating: bool) -> Vec<Request> {
        let requests = self.open_panel(Panel::Shortcuts);
        if let Some(overlay) = self.overlay.as_mut() {
            overlay.tab = 1;
            overlay.floating_reference = floating;
        }
        requests
    }

    fn open_panel(&mut self, panel: Panel) -> Vec<Request> {
        if panel == Panel::Resume && self.busy() {
            self.status = Some((Tone::Info, copy::BUSY.to_owned()));
            return Vec::new();
        }
        let requests = match panel {
            Panel::Connect
            | Panel::Models
            | Panel::Effort
            | Panel::Shortcuts
            | Panel::Theme
            | Panel::ProcessOutput
            | Panel::McpDetail
            | Panel::SkillDetail
            | Panel::Note
            | Panel::Subagents
            | Panel::StopSubagents => Vec::new(),
            Panel::Notes => match &self.conversation {
                Some(conversation) => vec![Request::Notes(conversation.id)],
                None => {
                    self.status = Some((Tone::Info, copy::PROCESSES_NO_CONVERSATION.to_owned()));
                    return Vec::new();
                }
            },
            Panel::Processes => match &self.conversation {
                Some(conversation) => vec![Request::Processes(conversation.id)],
                None => {
                    self.status = Some((Tone::Info, copy::PROCESSES_NO_CONVERSATION.to_owned()));
                    return Vec::new();
                }
            },
            Panel::Resume => vec![Request::Conversations],
            Panel::Skills => vec![Request::Skills],
            Panel::Mcp => vec![Request::Servers],
            Panel::Permissions => vec![Request::Policy],
            Panel::Config => vec![Request::Assistant, Request::Policy],
            Panel::Activity => vec![Request::Activity],
            Panel::Context => match &self.model {
                Some(model) => vec![
                    Request::Context {
                        conversation: self
                            .conversation
                            .as_ref()
                            .map(|conversation| conversation.id),
                        provider: model.provider,
                        model: model.model.clone(),
                    },
                    Request::Usage(model.provider),
                ],
                None => {
                    self.status = Some((Tone::Info, copy::CONTEXT_NEEDS_MODEL.to_owned()));
                    return Vec::new();
                }
            },
        };
        let mut overlay = Overlay::new(panel);
        if panel == Panel::Config {
            overlay.loading = self.assistant.is_none();
        }
        overlay.select_current(&self.view());
        self.overlay = Some(overlay);
        requests
    }

    fn act(&mut self, action: Action) -> Vec<Request> {
        match action {
            Action::Connect(family) => {
                if self.busy() {
                    self.status = Some((Tone::Info, copy::BUSY.to_owned()));
                    return Vec::new();
                }
                self.overlay = None;
                self.linking = Some(family);
                self.status = Some((
                    Tone::Info,
                    format!(
                        "{} {}… {}",
                        copy::CONNECT_LINKING,
                        overlay::account_label(family),
                        copy::CONNECT_CANCEL_HINT
                    ),
                ));
                vec![Request::LinkAccount(family)]
            }
            Action::SelectModel(choice) => {
                if !self.can_select_model(&choice) {
                    return Vec::new();
                }
                self.status = Some((
                    Tone::Success,
                    format!(
                        "{}: {} · {}",
                        copy::MODEL_SELECTED,
                        choice.provider_name,
                        choice.model_name
                    ),
                ));
                self.model = Some(choice);
                self.overlay = None;
                Vec::new()
            }
            Action::SetEffort(effort) => {
                self.effort = effort;
                self.status = Some((
                    Tone::Success,
                    format!("{}: {}", copy::EFFORT_SET, overlay::effort_label(effort)),
                ));
                self.overlay = None;
                Vec::new()
            }
            Action::ShowSubagent(id) => {
                self.modal = Some(Modal::new(Content::Subagent(id)));
                Vec::new()
            }
            Action::StopSubagent(id) => self.stop_subagent(id),
            Action::Resume(id) => vec![Request::Load(id)],
            Action::ToggleSkill { id, enabled } => vec![Request::SetSkill { id, enabled }],
            Action::ToggleServer { id, start } => vec![if start {
                Request::StartServer(id)
            } else {
                Request::StopServer(id)
            }],
            Action::SignIn(id) => {
                let server = self
                    .overlay
                    .as_ref()
                    .and_then(|overlay| overlay.servers.iter().find(|known| known.id == id))
                    .cloned();
                server.map_or_else(Vec::new, |server| self.sign_in(&server))
            }
            Action::SetMode(mode) => {
                if mode == ExecMode::NoRestrictions
                    && self.mode != mode
                    && let Some(overlay) = self.overlay.as_mut()
                    && !overlay.armed
                {
                    overlay.armed = true;
                    self.status = Some((Tone::Error, copy::NO_RESTRICTIONS_CONFIRM.to_owned()));
                    return Vec::new();
                }
                vec![Request::SetPolicy(PolicyChange::Mode(mode))]
            }
            Action::SetJudge(judge) => vec![Request::SetPolicy(PolicyChange::Judge(judge))],
            Action::ComposeCommand(command) => {
                self.overlay = None;
                self.input.set(&command);
                self.palette.reset();
                Vec::new()
            }
            Action::Rebind(shortcut) => {
                if let Some(overlay) = self.overlay.as_mut() {
                    overlay.capturing = Some(shortcut);
                }
                Vec::new()
            }
            Action::ResetShortcuts => {
                self.keymap.reset();
                self.status = Some((Tone::Success, copy::SHORTCUTS_RESTORED.to_owned()));
                vec![self.save_shortcuts()]
            }
            Action::SetTheme(theme) => {
                self.theme = theme;
                self.overlay = None;
                self.status = Some((
                    Tone::Success,
                    format!("{}: {}", copy::THEME_SET, overlay::theme_label(theme)),
                ));
                vec![Request::SaveTheme(theme)]
            }
            Action::SetAutoCompact(on) => self.set_assistant(|preferences| {
                preferences.auto_compact = on;
            }),
            Action::SetRecaps(on) => self.set_assistant(|preferences| preferences.recaps = on),
            Action::ToggleSummarizer(candidate) => {
                let Some(preferences) = self.assistant.as_ref() else {
                    return Vec::new();
                };
                let position = preferences
                    .summarizer_models
                    .iter()
                    .position(|model| *model == candidate);
                if position.is_none()
                    && preferences.summarizer_models.len()
                        >= zvs_contract::assistant::SUMMARIZER_MODELS_MAX
                {
                    self.status = Some((Tone::Info, copy::SUMMARIZER_LIMIT.to_owned()));
                    return Vec::new();
                }
                self.set_assistant(|preferences| {
                    if let Some(index) = position {
                        preferences.summarizer_models.remove(index);
                    } else {
                        preferences.summarizer_models.push(candidate);
                    }
                })
            }
            Action::SetAutoCopy(on) => {
                self.auto_copy = on;
                vec![Request::SavePreferences(CliPreferencesDto {
                    auto_copy: on,
                })]
            }
            Action::OpenNote(name) => self
                .conversation
                .as_ref()
                .map(|conversation| {
                    vec![Request::ReadNote {
                        conversation: conversation.id,
                        name: Some(name),
                        id: None,
                    }]
                })
                .unwrap_or_default(),
            Action::ShowOutput(id) => {
                let Some(shell) = self.processes.iter().find(|shell| shell.id == id).cloned()
                else {
                    return Vec::new();
                };
                let mut overlay = Overlay::new(Panel::ProcessOutput);
                overlay.output = Some(ProcessOutput::new(&shell));
                self.overlay = Some(overlay);
                vec![Request::ProcessOutput { id, since: None }]
            }
        }
    }

    fn mcp(&mut self, arguments: &str) -> Vec<Request> {
        let words = match crate::mcp_add::split(arguments) {
            Ok(words) => words,
            Err(message) => {
                self.status = Some((Tone::Error, message.to_owned()));
                return Vec::new();
            }
        };
        let mut words = words.into_iter();
        match words.next().as_deref() {
            Some("add") => {}
            Some("auth") => {
                let name = words.collect::<Vec<_>>().join(" ");
                if name.is_empty() {
                    self.status = Some((Tone::Info, copy::MCP_AUTH_USAGE.to_owned()));
                    return Vec::new();
                }
                return vec![Request::FindAuthServer(name)];
            }
            Some("inspect") => {
                let name = words.collect::<Vec<_>>().join(" ");
                if name.is_empty() {
                    self.status = Some((Tone::Error, copy::MCP_INSPECT_USAGE.to_owned()));
                    return Vec::new();
                }
                return vec![Request::InspectServer(name)];
            }
            _ => {
                self.status = Some((Tone::Error, copy::MCP_ADD_UNKNOWN.to_owned()));
                return Vec::new();
            }
        }
        if self.linking.is_some() || self.signing.is_some() || self.joining.is_some() {
            self.status = Some((Tone::Info, copy::BUSY.to_owned()));
            return Vec::new();
        }
        match crate::mcp_add::parse(words) {
            Ok(input) => {
                self.status = Some((
                    Tone::Info,
                    format!("{} «{}»…", copy::MCP_ADDING, input.name),
                ));
                vec![Request::AddServer(Box::new(input))]
            }
            Err(message) => {
                self.status = Some((Tone::Error, message.to_owned()));
                Vec::new()
            }
        }
    }

    fn merge_server(&mut self, server: &McpServerDto) {
        if let Some(overlay) = self.overlay_for(Panel::Mcp)
            && let Some(known) = overlay
                .servers
                .iter_mut()
                .find(|known| known.id == server.id)
        {
            *known = server.clone();
        }
    }

    fn joined(&mut self, server: &McpServerDto) -> Vec<Request> {
        if server.oauth == McpOAuthState::Required {
            return self.sign_in(server);
        }
        self.status = Some(server_outcome(server, None));
        Vec::new()
    }

    fn sign_in(&mut self, server: &McpServerDto) -> Vec<Request> {
        if self.busy() || self.linking.is_some() || self.signing.is_some() {
            self.status = Some((Tone::Info, copy::BUSY.to_owned()));
            return Vec::new();
        }
        self.overlay = None;
        self.signing = Some(server.id);
        self.status = Some((
            Tone::Info,
            format!(
                "{} «{}» {}… {}",
                copy::MCP_SIGNING_IN,
                server.name,
                copy::MCP_IN_BROWSER,
                copy::CONNECT_CANCEL_HINT
            ),
        ));
        vec![Request::SignIn(server.id)]
    }

    fn save_shortcuts(&self) -> Request {
        Request::SaveShortcuts(self.keymap.to_json())
    }

    fn stop_capture(&mut self) {
        if let Some(overlay) = self.overlay.as_mut() {
            overlay.capturing = None;
        }
    }

    fn capture(&mut self, target: Shortcut, key: Key) -> Vec<Request> {
        match key {
            Key::Esc => {
                self.stop_capture();
                Vec::new()
            }
            Key::Backspace | Key::Delete => {
                self.keymap.unbind(target);
                self.stop_capture();
                self.status = Some((Tone::Success, copy::SHORTCUT_REMOVED.to_owned()));
                vec![self.save_shortcuts()]
            }
            Key::Chord(chord) if chord.reserved() => {
                self.status = Some((Tone::Error, copy::SHORTCUT_RESERVED.to_owned()));
                Vec::new()
            }
            Key::Chord(chord) => {
                let moved = self.keymap.bind(target, chord);
                self.stop_capture();
                let label = chord.label();
                let mut text =
                    format!("{}: {label} — {}", copy::SHORTCUT_SET, target.description());
                if let Some(other) = moved {
                    text.push_str(&format!(
                        ". {label} {} «{}»",
                        copy::SHORTCUT_MOVED,
                        other.description()
                    ));
                }
                self.status = Some((Tone::Success, text));
                vec![self.save_shortcuts()]
            }
            _ => {
                self.status = Some((Tone::Info, copy::SHORTCUT_INVALID.to_owned()));
                Vec::new()
            }
        }
    }

    fn shortcut(&mut self, chord: Chord) -> Vec<Request> {
        let Some(shortcut) = self.keymap.action(chord) else {
            if chord.key == ChordKey::Enter && self.overlay.is_none() && self.prompts.is_empty() {
                self.input.newline();
            }
            return Vec::new();
        };
        match shortcut {
            Shortcut::StopSubagent => {
                return match self.transcript.newest_subagent() {
                    Some(run) => self.stop_subagent(run),
                    None => {
                        self.status = Some((Tone::Info, copy::SUBAGENT_NONE.to_owned()));
                        Vec::new()
                    }
                };
            }
            Shortcut::QueuePrevious => self.move_queue(-1),
            Shortcut::QueueNext => self.move_queue(1),
            Shortcut::QueueEdit => self.edit_queued(),
            Shortcut::QueueRemove => return self.remove_queued(),
            Shortcut::QueueSend => return self.send_queue(),
            Shortcut::Details => self.expanded = !self.expanded,
            Shortcut::ClearInput => {
                if let Some(overlay) = self.overlay.as_mut() {
                    overlay.filter.clear();
                    overlay.selected = 0;
                } else if let Some(other) = self.question_input() {
                    other.clear();
                } else if self.prompts.is_empty() {
                    self.input.clear();
                    self.palette.reset();
                }
            }
            other => {
                if self.phase != Phase::Chat || !self.prompts.is_empty() {
                    return Vec::new();
                }
                let Some(command) = other.command() else {
                    return Vec::new();
                };
                self.modal = None;
                self.overlay = None;
                return self.command(command);
            }
        }
        Vec::new()
    }

    fn overlay_key(&mut self, key: Key) -> Vec<Request> {
        if let Some(target) = self.overlay.as_ref().and_then(|overlay| overlay.capturing) {
            return self.capture(target, key);
        }
        let Some(overlay) = self.overlay.as_ref() else {
            return Vec::new();
        };
        if matches!(
            overlay.panel,
            Panel::McpDetail | Panel::SkillDetail | Panel::Activity
        ) {
            if overlay.panel == Panel::Activity && matches!(key, Key::Esc | Key::Enter) {
                self.overlay = None;
                return Vec::new();
            }
            let (limit, page) = match key {
                Key::Up | Key::Down | Key::PageUp | Key::PageDown => {
                    crate::ui::detail_scroll_bounds(self, overlay)
                }
                _ => (0, 0),
            };
            if let Some(overlay) = self.overlay.as_mut() {
                let scroll = overlay.detail_scroll.min(limit);
                match key {
                    Key::Esc => {
                        overlay.panel = if overlay.panel == Panel::McpDetail {
                            Panel::Mcp
                        } else {
                            Panel::Skills
                        };
                        overlay.detail = None;
                        overlay.detail_scroll = 0;
                        if overlay.panel == Panel::Skills && overlay.skills.is_empty() {
                            overlay.loading = true;
                            return vec![Request::Skills];
                        }
                    }
                    Key::Up => overlay.detail_scroll = scroll.saturating_sub(1),
                    Key::Down => overlay.detail_scroll = (scroll + 1).min(limit),
                    Key::PageUp => overlay.detail_scroll = scroll.saturating_sub(page),
                    Key::PageDown => overlay.detail_scroll = (scroll + page).min(limit),
                    _ => {}
                }
            }
            return Vec::new();
        }
        let view = self.view();
        let rows = overlay.rows(&view);
        let tabs = overlay.tabs(&view).len();
        let Some(overlay) = self.overlay.as_mut() else {
            return Vec::new();
        };
        overlay.clamp(rows.len());
        if overlay.panel == Panel::ProcessOutput {
            match key {
                Key::Esc | Key::Enter | Key::Char(' ') => {
                    self.overlay = None;
                    return Vec::new();
                }
                Key::Left => {
                    let id = overlay.output.as_ref().map(|output| output.id);
                    let mut back = Overlay::new(Panel::Processes);
                    back.processes.clone_from(&self.processes);
                    back.loading = false;
                    let shown = self.processes.iter().find(|shell| Some(shell.id) == id);
                    if shown.is_some_and(|shell| !shell.status.running()) {
                        back.tab = 1;
                    }
                    let view = self.view();
                    if let Some(index) = back
                        .rows(&view)
                        .iter()
                        .position(|row| id.is_some_and(|id| row.key == id.to_string()))
                    {
                        back.selected = index;
                    }
                    self.overlay = Some(back);
                    return Vec::new();
                }
                Key::Char('x') => {
                    let Some(id) = overlay
                        .output
                        .as_ref()
                        .filter(|output| output.running)
                        .map(|output| output.id)
                    else {
                        return Vec::new();
                    };
                    if !overlay.armed {
                        overlay.armed = true;
                        self.status =
                            Some((Tone::Error, copy::PROCESS_STOP_CONFIRM_KEY.to_owned()));
                        return Vec::new();
                    }
                    overlay.armed = false;
                    return vec![Request::KillProcess(id)];
                }
                Key::Up | Key::PageUp => {
                    let step = if key == Key::Up { 1 } else { SCROLL_STEP };
                    overlay.selected = overlay.selected.saturating_sub(step);
                    if let Some(output) = overlay.output.as_mut() {
                        output.follow = false;
                    }
                    return Vec::new();
                }
                Key::Down | Key::PageDown => {
                    let step = if key == Key::Down { 1 } else { SCROLL_STEP };
                    overlay.selected = (overlay.selected + step).min(rows.len().saturating_sub(1));
                    return Vec::new();
                }
                Key::End => {
                    overlay.selected = rows.len().saturating_sub(1);
                    if let Some(output) = overlay.output.as_mut() {
                        output.follow = true;
                    }
                    return Vec::new();
                }
                _ => return Vec::new(),
            }
        }
        if matches!(overlay.panel, Panel::Notes | Panel::Note)
            && let Some(requests) = self.note_key(key, &rows)
        {
            return requests;
        }
        let Some(overlay) = self.overlay.as_mut() else {
            return Vec::new();
        };
        if overlay.panel == Panel::Processes && key == Key::Delete {
            let target = rows
                .get(overlay.selected)
                .and_then(|row| {
                    self.processes
                        .iter()
                        .find(|shell| shell.id.to_string() == row.key)
                })
                .filter(|shell| shell.status.running())
                .map(|shell| shell.id);
            let Some(id) = target else {
                return Vec::new();
            };
            if !overlay.armed {
                overlay.armed = true;
                self.status = Some((Tone::Error, copy::PROCESS_STOP_CONFIRM.to_owned()));
                return Vec::new();
            }
            overlay.armed = false;
            return vec![Request::KillProcess(id)];
        }
        match key {
            Key::Esc => {
                if overlay.filter.is_empty() {
                    self.overlay = None;
                } else {
                    overlay.filter.clear();
                    overlay.selected = 0;
                }
            }
            Key::Up => overlay.up(rows.len()),
            Key::Down => overlay.down(rows.len()),
            Key::PageUp => overlay.selected = overlay.selected.saturating_sub(SCROLL_STEP),
            Key::PageDown => {
                overlay.selected =
                    (overlay.selected + SCROLL_STEP).min(rows.len().saturating_sub(1));
            }
            Key::Home => overlay.selected = 0,
            Key::End => overlay.selected = rows.len().saturating_sub(1),
            Key::Char('?') if overlay.panel == Panel::Shortcuts && overlay.filter.is_empty() => {
                self.overlay = None;
            }
            Key::Tab | Key::Right => overlay.next_tab(tabs, true),
            Key::Left => overlay.next_tab(tabs, false),
            Key::Char(' ') if overlay.panel == Panel::Shortcuts => {
                overlay.filter.insert(" ");
                overlay.selected = 0;
            }
            Key::Char(' ') => {
                if let Some(row) = rows.get(overlay.selected) {
                    match &row.action {
                        Some(Action::ToggleServer { id, .. } | Action::SignIn(id)) => {
                            overlay.panel = Panel::McpDetail;
                            overlay.detail = Some(Detail::Server(*id, None));
                            return vec![Request::GetServer(*id)];
                        }
                        Some(Action::ToggleSkill { id, .. }) => {
                            overlay.panel = Panel::SkillDetail;
                            overlay.detail = Some(Detail::Skill(*id, None));
                            return vec![Request::GetSkill(*id)];
                        }
                        _ => overlay.toggle(&row.key),
                    }
                }
            }
            Key::Char(value) => {
                overlay.filter.insert(&value.to_string());
                overlay.selected = 0;
            }
            Key::Backspace => {
                overlay.filter.backspace();
                overlay.selected = 0;
            }
            Key::Enter => {
                if let Some(action) = rows
                    .get(overlay.selected)
                    .and_then(|row| row.action.clone())
                {
                    return self.act(action);
                }
            }
            _ => {}
        }
        Vec::new()
    }

    fn submit(&mut self) -> Vec<Request> {
        let line = self.input.text().trim();
        if matches!(line, "/subagents list" | "/subagents stop") {
            let line = self.input.take();
            return self.subagents_command(palette::arguments(&line));
        }
        if self.attachments_open() {
            self.choose_attachment();
            return Vec::new();
        }
        if !self.input.attachments().is_empty() && self.model.is_none() {
            self.status = Some((Tone::Error, copy::NO_PROVIDER.to_owned()));
            return Vec::new();
        }
        if !self.input.attachments().is_empty()
            && (self.busy()
                || self.goal.is_some_and(|g| g.active())
                || self.queue_editing.is_some())
        {
            self.status = Some((Tone::Info, copy::ATTACHMENTS_BUSY.to_owned()));
            return Vec::new();
        }
        if self.palette_open()
            && let Some(item) = self.palette.current(self.input.text(), &self.sources())
        {
            self.palette.reset();
            return match item {
                Item::Command(command) => {
                    self.input.take();
                    self.command(command)
                }
                Item::Sub(sub) if matches!(sub, Sub::SubagentsList | Sub::SubagentsStop) => {
                    self.input.take();
                    self.subagents_command(sub.name())
                }
                Item::Sub(Sub::DesktopDialog) => {
                    self.input.take();
                    self.command(Command::Desktop)
                }
                Item::Sub(sub) if sub.immediate() => {
                    self.input.take();
                    self.goal_sub(sub)
                }
                Item::Sub(_) => {
                    self.input.set(&item.completion());
                    Vec::new()
                }
                Item::Value(value) => self.pick(value.pick),
            };
        }
        let attachments = self.input.attachments();
        let plain = self.input.plain_text();
        let text = self.input.take();
        let text = if attachments.is_empty() { text } else { plain };
        self.outgoing_attachments = attachments;
        if text.is_empty() && self.outgoing_attachments.is_empty() {
            return Vec::new();
        }
        if self.outgoing_attachments.is_empty() && text.starts_with('!') {
            return self.submit_shell(&text);
        }
        if self.outgoing_attachments.is_empty() && text.starts_with('/') && !text.starts_with("//")
        {
            return match Command::parse(&text) {
                Some(Command::Mcp) if !palette::arguments(&text).is_empty() => {
                    self.palette.reset();
                    self.mcp(palette::arguments(&text))
                }
                Some(Command::Subagents) => {
                    return self.subagents_command(palette::arguments(&text));
                }
                Some(Command::Goal) => {
                    self.palette.reset();
                    self.goal_command(palette::arguments(&text))
                }
                Some(Command::Compact) => self.compact_command(palette::arguments(&text)),
                Some(command @ (Command::Rename | Command::Pin | Command::Branch)) => {
                    self.conversation_command(command, palette::arguments(&text))
                }
                Some(Command::Desktop) if !palette::arguments(&text).is_empty() => {
                    let parts = palette::arguments(&text);
                    let (verb, path) = parts.split_once(char::is_whitespace).unwrap_or((parts, ""));
                    if verb.eq_ignore_ascii_case("dialog") && path.is_empty() {
                        self.command(Command::Desktop)
                    } else {
                        self.status =
                            Some((Tone::Error, format!("{}: {text}", copy::UNKNOWN_COMMAND)));
                        Vec::new()
                    }
                }
                Some(Command::Skills) if !palette::arguments(&text).is_empty() => {
                    let parts = palette::arguments(&text);
                    let (verb, name) = parts.split_once(char::is_whitespace).unwrap_or((parts, ""));
                    if verb.eq_ignore_ascii_case("inspect") && !name.trim().is_empty() {
                        vec![Request::InspectSkill(name.trim().to_owned())]
                    } else {
                        self.status = Some((Tone::Info, copy::SKILL_INSPECT_USAGE.to_owned()));
                        Vec::new()
                    }
                }
                Some(command)
                    if command.arg().is_some() && !palette::arguments(&text).is_empty() =>
                {
                    self.palette.reset();
                    self.typed_argument(command, palette::arguments(&text))
                }
                Some(command) => self.command(command),
                None => {
                    self.status = Some((Tone::Error, format!("{}: {text}", copy::UNKNOWN_COMMAND)));
                    Vec::new()
                }
            };
        }
        self.submit_message(text)
    }

    fn question_input(&mut self) -> Option<&mut Input> {
        match self.prompts.front_mut().map(|prompt| &mut prompt.kind) {
            Some(PromptKind::Question(state)) => state.other.as_mut(),
            _ => None,
        }
    }

    fn pointer(&mut self, pointer: Pointer) -> Vec<Request> {
        match pointer {
            Pointer::Press(x, y) => {
                self.selection = Some(Selection {
                    anchor: (x, y),
                    cursor: (x, y),
                });
                Vec::new()
            }
            Pointer::Drag(x, y) => {
                if let Some(selection) = self.selection.as_mut() {
                    selection.cursor = (x, y);
                }
                Vec::new()
            }
            Pointer::Release(x, y) => {
                let Some(mut selection) = self.selection else {
                    return Vec::new();
                };
                selection.cursor = (x, y);
                if selection.anchor == selection.cursor {
                    self.selection = None;
                    let screen = ratatui::layout::Rect::new(0, 0, self.viewport.0, self.viewport.1);
                    return crate::ui::link_at(self, screen, x, y)
                        .map(|link| self.open_link(link))
                        .unwrap_or_default();
                }
                self.selection = Some(selection);
                if self.auto_copy {
                    return vec![Request::Copy(selection)];
                }
                self.status = Some((Tone::Info, copy::SELECTION_HINT.to_owned()));
                Vec::new()
            }
        }
    }

    fn key(&mut self, key: Key) -> Vec<Request> {
        if let Some(family) = self.linking
            && matches!(key, Key::Esc | Key::Interrupt)
        {
            return vec![Request::CancelLink(family)];
        }
        if let Some(id) = self.signing
            && matches!(key, Key::Esc | Key::Interrupt)
        {
            return vec![Request::CancelSignIn(id)];
        }
        if (self.linking.is_some() || self.signing.is_some())
            && !matches!(key, Key::PageUp | Key::PageDown)
        {
            return Vec::new();
        }
        if self.modal.is_some() && self.prompts.is_empty() && key != Key::Interrupt {
            self.clamp_modal();
            if self.modal.as_mut().is_some_and(|modal| modal.key(key)) {
                self.modal = None;
            }
            return Vec::new();
        }
        if !self.prompts.is_empty() {
            match key {
                Key::PageUp => {
                    self.prompt_scroll = (self.prompt_scroll + SCROLL_STEP)
                        .min(crate::ui::prompt_scroll_limit(self));
                    return Vec::new();
                }
                Key::PageDown => {
                    self.prompt_scroll = self.prompt_scroll.saturating_sub(SCROLL_STEP);
                    return Vec::new();
                }
                _ => self.prompt_scroll = 0,
            }
        }
        if self.overlay.is_some() && matches!(key, Key::PageUp | Key::PageDown) {
            return self.overlay_key(key);
        }
        if !self.auto_copy
            && let Some(selection) = self.selection
            && matches!(key, Key::Interrupt | Key::Esc)
        {
            self.selection = None;
            self.status = None;
            return if key == Key::Interrupt {
                vec![Request::Copy(selection)]
            } else {
                Vec::new()
            };
        }
        self.selection = None;
        if key == Key::Interrupt
            && self.input.selected_all()
            && self.prompts.is_empty()
            && self.overlay.is_none()
        {
            let text = self.input.text().to_owned();
            self.input.deselect();
            return vec![Request::CopyInput(text)];
        }
        if key != Key::Esc {
            self.escape_armed = false;
        }
        if key != Key::Interrupt {
            self.goal_stop_armed = false;
        }
        self.status = None;
        if let Key::Chord(chord) = key
            && !self.capturing()
        {
            return self.shortcut(chord);
        }
        match key {
            Key::Interrupt => {
                if let Some(id) = self
                    .conversation
                    .as_ref()
                    .map(|conversation| conversation.id)
                    .filter(|_| self.goal.is_some_and(|goal| goal.active()))
                {
                    if self.goal_stop_armed {
                        self.goal_stop_armed = false;
                        self.status = Some((Tone::Info, copy::GOAL_STOPPING.to_owned()));
                        return vec![Request::StopGoal(id)];
                    }
                    self.goal_stop_armed = true;
                    self.status = Some((Tone::Info, copy::GOAL_STOP_CONFIRM.to_owned()));
                    return Vec::new();
                }
                self.quit(None);
                return Vec::new();
            }
            Key::PageUp => {
                self.scroll = crate::ui::scroll_transcript(self, SCROLL_STEP.cast_signed(), None);
                return Vec::new();
            }
            Key::PageDown => {
                self.scroll = crate::ui::scroll_transcript(self, -SCROLL_STEP.cast_signed(), None);
                return Vec::new();
            }
            _ => {}
        }
        if matches!(self.phase, Phase::Offline(_)) {
            if key == Key::Enter {
                self.phase = Phase::Connecting(copy::CONNECTING);
                return vec![Request::RetryHost];
            }
            if key == Key::Esc {
                self.quit(None);
            }
            return Vec::new();
        }
        if matches!(self.phase, Phase::Connecting(_)) {
            if key == Key::Esc {
                self.quit(None);
            }
            return Vec::new();
        }
        if !self.prompts.is_empty() {
            return self.prompt_key(key);
        }
        if self.overlay.is_some() {
            return self.overlay_key(key);
        }
        if key == Key::Esc && self.input.selected_all() {
            self.input.deselect();
            return Vec::new();
        }
        if self.attachments_open() {
            let count = self.attachment_choices().len();
            match key {
                Key::Up => {
                    self.attachment_selected =
                        (self.attachment_selected + count.saturating_sub(1)) % count.max(1);
                    return Vec::new();
                }
                Key::Down => {
                    self.attachment_selected = (self.attachment_selected + 1) % count.max(1);
                    return Vec::new();
                }
                Key::Tab | Key::Enter => {
                    self.choose_attachment();
                    return Vec::new();
                }
                Key::Esc => {
                    if let Some((start, _)) = self.input.mention() {
                        while self.input.cursor() > start {
                            self.input.backspace();
                        }
                    }
                    return Vec::new();
                }
                _ => self.attachment_selected = 0,
            }
        }
        if self.palette_open() {
            let text = self.input.text().to_owned();
            match key {
                Key::Up => {
                    let sources = self.sources();
                    let mut palette = self.palette.clone();
                    palette.up(&text, &sources);
                    self.palette = palette;
                    return Vec::new();
                }
                Key::Down => {
                    let sources = self.sources();
                    let mut palette = self.palette.clone();
                    palette.down(&text, &sources);
                    self.palette = palette;
                    return Vec::new();
                }
                Key::Tab => {
                    if let Some(item) = self.palette.current(&text, &self.sources()) {
                        self.input.set(&item.completion());
                        self.palette.reset();
                    }
                    return Vec::new();
                }
                Key::Esc => {
                    self.input.clear();
                    self.palette.reset();
                    return Vec::new();
                }
                _ => {}
            }
        }
        if self.verification.is_some() && key == Key::Enter && self.input.is_empty() {
            return vec![Request::FocusVerification];
        }
        match key {
            Key::Enter => return self.submit(),
            Key::SelectAll => self.input.select_all(),
            Key::WordLeft => self.input.word_left(),
            Key::WordRight => self.input.word_right(),
            Key::DeleteWord => {
                self.input.delete_word();
                self.palette.reset();
            }
            Key::Esc if self.queue_editing.is_some() => {
                if let Some((_, saved)) = self.queue_editing.take() {
                    self.input = saved;
                }
            }
            Key::Esc => return self.escape(),
            Key::Newline => self.input.newline(),
            Key::Char('?') if self.input.is_empty() => return self.open_reference_keys(true),
            Key::Char(value) => {
                self.input.insert(&value.to_string());
                self.palette.reset();
            }
            Key::Backspace => {
                self.input.backspace();
                self.palette.reset();
            }
            Key::Delete => self.input.delete(),
            Key::Left => self.input.left(),
            Key::Right => self.input.right(),
            Key::Home => self.input.home(),
            Key::End => self.input.end(),
            Key::Up => {
                let width = usize::from(self.viewport.0.saturating_sub(4));
                let shell = self.shell_mode();
                if !self.input.move_visual(false, width, shell)
                    && self.input.visual_layout(width, shell).0.len() == 1
                {
                    self.input.history_back();
                }
            }
            Key::Down => {
                let width = usize::from(self.viewport.0.saturating_sub(4));
                let shell = self.shell_mode();
                if !self.input.move_visual(true, width, shell)
                    && self.input.visual_layout(width, shell).0.len() == 1
                {
                    self.input.history_forward();
                }
            }
            Key::Tab | Key::PageUp | Key::PageDown | Key::Interrupt | Key::Chord(_) => {}
        }
        Vec::new()
    }

    fn escape(&mut self) -> Vec<Request> {
        if self.shell_mode() {
            self.input.clear();
            return Vec::new();
        }
        if self.shell.is_some() {
            return vec![Request::StopShell];
        }
        if let Some(run) = &self.run {
            if self.cancelling {
                return Vec::new();
            }
            self.cancelling = true;
            return vec![Request::Cancel(run.id)];
        }
        if !self.input.is_empty() {
            self.input.clear();
            return Vec::new();
        }
        if self.escape_armed {
            self.quit(None);
        } else {
            self.escape_armed = true;
            self.status = Some((Tone::Info, copy::EXIT_AGAIN.to_owned()));
        }
        Vec::new()
    }

    fn prompt_key(&mut self, key: Key) -> Vec<Request> {
        let Some(prompt) = self.prompts.front_mut() else {
            return Vec::new();
        };
        if let PromptKind::Question(state) = &mut prompt.kind {
            let run = self.run.as_ref().map(|run| run.id);
            let request_id = state.request.id.clone();
            if key == Key::Esc {
                self.prompts.pop_front();
                self.transcript.notice(Tone::Info, copy::QUESTION_SKIPPED);
                return run
                    .map(|id| Request::Skip(ChatSkipInput { id, request_id }))
                    .into_iter()
                    .collect();
            }
            if let Some(other) = state.other.as_mut() {
                match key {
                    Key::Char(value) => other.insert(&value.to_string()),
                    Key::Backspace => other.backspace(),
                    Key::Left => other.left(),
                    Key::Right => other.right(),
                    Key::Newline => other.newline(),
                    _ => {}
                }
                if key != Key::Enter {
                    return Vec::new();
                }
            }
            match key {
                Key::Up => prompt.up(),
                Key::Down | Key::Tab => prompt.down(),
                Key::Char(' ') => state.toggle(prompt.selected),
                Key::Enter => {
                    if state.commit(prompt.selected) {
                        let answers = state.answers.clone();
                        self.prompts.pop_front();
                        return run
                            .map(|id| {
                                Request::Answer(ChatAnswerInput {
                                    id,
                                    request_id,
                                    answers,
                                })
                            })
                            .into_iter()
                            .collect();
                    }
                    if state.other.is_none() {
                        prompt.selected = 0;
                    }
                }
                _ => {}
            }
            return Vec::new();
        }
        match key {
            Key::Up => prompt.up(),
            Key::Down | Key::Tab => prompt.down(),
            Key::Enter => {
                let choice = prompt.choice();
                return choice.map(|choice| self.choose(choice)).unwrap_or_default();
            }
            Key::Esc => {
                let last = prompt.choices().last().copied();
                return last.map(|choice| self.choose(choice)).unwrap_or_default();
            }
            _ => {}
        }
        Vec::new()
    }

    fn choose(&mut self, choice: Choice) -> Vec<Request> {
        let Some(prompt) = self.prompts.pop_front() else {
            return Vec::new();
        };
        match prompt.kind {
            PromptKind::Access { .. } => {
                match choice {
                    Choice::AccessConversation => self.grant = Some(FolderGrantScope::Conversation),
                    Choice::AccessAlways => {
                        self.phase = Phase::Connecting(copy::ACCESS_SAVING);
                        return vec![Request::GrantFolder];
                    }
                    _ => {
                        self.quit(Some(copy::ACCESS_DENIED));
                        return Vec::new();
                    }
                }
                self.phase = Phase::Chat;
                self.pending_resume()
            }
            PromptKind::Approval { run, id, .. } => match choice {
                Choice::Approve => vec![Request::Approve { run, approval: id }],
                Choice::AlwaysHere => vec![Request::AllowRule {
                    run,
                    approval: id,
                    scope: AllowRuleScope::Folder,
                }],
                Choice::AlwaysEverywhere => vec![Request::AllowRule {
                    run,
                    approval: id,
                    scope: AllowRuleScope::Anywhere,
                }],
                _ => vec![Request::Deny { run, approval: id }],
            },
            PromptKind::Folder { run, id, .. } => {
                let answer = match choice {
                    Choice::FolderOnce => FolderAccessAnswer::Once,
                    Choice::FolderConversation => FolderAccessAnswer::Conversation,
                    Choice::FolderAlways => FolderAccessAnswer::Always,
                    _ => FolderAccessAnswer::Deny,
                };
                vec![Request::AnswerFolder {
                    run,
                    approval: id,
                    answer,
                }]
            }
            PromptKind::Question(_) => Vec::new(),
        }
    }
}

pub fn server_outcome(server: &McpServerDto, prefix: Option<&str>) -> (Tone, String) {
    let lead = prefix.map(|text| format!("{text}. ")).unwrap_or_default();
    if server.status == McpServerStatus::Connected {
        (
            Tone::Success,
            format!(
                "{lead}{} «{}» {} · {}",
                copy::MCP_SERVER,
                server.name,
                copy::MCP_CONNECTED,
                crate::format::tools(server.tool_count)
            ),
        )
    } else {
        let reason = server
            .last_error
            .as_deref()
            .map(|error| format!(": {error}"))
            .unwrap_or_default();
        (
            Tone::Error,
            format!(
                "{lead}{} «{}» {}{reason}",
                copy::MCP_SERVER,
                server.name,
                copy::MCP_NOT_STARTED
            ),
        )
    }
}

#[cfg(test)]
mod tests;
