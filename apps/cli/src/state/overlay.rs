use zvs_contract::{
    AccountFamily, AssistantPreferencesDto, BackgroundShellDto, BackgroundShellId,
    BackgroundShellStatus, ChatContextDto, CliTheme, ConversationDto, ConversationId, ExecJudgeDto,
    ExecMode, ExecPolicyDto, McpOAuthState, McpServerDto, McpServerId, McpServerStatus,
    ModelCapability, NoteDto, NoteSummaryDto, ProviderDto, ProviderUsageDto, SkillDto, SkillId,
    SkillSource, SkillStatus, SummarizerModelDto, ThinkingEffort,
};

use super::ModelChoice;
use super::input::Input;
use super::shortcuts::{Keymap, SHORTCUTS, Shortcut};
use crate::copy;
use crate::format;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Panel {
    Connect,
    Models,
    Effort,
    Resume,
    Context,
    Activity,
    Skills,
    SkillDetail,
    Mcp,
    McpDetail,
    Processes,
    ProcessOutput,
    Notes,
    Note,
    Subagents,
    StopSubagents,
    Permissions,
    Shortcuts,
    Theme,
    Config,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tone {
    Plain,
    Accent,
    Good,
    Warn,
    Bad,
    Faint,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    Connect(AccountFamily),
    SelectModel(ModelChoice),
    SetEffort(ThinkingEffort),
    Resume(ConversationId),
    ToggleSkill { id: SkillId, enabled: bool },
    ToggleServer { id: McpServerId, start: bool },
    SignIn(McpServerId),
    SetMode(ExecMode),
    SetJudge(Option<ExecJudgeDto>),
    ToggleSummarizer(SummarizerModelDto),
    Rebind(Shortcut),
    ComposeCommand(String),
    ResetShortcuts,
    SetTheme(CliTheme),
    ShowOutput(BackgroundShellId),
    OpenNote(String),
    ShowSubagent(String),
    StopSubagent(zvs_contract::RunId),
    SetAutoCompact(bool),
    SetRecaps(bool),
    SetAutoCopy(bool),
}

#[derive(Debug, Clone, PartialEq)]
pub struct Row {
    pub key: String,
    pub icon: &'static str,
    pub tone: Tone,
    pub title: String,
    pub meta: String,
    pub columns: Option<[String; 4]>,
    pub detail: Vec<String>,
    pub gauge: Option<f64>,
    pub current: bool,
    pub action: Option<Action>,
}

impl Row {
    fn new(key: impl Into<String>, icon: &'static str, title: impl Into<String>) -> Self {
        Self {
            key: key.into(),
            icon,
            tone: Tone::Plain,
            title: title.into(),
            meta: String::new(),
            columns: None,
            detail: Vec::new(),
            gauge: None,
            current: false,
            action: None,
        }
    }

    fn meta(mut self, meta: impl Into<String>) -> Self {
        self.meta = meta.into();
        self
    }

    fn tone(mut self, tone: Tone) -> Self {
        self.tone = tone;
        self
    }

    fn detail(mut self, lines: impl IntoIterator<Item = String>) -> Self {
        self.detail
            .extend(lines.into_iter().filter(|line| !line.is_empty()));
        self
    }

    fn action(mut self, action: Action) -> Self {
        self.action = Some(action);
        self
    }

    const fn current(mut self, current: bool) -> Self {
        self.current = current;
        self
    }

    const fn gauge(mut self, value: f64) -> Self {
        self.gauge = Some(value);
        self
    }

    fn matches(&self, query: &str) -> bool {
        query.is_empty()
            || self.title.to_lowercase().contains(query)
            || self.meta.to_lowercase().contains(query)
            || self
                .columns
                .as_ref()
                .is_some_and(|columns| columns.join(" · ").to_lowercase().contains(query))
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum Detail {
    Server(
        McpServerId,
        Option<Result<Box<zvs_contract::McpServerDetailDto>, String>>,
    ),
    Skill(
        SkillId,
        Option<Result<Box<zvs_contract::SkillDetailDto>, String>>,
    ),
}

#[derive(Debug, Clone, PartialEq)]
pub struct Overlay {
    pub panel: Panel,
    pub floating_reference: bool,
    pub filter: Input,
    pub tab: usize,
    pub selected: usize,
    pub expanded: Vec<String>,
    pub loading: bool,
    pub armed: bool,
    pub capturing: Option<Shortcut>,
    pub conversations: Vec<ConversationDto>,
    pub context: Option<ChatContextDto>,
    pub activity: Option<zvs_contract::ChatActivityDto>,
    pub usage: Option<ProviderUsageDto>,
    pub skills: Vec<SkillDto>,
    pub servers: Vec<McpServerDto>,
    pub detail: Option<Detail>,
    pub detail_scroll: usize,
    pub processes: Vec<BackgroundShellDto>,
    pub output: Option<ProcessOutput>,
    pub subagents: Vec<zvs_contract::ChatToolCallDto>,
    pub notes: Vec<NoteSummaryDto>,
    pub note: Option<NoteDto>,
}

pub const OUTPUT_LINES_MAX: usize = 2000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcessOutput {
    pub id: BackgroundShellId,
    pub command: String,
    pub running: bool,
    pub lines: Vec<String>,
    pub partial: String,
    pub next_seq: Option<u64>,
    pub truncated: bool,
    pub follow: bool,
}

impl ProcessOutput {
    pub fn new(shell: &BackgroundShellDto) -> Self {
        Self {
            id: shell.id,
            command: process_command(shell),
            running: shell.status.running(),
            lines: Vec::new(),
            partial: String::new(),
            next_seq: None,
            truncated: false,
            follow: true,
        }
    }

    pub fn absorb(&mut self, text: &str, next_seq: u64, truncated: bool) {
        if self.next_seq.is_none() {
            self.truncated = truncated;
        }
        self.next_seq = Some(next_seq);
        let joined = format!("{}{text}", std::mem::take(&mut self.partial));
        let mut pieces: Vec<&str> = joined.split('\n').collect();
        if let Some(last) = pieces.pop() {
            last.clone_into(&mut self.partial);
        }
        self.lines.extend(
            pieces
                .into_iter()
                .map(|line| line.trim_end_matches('\r').to_owned()),
        );
        let excess = self.lines.len().saturating_sub(OUTPUT_LINES_MAX);
        if excess > 0 {
            self.lines.drain(..excess);
            self.truncated = true;
        }
    }

    pub fn shown(&self) -> Vec<String> {
        let mut shown = self.lines.clone();
        if !self.partial.is_empty() {
            shown.push(self.partial.clone());
        }
        shown
    }
}

pub fn process_command(shell: &BackgroundShellDto) -> String {
    if shell.argv.is_empty() {
        shell.program.clone()
    } else {
        shell.argv.join(" ")
    }
}

pub fn process_runtime(shell: &BackgroundShellDto, now: i64) -> u64 {
    let end = shell.ended_at.unwrap_or(now);
    u64::try_from(end.saturating_sub(shell.started_at)).unwrap_or(0)
}

pub fn process_state(status: BackgroundShellStatus, exit_code: Option<i32>) -> (String, Tone) {
    match status {
        BackgroundShellStatus::Running => (copy::PROCESS_RUNNING.to_owned(), Tone::Good),
        BackgroundShellStatus::Exited => match exit_code {
            Some(0) | None => (copy::PROCESS_EXITED.to_owned(), Tone::Faint),
            Some(code) => (format!("{}, код {code}", copy::PROCESS_EXITED), Tone::Bad),
        },
        BackgroundShellStatus::Stopped => (copy::PROCESS_STOPPED_STATE.to_owned(), Tone::Faint),
        BackgroundShellStatus::Failed => (copy::PROCESS_FAILED.to_owned(), Tone::Bad),
        BackgroundShellStatus::TimedOut => (copy::PROCESS_TIMED_OUT.to_owned(), Tone::Warn),
    }
}

fn process_rows(overlay: &Overlay) -> Vec<Row> {
    overlay
        .processes
        .iter()
        .filter(|shell| overlay.tab != 0 || shell.status.running())
        .map(|shell| {
            let (state, tone) = process_state(shell.status, shell.exit_code);
            Row::new(shell.id.to_string(), "⚙", process_command(shell))
                .meta(state)
                .tone(tone)
                .current(shell.status.running())
                .detail([shell.cwd.clone(), shell.id.to_string()])
                .action(Action::ShowOutput(shell.id))
        })
        .collect()
}

fn output_rows(overlay: &Overlay) -> Vec<Row> {
    let Some(output) = &overlay.output else {
        return Vec::new();
    };
    let mut rows = Vec::new();
    if output.truncated {
        rows.push(Row::new("truncated", "…", copy::PROCESS_TRUNCATED).tone(Tone::Faint));
    }
    rows.extend(
        output
            .shown()
            .into_iter()
            .enumerate()
            .map(|(index, line)| Row::new(format!("line{index}"), " ", line)),
    );
    rows
}

fn note_rows(overlay: &Overlay) -> Vec<Row> {
    overlay
        .notes
        .iter()
        .map(|note| {
            let row = Row::new(
                note.name.clone(),
                "✎",
                note.title.clone().unwrap_or_else(|| note.name.clone()),
            )
            .action(Action::OpenNote(note.name.clone()));
            match &note.error {
                Some(error) => row
                    .meta(format!("{} · {}", copy::NOTE_INVALID, note.name))
                    .tone(Tone::Bad)
                    .detail([note.path.clone(), error.clone()]),
                None => row
                    .meta(note.updated_at.clone().unwrap_or_default())
                    .detail([note.path.clone()]),
            }
        })
        .collect()
}

fn note_view_rows(overlay: &Overlay) -> Vec<Row> {
    let Some(note) = &overlay.note else {
        return Vec::new();
    };
    let mut rows = Vec::new();
    let mut push = |text: String, tone: Tone| {
        let key = format!("line{}", rows.len());
        rows.push(Row::new(key, " ", text).tone(tone));
    };
    match (&note.meta, &note.body) {
        (Some(meta), Some(body)) => {
            push(meta.title.clone(), Tone::Accent);
            push(note.path.clone(), Tone::Faint);
            for (label, value) in [
                (copy::NOTE_CONTEXT, &meta.context),
                (copy::NOTE_READ_WHEN, &meta.read_when),
                (copy::NOTE_UPDATE_WHEN, &meta.update_when),
                (copy::NOTE_DELETE_WHEN, &meta.delete_when),
                (copy::NOTE_UPDATED, &meta.updated_at),
            ] {
                push(format!("{label}: {value}"), Tone::Faint);
            }
            push(String::new(), Tone::Plain);
            for line in body.trim().lines() {
                push(line.to_owned(), Tone::Plain);
            }
        }
        _ => {
            push(note.path.clone(), Tone::Faint);
            if let Some(error) = &note.error {
                push(error.clone(), Tone::Bad);
            }
            push(String::new(), Tone::Plain);
            for line in note.content.lines() {
                push(line.to_owned(), Tone::Plain);
            }
        }
    }
    rows
}

pub struct View<'a> {
    pub providers: &'a [ProviderDto],
    pub model: Option<&'a ModelChoice>,
    pub folder: &'a str,
    pub policy: Option<&'a ExecPolicyDto>,
    pub mode: ExecMode,
    pub effort: ThinkingEffort,
    pub keymap: &'a Keymap,
    pub theme: CliTheme,
    pub assistant: Option<&'a AssistantPreferencesDto>,
    pub auto_copy: bool,
}

pub const MODES: [ExecMode; 4] = [
    ExecMode::AlwaysAsk,
    ExecMode::SafetyAsk,
    ExecMode::AutoBypass,
    ExecMode::NoRestrictions,
];

pub const fn mode_label(mode: ExecMode) -> &'static str {
    match mode {
        ExecMode::AlwaysAsk => copy::MODE_ALWAYS_ASK,
        ExecMode::SafetyAsk => copy::MODE_SAFETY_ASK,
        ExecMode::AutoBypass => copy::MODE_AUTO_BYPASS,
        ExecMode::NoRestrictions => copy::MODE_NO_RESTRICTIONS,
    }
}

const fn mode_hint(mode: ExecMode) -> &'static str {
    match mode {
        ExecMode::AlwaysAsk => copy::MODE_HINT_ALWAYS_ASK,
        ExecMode::SafetyAsk => copy::MODE_HINT_SAFETY_ASK,
        ExecMode::AutoBypass => copy::MODE_HINT_AUTO_BYPASS,
        ExecMode::NoRestrictions => copy::MODE_HINT_NO_RESTRICTIONS,
    }
}

fn same_folder(left: &str, right: &str) -> bool {
    let clean = |path: &str| {
        path.trim_end_matches(['\\', '/'])
            .replace('/', "\\")
            .to_lowercase()
    };
    clean(left) == clean(right)
}

pub fn in_folder<'a>(
    conversations: &'a [ConversationDto],
    folder: &str,
) -> Vec<&'a ConversationDto> {
    let mut found: Vec<&ConversationDto> = conversations
        .iter()
        .filter(|conversation| {
            conversation
                .working_folder
                .as_deref()
                .is_some_and(|own| same_folder(own, folder))
        })
        .collect();
    found.sort_by_key(|conversation| std::cmp::Reverse(conversation.updated_at));
    found
}

fn model_rows(view: &View<'_>, tab: usize) -> Vec<Row> {
    let mut rows = Vec::new();
    for (index, provider) in view.providers.iter().enumerate() {
        if tab != 0 && tab != index + 1 {
            continue;
        }
        for model in &provider.models {
            let choice = ModelChoice {
                provider: provider.summary.id,
                provider_name: provider.summary.name.clone(),
                model: model.external_id.clone(),
                model_name: model.display_name.clone(),
                context_window: model.context_window,
            };
            let current = view.model.is_some_and(|selected| {
                selected.provider == choice.provider && selected.model == choice.model
            });
            let mut meta = vec![provider.summary.name.clone()];
            if let Some(window) = model.context_window {
                meta.push(format::tokens(window));
            }
            if current {
                meta.push(copy::MODEL_CURRENT.to_owned());
            }
            let mut row = Row::new(
                format!("{}/{}", provider.summary.id, model.id),
                "◆",
                format!("{} · {}", provider.summary.name, model.display_name),
            )
            .meta(meta.join(" · "))
            .current(current)
            .detail([
                model.external_id.clone(),
                model
                    .context_window
                    .map(|window| format!("{}: {}", copy::CONTEXT_WINDOW, format::tokens(window)))
                    .unwrap_or_default(),
            ]);
            if model.available {
                row = row
                    .tone(if current { Tone::Accent } else { Tone::Plain })
                    .action(Action::SelectModel(choice));
            } else {
                row = unavailable_model(row, model);
            }
            rows.push(row);
        }
    }
    rows
}

pub const EFFORT_STEPS: [ThinkingEffort; 3] = [
    ThinkingEffort::Fast,
    ThinkingEffort::Auto,
    ThinkingEffort::Thinking,
];
pub const EFFORT_FIXED_STEPS: [ThinkingEffort; 2] =
    [ThinkingEffort::Fast, ThinkingEffort::Thinking];

pub const fn effort_label(effort: ThinkingEffort) -> &'static str {
    match effort {
        ThinkingEffort::Fast => copy::EFFORT_FAST,
        ThinkingEffort::Auto => copy::EFFORT_AUTO,
        ThinkingEffort::Thinking => copy::EFFORT_THINKING,
    }
}

const fn effort_hint(effort: ThinkingEffort) -> &'static str {
    match effort {
        ThinkingEffort::Fast => copy::EFFORT_HINT_FAST,
        ThinkingEffort::Auto => copy::EFFORT_HINT_AUTO,
        ThinkingEffort::Thinking => copy::EFFORT_HINT_THINKING,
    }
}

fn effort_steps(view: &View<'_>) -> Option<&'static [ThinkingEffort]> {
    let model = view.model?;
    let capabilities = &view
        .providers
        .iter()
        .find(|provider| provider.summary.id == model.provider)?
        .models
        .iter()
        .find(|known| known.external_id == model.model)?
        .capabilities;
    if capabilities.contains(&ModelCapability::AdaptiveReasoning) {
        Some(&EFFORT_STEPS)
    } else if capabilities.contains(&ModelCapability::Reasoning) {
        Some(&EFFORT_FIXED_STEPS)
    } else {
        None
    }
}

fn effort_rows(view: &View<'_>) -> Vec<Row> {
    if view.model.is_none() {
        return vec![Row::new("none", "◐", copy::CONTEXT_NEEDS_MODEL).tone(Tone::Faint)];
    }
    let Some(steps) = effort_steps(view) else {
        return vec![Row::new("unsupported", "◐", copy::EFFORT_UNSUPPORTED).tone(Tone::Faint)];
    };
    let copilot = view.model.is_some_and(|model| {
        view.providers.iter().any(|provider| {
            provider.summary.id == model.provider
                && provider.summary.adapter == zvs_contract::AdapterFamily::Copilot
        })
    });
    steps
        .iter()
        .map(|effort| {
            let current = *effort == view.effort;
            let (label, hint) = if copilot {
                match effort {
                    ThinkingEffort::Fast => {
                        (copy::COPILOT_EFFORT_LOW, copy::COPILOT_EFFORT_LOW_HINT)
                    }
                    ThinkingEffort::Auto => (copy::EFFORT_AUTO, copy::COPILOT_EFFORT_AUTO_HINT),
                    ThinkingEffort::Thinking => {
                        (copy::COPILOT_EFFORT_HIGH, copy::COPILOT_EFFORT_HIGH_HINT)
                    }
                }
            } else {
                (effort_label(*effort), effort_hint(*effort))
            };
            Row::new(effort.as_str(), "◐", label)
                .meta(if current { copy::EFFORT_CURRENT } else { "" })
                .tone(if current { Tone::Accent } else { Tone::Plain })
                .current(current)
                .detail([hint.to_owned()])
                .action(Action::SetEffort(*effort))
        })
        .collect()
}

pub const fn theme_label(theme: CliTheme) -> &'static str {
    match theme {
        CliTheme::Ember => copy::THEME_EMBER,
        CliTheme::Graphite => copy::THEME_GRAPHITE,
        CliTheme::Moss => copy::THEME_MOSS,
        CliTheme::Dusk => copy::THEME_DUSK,
        CliTheme::Frost => copy::THEME_FROST,
    }
}

pub const fn theme_hint(theme: CliTheme) -> &'static str {
    match theme {
        CliTheme::Ember => copy::THEME_HINT_EMBER,
        CliTheme::Graphite => copy::THEME_HINT_GRAPHITE,
        CliTheme::Moss => copy::THEME_HINT_MOSS,
        CliTheme::Dusk => copy::THEME_HINT_DUSK,
        CliTheme::Frost => copy::THEME_HINT_FROST,
    }
}

fn theme_rows(view: &View<'_>) -> Vec<Row> {
    CliTheme::ALL
        .iter()
        .map(|theme| {
            let current = *theme == view.theme;
            Row::new(theme.as_str(), "●", theme_label(*theme))
                .meta(if current { copy::THEME_CURRENT } else { "" })
                .tone(if current { Tone::Accent } else { Tone::Plain })
                .current(current)
                .detail([theme_hint(*theme).to_owned()])
                .action(Action::SetTheme(*theme))
        })
        .collect()
}

fn resume_rows(overlay: &Overlay, view: &View<'_>) -> Vec<Row> {
    in_folder(&overlay.conversations, view.folder)
        .into_iter()
        .filter(|conversation| overlay.tab == 0 || conversation.pinned)
        .map(|conversation| {
            Row::new(conversation.id.to_string(), "↺", conversation.title.clone())
                .meta(conversation.model_id.clone())
                .tone(if conversation.pinned {
                    Tone::Accent
                } else {
                    Tone::Plain
                })
                .detail([conversation.working_folder.clone().unwrap_or_default()])
                .action(Action::Resume(conversation.id))
        })
        .collect()
}

#[allow(clippy::cast_precision_loss)]
fn share(part: u64, whole: u64) -> f64 {
    if whole == 0 {
        0.0
    } else {
        part as f64 / whole as f64
    }
}

fn context_rows(overlay: &Overlay) -> Vec<Row> {
    let Some(context) = &overlay.context else {
        return Vec::new();
    };
    let window = context.context_window;
    let line = |key: &str, title: &str, value: u64, tone: Tone| {
        Row::new(key, "▤", title)
            .meta(format!(
                "{} · {}",
                format::tokens(value),
                format::percent(value, window)
            ))
            .gauge(share(value, window))
            .tone(tone)
    };
    if overlay.tab == 1 {
        let mut tools = context.tool_items.clone();
        tools.sort_by_key(|tool| std::cmp::Reverse(tool.tokens));
        return tools
            .iter()
            .map(|tool| line(&tool.key, &tool.key, tool.tokens, Tone::Plain))
            .collect();
    }
    let free = window.saturating_sub(context.total + context.reserved_output);
    let mut rows = vec![
        line(
            "used",
            copy::CONTEXT_USED,
            context.total,
            if share(context.total, window) > 0.8 {
                Tone::Warn
            } else {
                Tone::Accent
            },
        ),
        line("system", copy::CONTEXT_SYSTEM, context.system, Tone::Plain),
        line("tools", copy::CONTEXT_TOOLS, context.tools, Tone::Plain).detail([format::tools(
            u64::try_from(context.tool_items.len()).unwrap_or(0),
        )]),
        line(
            "history",
            copy::CONTEXT_HISTORY,
            context.history,
            Tone::Plain,
        )
        .detail([format::messages(context.history_messages)]),
        line(
            "reserved",
            copy::CONTEXT_RESERVED,
            context.reserved_output,
            Tone::Faint,
        ),
        line("free", copy::CONTEXT_FREE, free, Tone::Good),
    ];
    if context.trimmed > 0 {
        rows.push(
            Row::new("trimmed", "✂", copy::CONTEXT_TRIMMED)
                .meta(format::messages(context.trimmed))
                .tone(Tone::Warn),
        );
    }
    if let Some(usage) = &overlay.usage {
        rows.extend(limit_rows(usage));
    }
    rows
}

fn limit_rows(usage: &ProviderUsageDto) -> Vec<Row> {
    let mut rows: Vec<Row> = usage
        .windows
        .iter()
        .enumerate()
        .map(|(index, window)| {
            let used = window.used_percent.clamp(0.0, 100.0);
            Row::new(format!("limit-{index}"), "◷", window.label.clone())
                .meta(format!("{} {}\u{a0}%", copy::LIMIT_USED, used.round()))
                .gauge(used / 100.0)
                .tone(if used >= 85.0 { Tone::Warn } else { Tone::Good })
                .detail(
                    window
                        .resets_at
                        .map(|at| format!("{} {}", copy::LIMIT_RESETS, format::date(at))),
                )
        })
        .collect();
    if let Some(detail) = &usage.detail {
        rows.push(Row::new("limit-detail", "◷", detail.clone()).tone(Tone::Faint));
    }
    rows
}

const fn source_label(source: SkillSource) -> &'static str {
    match source {
        SkillSource::Local => copy::SOURCE_LOCAL,
        SkillSource::Imported => copy::SOURCE_IMPORTED,
        SkillSource::Bundled => copy::SOURCE_BUNDLED,
    }
}

fn skill_rows(overlay: &Overlay) -> Vec<Row> {
    overlay
        .skills
        .iter()
        .filter(|skill| match overlay.tab {
            1 => skill.enabled,
            2 => !skill.enabled,
            _ => true,
        })
        .map(|skill| {
            let (state, tone) = if skill.status == SkillStatus::Invalid {
                (copy::SKILL_INVALID, Tone::Bad)
            } else if skill.enabled {
                (copy::SKILL_ON, Tone::Good)
            } else {
                (copy::SKILL_OFF, Tone::Faint)
            };
            let mut row = Row::new(skill.id.to_string(), " ", skill.name.clone());
            row.columns = Some([
                state.to_owned(),
                source_label(skill.source).to_owned(),
                format::files(skill.file_count),
                skill.description.clone(),
            ]);
            row.tone(tone)
                .current(skill.enabled)
                .detail([
                    skill.description.clone(),
                    skill.key.clone(),
                    skill.version.clone().unwrap_or_default(),
                ])
                .action(Action::ToggleSkill {
                    id: skill.id,
                    enabled: !skill.enabled,
                })
        })
        .collect()
}

pub const fn server_state(status: McpServerStatus) -> (&'static str, Tone) {
    match status {
        McpServerStatus::Disabled => (copy::MCP_DISABLED, Tone::Faint),
        McpServerStatus::Stopped => (copy::MCP_STOPPED, Tone::Faint),
        McpServerStatus::Starting => (copy::MCP_STARTING, Tone::Warn),
        McpServerStatus::Connected => (copy::MCP_CONNECTED, Tone::Good),
        McpServerStatus::Failed => (copy::MCP_FAILED, Tone::Bad),
    }
}

fn server_rows(overlay: &Overlay) -> Vec<Row> {
    overlay
        .servers
        .iter()
        .filter(|server| {
            let live = matches!(
                server.status,
                McpServerStatus::Connected | McpServerStatus::Starting
            );
            match overlay.tab {
                1 => live,
                2 => !live,
                _ => true,
            }
        })
        .map(|server| {
            let needs_sign_in = server.oauth == McpOAuthState::Required;
            let (state, tone) = if needs_sign_in {
                (copy::MCP_SIGN_IN_REQUIRED, Tone::Warn)
            } else {
                server_state(server.status)
            };
            let running = matches!(
                server.status,
                McpServerStatus::Connected | McpServerStatus::Starting
            );
            let target = server
                .url
                .clone()
                .or_else(|| {
                    server
                        .command
                        .clone()
                        .map(|command| format!("{command} {}", server.args.join(" ")))
                })
                .unwrap_or_default();
            let mut row = Row::new(server.id.to_string(), "⧉", server.name.clone());
            row.columns = Some([
                state.to_owned(),
                server.transport.as_str().to_owned(),
                format::tools(server.tool_count),
                server.namespace.clone(),
            ]);
            row.tone(tone)
                .current(running)
                .detail([
                    target.trim().to_owned(),
                    if needs_sign_in {
                        copy::MCP_SIGN_IN_HINT.to_owned()
                    } else {
                        server.last_error.clone().unwrap_or_default()
                    },
                ])
                .action(if needs_sign_in {
                    Action::SignIn(server.id)
                } else {
                    Action::ToggleServer {
                        id: server.id,
                        start: !running,
                    }
                })
        })
        .collect()
}

fn permission_rows(view: &View<'_>) -> Vec<Row> {
    MODES
        .iter()
        .map(|mode| {
            let current = *mode == view.mode;
            Row::new(mode.as_str(), "◉", mode_label(*mode))
                .meta(if current { copy::MODE_CURRENT } else { "" })
                .tone(match (current, mode) {
                    (true, ExecMode::NoRestrictions) => Tone::Warn,
                    (true, _) => Tone::Accent,
                    _ => Tone::Plain,
                })
                .current(current)
                .detail([mode_hint(*mode).to_owned()])
                .action(Action::SetMode(*mode))
        })
        .collect()
}

fn unavailable_model(row: Row, model: &zvs_contract::ModelDto) -> Row {
    row.tone(Tone::Faint).meta(copy::UNAVAILABLE).detail([model
        .unavailable_reason
        .as_deref()
        .unwrap_or(copy::MODEL_UNAVAILABLE_HINT)
        .to_owned()])
}

fn judge_rows(view: &View<'_>) -> Vec<Row> {
    let judge = view.policy.and_then(|policy| policy.judge.as_ref());
    let mut rows = vec![
        Row::new("none", "○", copy::JUDGE_NONE)
            .current(judge.is_none())
            .tone(if judge.is_none() {
                Tone::Accent
            } else {
                Tone::Plain
            })
            .detail([copy::JUDGE_HINT.to_owned()])
            .action(Action::SetJudge(None)),
    ];
    for provider in view.providers {
        for model in &provider.models {
            let candidate = ExecJudgeDto {
                provider_id: provider.summary.id.to_string(),
                model_id: model.external_id.clone(),
            };
            let current = judge.is_some_and(|judge| {
                judge.provider_id == candidate.provider_id
                    && (judge.model_id == candidate.model_id
                        || judge.model_id == model.id.to_string())
            });
            let row = Row::new(
                format!("{}/{}", provider.summary.id, model.id),
                "◆",
                format!("{} · {}", provider.summary.name, model.display_name),
            )
            .current(current);
            rows.push(if model.available {
                row.meta(if current { copy::MODE_CURRENT } else { "" })
                    .tone(if current { Tone::Accent } else { Tone::Plain })
                    .action(Action::SetJudge(Some(candidate)))
            } else {
                unavailable_model(row, model)
            });
        }
    }
    rows
}

pub const CONNECTABLE: [AccountFamily; 4] = [
    AccountFamily::QwenWeb,
    AccountFamily::ZaiWeb,
    AccountFamily::Openai,
    AccountFamily::Copilot,
];

pub const fn account_label(family: AccountFamily) -> &'static str {
    match family {
        AccountFamily::QwenWeb => "Qwen",
        AccountFamily::ZaiWeb => "Z.ai",
        AccountFamily::Openai => "OpenAI",
        AccountFamily::Copilot => "GitHub Copilot",
    }
}

const fn connect_hint(family: AccountFamily) -> &'static str {
    match family {
        AccountFamily::QwenWeb | AccountFamily::ZaiWeb => copy::CONNECT_HINT_BROWSER,
        AccountFamily::Openai => copy::CONNECT_HINT_OPENAI,
        AccountFamily::Copilot => copy::CONNECT_HINT_COPILOT,
    }
}

pub fn connected(providers: &[ProviderDto], family: AccountFamily) -> bool {
    providers.iter().any(|provider| {
        provider.summary.enabled
            && provider.summary.adapter.account_family() == Some(family)
            && provider.models.iter().any(|model| model.available)
    })
}

fn connect_rows(view: &View<'_>) -> Vec<Row> {
    CONNECTABLE
        .iter()
        .map(|family| {
            let linked = connected(view.providers, *family);
            Row::new(family.as_str(), "◆", account_label(*family))
                .meta(if linked { copy::CONNECT_CONNECTED } else { "" })
                .tone(if linked { Tone::Good } else { Tone::Plain })
                .detail([connect_hint(*family).to_owned()])
                .action(Action::Connect(*family))
        })
        .collect()
}

fn switch_row(key: &str, title: &str, hint: &str, on: bool, action: Action) -> Row {
    Row::new(key, if on { "●" } else { "○" }, title)
        .meta(if on {
            copy::CONFIG_ON
        } else {
            copy::CONFIG_OFF
        })
        .tone(if on { Tone::Accent } else { Tone::Plain })
        .detail([hint.to_owned()])
        .action(action)
}

fn summarizer_rows(view: &View<'_>) -> Vec<Row> {
    let Some(assistant) = view.assistant else {
        return Vec::new();
    };
    let mut rows = Vec::new();
    for provider in view.providers {
        let provider_id = provider.summary.id.to_string();
        for model in &provider.models {
            let row_id = model.id.to_string();
            let position = assistant.summarizer_models.iter().position(|candidate| {
                candidate.provider_id == provider_id
                    && (candidate.model_id == model.external_id || candidate.model_id == row_id)
            });
            let row = Row::new(
                format!("{provider_id}/{row_id}"),
                "◆",
                format!("{} · {}", provider.summary.name, model.display_name),
            )
            .current(position.is_some());
            let row = if model.available {
                let candidate = position.map_or_else(
                    || SummarizerModelDto {
                        provider_id: provider_id.clone(),
                        model_id: model.external_id.clone(),
                    },
                    |index| assistant.summarizer_models[index].clone(),
                );
                let meta = position.map_or_else(String::new, |index| {
                    format!(
                        "{} {}",
                        copy::SUMMARIZER_PRIORITY,
                        format::number((index + 1) as u64)
                    )
                });
                row.meta(meta).action(Action::ToggleSummarizer(candidate))
            } else {
                unavailable_model(row, model)
            };
            rows.push(row);
        }
    }
    rows
}

fn config_rows(overlay: &Overlay, view: &View<'_>) -> Vec<Row> {
    if overlay.tab == 2 {
        return judge_rows(view);
    }
    if overlay.tab == 3 {
        return summarizer_rows(view);
    }
    if overlay.tab == 1 {
        return vec![switch_row(
            "autoCopy",
            copy::CONFIG_AUTO_COPY,
            copy::CONFIG_AUTO_COPY_HINT,
            view.auto_copy,
            Action::SetAutoCopy(!view.auto_copy),
        )];
    }
    let Some(assistant) = view.assistant else {
        return Vec::new();
    };
    vec![
        switch_row(
            "autoCompact",
            copy::CONFIG_AUTO_COMPACT,
            copy::CONFIG_AUTO_COMPACT_HINT,
            assistant.auto_compact,
            Action::SetAutoCompact(!assistant.auto_compact),
        ),
        switch_row(
            "recaps",
            copy::CONFIG_RECAPS,
            copy::CONFIG_RECAPS_HINT,
            assistant.recaps,
            Action::SetRecaps(!assistant.recaps),
        ),
    ]
}

fn shortcut_rows(overlay: &Overlay, view: &View<'_>) -> Vec<Row> {
    if overlay.tab == 0 {
        return super::palette::every_item()
            .into_iter()
            .map(|item| {
                let command = item.shown();
                Row::new(command.clone(), " ", item.description())
                    .meta(command.clone())
                    .action(Action::ComposeCommand(command))
            })
            .collect();
    }
    SHORTCUTS
        .iter()
        .map(|shortcut| {
            let capturing = overlay.capturing == Some(*shortcut);
            let bound = view.keymap.chord(*shortcut).is_some();
            Row::new(shortcut.id(), " ", shortcut.description())
                .meta(if capturing {
                    copy::SHORTCUT_PRESS.to_owned()
                } else {
                    view.keymap.label(*shortcut)
                })
                .tone(if capturing {
                    Tone::Warn
                } else if bound {
                    Tone::Plain
                } else {
                    Tone::Faint
                })
                .current(capturing)
                .action(Action::Rebind(*shortcut))
        })
        .chain(
            [
                ("/", copy::KEY_COMMANDS),
                ("@", copy::KEY_ATTACH),
                ("?", copy::KEY_HELP),
                ("!", copy::KEY_SHELL),
                ("Enter", copy::KEY_SEND),
                ("Shift+Enter", copy::KEY_NEWLINE),
                ("Ctrl+A", copy::KEY_SELECT_ALL),
                ("Ctrl+← / Ctrl+→", copy::KEY_WORD_MOVE),
                ("Ctrl+Backspace", copy::KEY_DELETE_WORD),
                ("↑ / ↓", copy::KEY_HISTORY),
                ("Tab", copy::KEY_COMPLETE),
                ("Esc", copy::KEY_STOP),
                ("PgUp / PgDn", copy::KEY_SCROLL),
                ("Ctrl+C", copy::KEY_QUIT),
            ]
            .map(|(keys, label)| Row::new(keys, " ", label).meta(keys)),
        )
        .chain(std::iter::once(
            Row::new("reset", "↺", copy::SHORTCUTS_RESET)
                .tone(Tone::Accent)
                .action(Action::ResetShortcuts),
        ))
        .collect()
}

impl Overlay {
    pub fn new(panel: Panel) -> Self {
        Self {
            panel,
            floating_reference: false,
            filter: Input::default(),
            tab: 0,
            selected: 0,
            expanded: Vec::new(),
            loading: !matches!(
                panel,
                Panel::Connect
                    | Panel::Models
                    | Panel::Effort
                    | Panel::Shortcuts
                    | Panel::Theme
                    | Panel::Subagents
                    | Panel::StopSubagents
                    | Panel::Note
            ),
            armed: false,
            capturing: None,
            conversations: Vec::new(),
            context: None,
            usage: None,
            activity: None,
            skills: Vec::new(),
            servers: Vec::new(),
            detail: None,
            detail_scroll: 0,
            processes: Vec::new(),
            output: None,
            subagents: Vec::new(),
            notes: Vec::new(),
            note: None,
        }
    }

    pub const fn title(&self) -> &'static str {
        match self.panel {
            Panel::Connect => copy::CONNECT_TITLE,
            Panel::Models => copy::MODELS_TITLE,
            Panel::Effort => copy::EFFORT_TITLE,
            Panel::Resume => copy::RESUME_TITLE,
            Panel::Context => copy::CONTEXT_TITLE,
            Panel::Activity => copy::ACTIVITY_TITLE,
            Panel::Skills | Panel::SkillDetail => copy::SKILLS_TITLE,
            Panel::Mcp | Panel::McpDetail => copy::MCP_TITLE,
            Panel::Processes => copy::PROCESSES_TITLE,
            Panel::ProcessOutput => copy::PROCESS_OUTPUT_TITLE,
            Panel::Notes => copy::NOTES_TITLE,
            Panel::Note => copy::NOTE_TITLE,
            Panel::Subagents | Panel::StopSubagents => copy::SUBAGENTS_TITLE,
            Panel::Permissions => copy::PERMISSIONS_TITLE,
            Panel::Shortcuts => copy::HELP_TITLE,
            Panel::Theme => copy::THEME_TITLE,
            Panel::Config => copy::CONFIG_TITLE,
        }
    }

    pub const fn icon(&self) -> &'static str {
        match self.panel {
            Panel::Connect => "⇄",
            Panel::Models => "◆",
            Panel::Effort => "◐",
            Panel::Resume => "↺",
            Panel::Context | Panel::Activity => "▤",
            Panel::Skills | Panel::SkillDetail => "✦",
            Panel::Mcp | Panel::McpDetail => "⧉",
            Panel::Notes | Panel::Note => "✎",
            Panel::Processes | Panel::ProcessOutput | Panel::Subagents | Panel::StopSubagents => {
                "⚙"
            }
            Panel::Permissions => "◉",
            Panel::Shortcuts => "⌨",
            Panel::Theme => "◑",
            Panel::Config => "⚒",
        }
    }

    pub fn tabs(&self, view: &View<'_>) -> Vec<String> {
        let fixed = |names: &[&str]| names.iter().map(|name| (*name).to_owned()).collect();
        match self.panel {
            Panel::Models => std::iter::once(copy::TAB_ALL.to_owned())
                .chain(
                    view.providers
                        .iter()
                        .map(|provider| provider.summary.name.clone()),
                )
                .collect(),
            Panel::Resume => fixed(&[copy::TAB_RECENT, copy::TAB_PINNED]),
            Panel::Context => fixed(&[copy::TAB_SUMMARY, copy::TAB_TOOLS]),
            Panel::Skills => fixed(&[copy::TAB_ALL, copy::TAB_ENABLED, copy::TAB_DISABLED]),
            Panel::SkillDetail => Vec::new(),
            Panel::Mcp => fixed(&[copy::TAB_ALL, copy::TAB_CONNECTED, copy::TAB_STOPPED]),
            Panel::McpDetail => Vec::new(),
            Panel::Processes => fixed(&[copy::TAB_RUNNING, copy::TAB_ALL]),
            Panel::Permissions => fixed(&[copy::TAB_MODE]),
            Panel::Config => fixed(&[
                copy::TAB_CONVERSATIONS,
                copy::TAB_GENERAL,
                copy::TAB_JUDGE,
                copy::TAB_SUMMARIZERS,
            ]),
            Panel::Shortcuts => fixed(&[copy::COMMANDS_TITLE, copy::KEYS_TITLE]),
            Panel::Connect
            | Panel::Activity
            | Panel::Effort
            | Panel::Theme
            | Panel::ProcessOutput
            | Panel::Notes
            | Panel::Note
            | Panel::Subagents
            | Panel::StopSubagents => Vec::new(),
        }
    }

    pub fn rows(&self, view: &View<'_>) -> Vec<Row> {
        let rows = match self.panel {
            Panel::Connect => connect_rows(view),
            Panel::Models => model_rows(view, self.tab),
            Panel::Effort => effort_rows(view),
            Panel::Resume => resume_rows(self, view),
            Panel::Context => context_rows(self),
            Panel::Skills => skill_rows(self),
            Panel::Mcp => server_rows(self),
            Panel::McpDetail | Panel::SkillDetail | Panel::Activity => Vec::new(),
            Panel::Processes => process_rows(self),
            Panel::ProcessOutput => output_rows(self),
            Panel::Notes => note_rows(self),
            Panel::Note => note_view_rows(self),
            Panel::Subagents | Panel::StopSubagents => self
                .subagents
                .iter()
                .filter_map(|call| {
                    use super::transcript::{subagent_run, subagent_running};
                    let run = subagent_run(call)?;
                    let running = subagent_running(call);
                    if self.panel == Panel::StopSubagents && !running {
                        return None;
                    }
                    let title = call
                        .arguments
                        .get("task")
                        .and_then(serde_json::Value::as_str)
                        .unwrap_or(&call.name);
                    let row = Row::new(run, "·", title)
                        .meta(format!(
                            "{} · {run}",
                            super::transcript::subagent_status(call)
                        ))
                        .current(running);
                    Some(row.action(if self.panel == Panel::StopSubagents {
                        Action::StopSubagent(zvs_contract::RunId::parse(run)?)
                    } else {
                        Action::ShowSubagent(run.to_owned())
                    }))
                })
                .collect(),
            Panel::Permissions => permission_rows(view),
            Panel::Shortcuts => shortcut_rows(self, view),
            Panel::Theme => theme_rows(view),
            Panel::Config => config_rows(self, view),
        };
        let query = self.filter.text().trim().to_lowercase();
        rows.into_iter().filter(|row| row.matches(&query)).collect()
    }

    pub fn select_current(&mut self, view: &View<'_>) {
        if let Some(index) = self.rows(view).iter().position(|row| row.current) {
            self.selected = index;
        }
    }

    pub fn clamp(&mut self, count: usize) {
        self.selected = self.selected.min(count.saturating_sub(1));
    }

    pub fn up(&mut self, count: usize) {
        if count > 0 {
            self.selected = (self.selected + count - 1) % count;
        }
        self.armed = false;
    }

    pub fn down(&mut self, count: usize) {
        if count > 0 {
            self.selected = (self.selected + 1) % count;
        }
        self.armed = false;
    }

    pub fn next_tab(&mut self, count: usize, forward: bool) {
        if count == 0 {
            return;
        }
        self.tab = if forward {
            (self.tab + 1) % count
        } else {
            (self.tab + count - 1) % count
        };
        self.selected = 0;
        self.armed = false;
    }

    pub fn toggle(&mut self, key: &str) {
        if let Some(index) = self.expanded.iter().position(|known| known == key) {
            self.expanded.remove(index);
        } else {
            self.expanded.push(key.to_owned());
        }
    }

    pub fn is_expanded(&self, key: &str) -> bool {
        self.expanded.iter().any(|known| known == key)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;

    const PROVIDERS: &str =
        include_str!("../../../../packages/shared/fixtures/providers/ProviderDto.valid.json");
    const CONVERSATIONS: &str =
        include_str!("../../../../packages/shared/fixtures/chat/ConversationDto.valid.json");

    fn providers() -> Vec<ProviderDto> {
        let cases: Vec<Value> = serde_json::from_str(PROVIDERS).expect("fixture");
        vec![serde_json::from_value(cases[0]["value"].clone()).expect("provider")]
    }

    fn conversation(folder: &str, updated: i64, pinned: bool) -> ConversationDto {
        let cases: Vec<Value> = serde_json::from_str(CONVERSATIONS).expect("fixture");
        let mut value = cases[0]["value"].clone();
        value["id"] = json!(format!("0199aa11-2222-7111-8111-{updated:012}"));
        value["title"] = json!(format!("Диалог {updated}"));
        value["workingFolder"] = json!(folder);
        value["workingFolderAccess"] = json!("granted");
        value["updatedAt"] = json!(updated);
        value["pinned"] = json!(pinned);
        serde_json::from_value(value).expect("conversation")
    }

    static KEYMAP: std::sync::LazyLock<Keymap> = std::sync::LazyLock::new(Keymap::default);

    fn view(providers: &[ProviderDto]) -> View<'_> {
        View {
            providers,
            model: None,
            folder: r"D:\work",
            policy: None,
            mode: ExecMode::SafetyAsk,
            effort: ThinkingEffort::Auto,
            keymap: &KEYMAP,
            theme: CliTheme::Ember,
            assistant: None,
            auto_copy: true,
        }
    }

    #[test]
    fn config_switches_flip_the_current_value_on_each_tab() {
        let providers = providers();
        let preferences = AssistantPreferencesDto {
            auto_compact: true,
            recaps: false,
            summarizer_models: Vec::new(),
        };
        let mut overlay = Overlay::new(Panel::Config);
        let bare = view(&providers);
        assert_eq!(
            overlay.tabs(&bare),
            [
                copy::TAB_CONVERSATIONS,
                copy::TAB_GENERAL,
                copy::TAB_JUDGE,
                copy::TAB_SUMMARIZERS
            ]
        );
        assert!(overlay.rows(&bare).is_empty());

        let loaded = View {
            assistant: Some(&preferences),
            ..view(&providers)
        };
        let rows = overlay.rows(&loaded);
        let shown: Vec<(&str, &str, Option<Action>)> = rows
            .iter()
            .map(|row| (row.title.as_str(), row.meta.as_str(), row.action.clone()))
            .collect();
        assert_eq!(
            shown,
            [
                (
                    copy::CONFIG_AUTO_COMPACT,
                    copy::CONFIG_ON,
                    Some(Action::SetAutoCompact(false))
                ),
                (
                    copy::CONFIG_RECAPS,
                    copy::CONFIG_OFF,
                    Some(Action::SetRecaps(true))
                ),
            ]
        );

        overlay.next_tab(2, true);
        let rows = overlay.rows(&loaded);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].title, copy::CONFIG_AUTO_COPY);
        assert_eq!(rows[0].action, Some(Action::SetAutoCopy(false)));
    }

    #[test]
    fn models_are_listed_per_provider_and_filtered_by_text() {
        let providers = providers();
        let view = view(&providers);
        let mut overlay = Overlay::new(Panel::Models);
        assert_eq!(overlay.tabs(&view), ["Все", "OpenRouter"]);
        let rows = overlay.rows(&view);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].title, "OpenRouter · GPT-4o mini");
        assert!(matches!(rows[0].action, Some(Action::SelectModel(_))));
        overlay.filter.insert("claude");
        assert!(overlay.rows(&view).is_empty());
    }

    #[test]
    fn resume_lists_only_this_folder_newest_first_and_pins_on_their_tab() {
        let providers = providers();
        let view = view(&providers);
        let mut overlay = Overlay::new(Panel::Resume);
        overlay.conversations = vec![
            conversation(r"D:\work", 1, false),
            conversation(r"d:\work\", 3, true),
            conversation(r"D:\other", 5, false),
        ];
        let titles: Vec<String> = overlay
            .rows(&view)
            .into_iter()
            .map(|row| row.title)
            .collect();
        assert_eq!(titles, ["Диалог 3", "Диалог 1"]);
        overlay.next_tab(2, true);
        assert_eq!(overlay.rows(&view).len(), 1);
    }

    #[test]
    fn permissions_show_modes_and_config_shows_judges() {
        let providers = providers();
        let view = view(&providers);
        let mut overlay = Overlay::new(Panel::Permissions);
        overlay.select_current(&view);
        assert_eq!(overlay.selected, 1);
        assert_eq!(overlay.tabs(&view), [copy::TAB_MODE]);
        let mut config = Overlay::new(Panel::Config);
        config.tab = 2;
        let rows = config.rows(&view);
        assert_eq!(rows[0].title, copy::JUDGE_NONE);
        assert!(rows[0].current);
        assert_eq!(
            rows[1].action,
            Some(Action::SetJudge(Some(ExecJudgeDto {
                provider_id: "0199aa11-1111-7111-8111-111111111111".to_owned(),
                model_id: "openai/gpt-4o-mini".to_owned(),
            })))
        );
    }

    #[test]
    fn unavailable_models_have_expandable_details_and_no_selection_action() {
        let mut providers = providers();
        let model = &mut providers[0].models[0];
        model.available = false;
        let detail = model.display_name.clone();
        model.unavailable_reason = Some(detail.clone());
        let view = view(&providers);
        let models = Overlay::new(Panel::Models).rows(&view);
        let judge = judge_rows(&view);
        for row in [&models[0], &judge[1]] {
            assert_eq!(row.tone, Tone::Faint);
            assert!(row.action.is_none());
            assert!(row.detail.contains(&detail));
        }
    }

    #[test]
    fn context_shares_are_fractions_of_the_window() {
        let providers = providers();
        let view = view(&providers);
        let mut overlay = Overlay::new(Panel::Context);
        overlay.context = Some(
            serde_json::from_value(json!({
                "contextWindow": 1000, "reservedOutput": 100, "system": 50, "tools": 150,
                "toolItems": [{ "key": "files.read", "tokens": 150, "source": "base" }],
                "history": 300, "historyMessages": 4, "trimmed": 0, "total": 500
            }))
            .expect("context"),
        );
        let rows = overlay.rows(&view);
        assert_eq!(rows[0].gauge, Some(0.5));
        assert_eq!(rows.last().map(|row| row.gauge), Some(Some(0.4)));
        overlay.next_tab(2, true);
        assert_eq!(overlay.rows(&view)[0].title, "files.read");
    }

    #[test]
    fn every_theme_is_listed_and_the_active_one_is_marked() {
        let providers = providers();
        let mut view = view(&providers);
        view.theme = CliTheme::Moss;
        let mut overlay = Overlay::new(Panel::Theme);
        assert!(!overlay.loading);
        let rows = overlay.rows(&view);
        assert_eq!(rows.len(), CliTheme::ALL.len());
        overlay.select_current(&view);
        assert_eq!(rows[overlay.selected].key, CliTheme::Moss.as_str());
        assert_eq!(rows[overlay.selected].meta, copy::THEME_CURRENT);
        assert_eq!(rows[0].action, Some(Action::SetTheme(CliTheme::Ember)));
    }

    #[test]
    fn provider_limits_follow_the_context_breakdown() {
        let mut overlay = Overlay::new(Panel::Context);
        overlay.context = Some(
            serde_json::from_value(json!({
                "contextWindow": 1000, "reservedOutput": 100, "system": 50, "tools": 0,
                "toolItems": [], "history": 0, "historyMessages": 0, "trimmed": 0, "total": 50
            }))
            .expect("context"),
        );
        overlay.usage = Some(
            serde_json::from_value(json!({
                "source": "copilot", "checkedAt": 1,
                "windows": [{ "label": "Премиум-запросы · 40 / 50", "usedPercent": 90,
                    "resetsAt": 1_793_491_200_000_i64 }],
                "detail": "Запросов сверх лимита: 3"
            }))
            .expect("usage"),
        );
        let providers = providers();
        let view = view(&providers);
        let rows = overlay.rows(&view);
        let limit = &rows[rows.len() - 2];
        assert_eq!(limit.title, "Премиум-запросы · 40 / 50");
        assert_eq!(limit.gauge, Some(0.9));
        assert_eq!(limit.tone, Tone::Warn);
        assert_eq!(limit.meta, format!("{} 90\u{a0}%", copy::LIMIT_USED));
        assert_eq!(limit.detail, [format!("{} 01.11.2026", copy::LIMIT_RESETS)]);
        let detail = rows.last().expect("a detail row");
        assert_eq!(detail.title, "Запросов сверх лимита: 3");
        assert_eq!(detail.tone, Tone::Faint);
    }

    #[test]
    fn expanding_is_toggled_per_row_key() {
        let mut overlay = Overlay::new(Panel::Skills);
        overlay.toggle("a");
        assert!(overlay.is_expanded("a"));
        overlay.toggle("a");
        assert!(!overlay.is_expanded("a"));
    }
}
