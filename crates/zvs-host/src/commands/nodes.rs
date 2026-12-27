use std::path::{Path, PathBuf};
use std::sync::Arc;

use async_trait::async_trait;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use zvs_contract::validate::{check, invalid};
use zvs_contract::{
    AppError, AppErrorCode, ArtifactDto, BackgroundShellDto, BackgroundShellId, PROCESS_ARG_MAX,
    PROCESS_ARGV_MAX, PROCESS_REASON_MAX, ProcessPlanDto, ProcessResultDto, ToolTier, Validate,
};

use crate::access::{AccessRequest, Admitted, Effect};
use crate::artifacts::{ArtifactStore, Snapshot, library_env, mentioned_paths, produced, snapshot};
use crate::background::{BackgroundShells, NO_OWNER, ShellStart, status_line};
use crate::chat_files::{CHAT_DIR_ENV, is_working};
use crate::conversations::is_owner;
use crate::files::roots::{
    CHAT_ROOT, PROJECT_READ_ONLY, PROJECT_ROOT, PathRoot, ROOTS_UNAVAILABLE, RootKind,
    SKILL_READ_ONLY, VirtualRoots, path_root,
};
use crate::kernel::{NodeDef, NodeRegistry, PermissionRequirement, StepContext};
use crate::skills::script::{
    SCRIPT_NO_TOOLCHAIN, SCRIPT_NOT_STARTED, SCRIPT_UNSUPPORTED, SKILL_DIR_ENV, ScriptRuntime,
};
use crate::toolchain::CommandLauncher;
use crate::toolchain::LaunchSpec;
use crate::toolchain::process::{
    ProcessLimits, ProcessRun, find_program, joined_path, path_dirs, pin_scratch, prepare_scratch,
    process_text, run_process,
};
use crate::toolchain::service::SETTINGS_HINT;
use crate::workspace::{FolderAccess, FolderAccessService, FolderTarget};

pub const SHELL_RUN: &str = "shell.run";
pub const PROCESS_TOOLS: [&str; 1] = [SHELL_RUN];

pub const SHELL_DESCRIPTION: &str = r#"Runs a program without shell expansion. Defaults to the dialog folder, or chat: for skill:<key>/scripts/<file>. The sandbox blocks network access; writes depend on the selected mode. outsideSandbox requests one-time approval. Example arguments: {"argv":["cargo","test"],"reason":"Run tests"}. Brief wait arguments: {"argv":["pnpm","test"],"reason":"Run tests","waitMs":2000}."#;

pub const SHELL_ACTION: &str = "запуск команды";

pub const SHELL_NOT_STARTED: &str = "Не удалось запустить команду";
pub const NO_FOLDER: &str = "Команде нужна папка: выберите рабочую папку диалога или укажите cwd";
pub const FOLDER_MISSING: &str = "Папка не найдена";
pub const PROGRAM_NOT_FOUND: &str = "Программа не найдена в папках сред и в PATH";
pub const PROCESS_DENIED: &str = "Запуск отклонён";
pub const BACKGROUND_UNAVAILABLE: &str = "Фоновые процессы недоступны";
pub const NOTIFY_SERVER: &str =
    "Продолжение диалога по завершении недоступно для сервера или наблюдателя";
pub const NOTIFY_TEXT: &str = "The conversation will be continued automatically with the result when this process ends; do not poll it with shell.output.";
pub const BACKGROUND_TEXT: &str = "Read its output with shell.output and stop it with shell.kill.";

pub const SCRATCH_DIR_ENV: &str = "ZVS_SCRATCH_DIR";
pub const PYTHON_UTF8_ENV: &[(&str, &str)] = &[("PYTHONUTF8", "1"), ("PYTHONIOENCODING", "utf-8")];
const STDIN_MAX_CHARS: usize = 1_048_576;
const PATH_MAX_CHARS: usize = 32_767;

const SERVER_PROGRAMS: [&str; 7] = [
    "nodemon",
    "vite",
    "http-server",
    "live-server",
    "serve",
    "webpack-dev-server",
    "cargo-watch",
];
const SERVER_ARGS: [&str; 5] = ["serve", "runserver", "watch", "--watch", "http-server"];
const SERVER_SCRIPTS: [&str; 5] = ["dev", "start", "serve", "watch", "preview"];
const SCRIPT_RUNNERS: [&str; 4] = ["npm", "pnpm", "yarn", "bun"];

pub fn server_like(argv: &[String]) -> bool {
    let Some(program) = argv.first() else {
        return false;
    };
    let stem = Path::new(&program.to_ascii_lowercase())
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_default();
    if SERVER_PROGRAMS.contains(&stem.as_str()) {
        return true;
    }
    let args: Vec<String> = argv[1..]
        .iter()
        .map(|arg| arg.to_ascii_lowercase())
        .collect();
    if SCRIPT_RUNNERS.contains(&stem.as_str())
        && args
            .first()
            .is_some_and(|first| SERVER_SCRIPTS.contains(&first.as_str()))
    {
        return true;
    }
    args.iter().enumerate().any(|(index, arg)| {
        SERVER_ARGS.contains(&arg.as_str())
            || arg.ends_with(".server")
            || arg.starts_with("--watch=")
            || (arg == "run"
                && args
                    .get(index + 1)
                    .is_some_and(|next| SERVER_SCRIPTS.contains(&next.as_str())))
    })
}

fn check_notify(background: bool, notify: bool) -> Result<(), AppError> {
    if notify && !background {
        return Err(invalid("notify", "background"));
    }
    Ok(())
}

fn check_args(field: &str, args: &[String]) -> Result<(), AppError> {
    if args.len() > PROCESS_ARGV_MAX {
        return Err(invalid(field, "maxItems"));
    }
    for (index, argument) in args.iter().enumerate() {
        check::max_len(&format!("{field}.{index}"), argument, PROCESS_ARG_MAX)?;
    }
    Ok(())
}

fn check_stdin(stdin: Option<&str>) -> Result<(), AppError> {
    stdin.map_or(Ok(()), |stdin| {
        check::max_len("stdin", stdin, STDIN_MAX_CHARS)
    })
}

fn path_text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

#[derive(Clone)]
pub struct CommandToolOptions {
    pub settings: Option<crate::services::SettingService>,
    pub launcher: Option<Arc<dyn CommandLauncher>>,
    pub scratch: PathBuf,
    pub limits: ProcessLimits,
    pub roots: VirtualRoots,
    pub shells: Option<BackgroundShells>,
}

impl CommandToolOptions {
    pub fn new(launcher: Option<Arc<dyn CommandLauncher>>, scratch: PathBuf) -> Self {
        Self {
            settings: None,
            launcher,
            scratch,
            limits: ProcessLimits::default(),
            roots: VirtualRoots::default(),
            shells: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProcessToolOutput {
    pub text: String,
    pub is_error: bool,
    pub exit_code: Option<i32>,
    pub timed_out: bool,
    pub truncated: bool,
    pub duration_ms: u64,
    pub stdout: String,
    pub stderr: String,
    pub process: ProcessPlanDto,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub artifacts: Vec<ArtifactDto>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shell_id: Option<BackgroundShellId>,
}

impl Validate for ProcessToolOutput {
    fn validate(&self) -> Result<(), AppError> {
        Ok(())
    }
}

impl ProcessToolOutput {
    fn of(run: &ProcessRun, text: String, process: ProcessPlanDto) -> Self {
        Self {
            text,
            is_error: run.failed(),
            exit_code: run.exit_code,
            timed_out: run.timed_out,
            truncated: run.truncated,
            duration_ms: run.duration_ms(),
            stdout: run.stdout.clone(),
            stderr: run.stderr.clone(),
            process,
            artifacts: Vec::new(),
            shell_id: None,
        }
    }

    fn background(shell: &BackgroundShellDto, process: ProcessPlanDto, notify: bool) -> Self {
        let next = if notify {
            format!("{NOTIFY_TEXT}\n{BACKGROUND_TEXT}")
        } else {
            BACKGROUND_TEXT.to_owned()
        };
        Self {
            text: format!("Started in the background.\n{}\n{next}", status_line(shell)),
            is_error: false,
            exit_code: None,
            timed_out: false,
            truncated: false,
            duration_ms: 0,
            stdout: String::new(),
            stderr: String::new(),
            process,
            artifacts: Vec::new(),
            shell_id: Some(shell.id),
        }
    }

    fn meta(&self) -> Value {
        let mut meta = json!(ProcessResultDto {
            process: self.process.clone(),
            exit_code: self.exit_code,
            duration_ms: self.duration_ms,
            timed_out: self.timed_out,
            truncated: self.truncated,
            shell_id: self.shell_id,
        });
        if !self.artifacts.is_empty()
            && let Some(fields) = meta.as_object_mut()
        {
            fields.insert("artifacts".to_owned(), json!(self.artifacts));
        }
        meta
    }
}

#[derive(Clone)]
struct Tools {
    folders: FolderAccessService,
    options: CommandToolOptions,
}

impl Tools {
    fn new(folders: &FolderAccessService, options: CommandToolOptions) -> Self {
        Self {
            folders: folders.clone(),
            options,
        }
    }

    fn working_folder(&self, conversation: &str) -> Result<Option<PathBuf>, AppError> {
        self.folders.working_folder_of(conversation)
    }

    fn shells(
        &self,
        background: bool,
        conversation: &str,
    ) -> Result<Option<BackgroundShells>, AppError> {
        if !background {
            return Ok(None);
        }
        if conversation.is_empty() {
            return Err(AppError::new(AppErrorCode::ValidationFailed, NO_OWNER));
        }
        self.options
            .shells
            .clone()
            .map(Some)
            .ok_or_else(|| AppError::new(AppErrorCode::Conflict, BACKGROUND_UNAVAILABLE))
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ShellRunInput {
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[schemars(
        description = "Request one-time approval to run with Windows user rights. Use only for a known missing sandbox capability and explain why in reason."
    )]
    pub outside_sandbox: bool,
    #[schemars(description = "Program followed by separate arguments; no shell parsing.")]
    pub argv: Vec<String>,
    #[schemars(description = "Short reason shown to the user. Use the user's language.")]
    pub reason: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schemars(
        description = "Working directory: an absolute path, a path relative to the dialog folder, or chat:."
    )]
    pub cwd: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schemars(description = "Text passed to the process on standard input")]
    pub stdin: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[schemars(
        description = "Keep running after the call returns; read with shell.output, stop with shell.kill"
    )]
    pub background: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schemars(
        description = "Wait 1-10000 ms for completion, then return the same live process ID if needed. Incompatible with stdin, background, notify, or skill scripts."
    )]
    pub wait_ms: Option<u64>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[schemars(
        description = "With background: continue the conversation when the process ends; not for servers or watchers"
    )]
    pub notify: bool,
    #[serde(default)]
    #[schemars(skip)]
    pub conversation_id: String,
}

impl Validate for ShellRunInput {
    fn validate(&self) -> Result<(), AppError> {
        let Some(program) = self.argv.first() else {
            return Err(invalid("argv", "minItems"));
        };
        check::non_empty("argv.0", program.trim())?;
        check_args("argv", &self.argv)?;
        check::non_empty("reason", self.reason.trim())?;
        check::max_len("reason", &self.reason, PROCESS_REASON_MAX)?;
        if let Some(cwd) = &self.cwd {
            check::non_empty("cwd", cwd)?;
            check::max_len("cwd", cwd, PATH_MAX_CHARS)?;
        }
        if self.background && self.stdin.is_some() {
            return Err(invalid("stdin", "background"));
        }
        if let Some(wait) = self.wait_ms {
            check::int_range("waitMs", wait, 1, 10_000)?;
            if self.background
                || self.stdin.is_some()
                || self.notify
                || program.starts_with("skill:")
            {
                return Err(invalid("waitMs", "incompatible"));
            }
        }
        check_notify(self.background, self.notify)?;
        if self.notify && server_like(&self.argv) {
            return Err(AppError::new(AppErrorCode::ValidationFailed, NOTIFY_SERVER)
                .with_detail("field", "notify"));
        }
        check_stdin(self.stdin.as_deref())
    }
}

pub fn shell_spec(argv: &[String], cwd: &Path, dirs: &[PathBuf]) -> Result<LaunchSpec, AppError> {
    let name = argv.first().map(String::as_str).unwrap_or_default();
    let pathext = std::env::var("PATHEXT").ok();
    let program = find_program(name, dirs, cwd, pathext.as_deref(), &|path| path.is_file())
        .ok_or_else(|| {
            AppError::new(AppErrorCode::NotFound, PROGRAM_NOT_FOUND).with_detail("program", name)
        })?;
    Ok(LaunchSpec {
        command: path_text(&program),
        args: argv[1..].to_vec(),
        env: std::collections::BTreeMap::from([("PATH".to_owned(), joined_path(dirs))]),
        cwd: Some(cwd.to_path_buf()),
    })
}

pub struct SkillScript {
    pub spec: LaunchSpec,
    pub dir: PathBuf,
}

pub fn skill_script(
    options: &CommandToolOptions,
    key: &str,
    path: &str,
    args: &[String],
) -> Result<SkillScript, AppError> {
    let library = options
        .roots
        .skills()
        .ok_or_else(|| AppError::new(AppErrorCode::Conflict, ROOTS_UNAVAILABLE))?;
    let script = library.script(key, path)?;
    let runtime = ScriptRuntime::of(&script.path)
        .ok_or_else(|| AppError::new(AppErrorCode::UnsupportedFormat, SCRIPT_UNSUPPORTED))?;
    let launcher = options
        .launcher
        .as_ref()
        .ok_or_else(|| AppError::new(AppErrorCode::NotFound, SCRIPT_NO_TOOLCHAIN))?;
    let mut spec = launcher
        .launch_command(
            runtime.command(),
            &runtime.args(&path_text(&script.file), args),
        )
        .unwrap_or_else(|| {
            Err(AppError::new(
                AppErrorCode::NotFound,
                format!(
                    "Для запуска скрипта нужен {}. {SETTINGS_HINT}",
                    runtime.display_name()
                ),
            )
            .with_detail("runtime", runtime.command()))
        })?;
    spec.env
        .insert(SKILL_DIR_ENV.to_owned(), path_text(&script.dir));
    if runtime == ScriptRuntime::Python {
        for (name, value) in PYTHON_UTF8_ENV {
            spec.env
                .entry((*name).to_owned())
                .or_insert_with(|| (*value).to_owned());
        }
    }
    Ok(SkillScript {
        spec,
        dir: script.dir,
    })
}

struct ScriptOutputs {
    store: ArtifactStore,
    owner: String,
    run: String,
    mentioned: Vec<PathBuf>,
    cwd: PathBuf,
    script_dir: PathBuf,
    before: Snapshot,
    libraries: Vec<(String, PathBuf, Snapshot)>,
    started: std::time::SystemTime,
}

impl ScriptOutputs {
    fn watch(
        store: Option<&ArtifactStore>,
        spec: &mut LaunchSpec,
        context: &StepContext,
        input: &ShellRunInput,
        cwd: &Path,
        script_dir: &Path,
        isolated: bool,
    ) -> Option<Self> {
        let store = store?;
        let libraries = store
            .libraries()
            .iter()
            .filter(|_| !isolated)
            .map(|(name, folder)| {
                let _ = std::fs::create_dir_all(folder);
                spec.env.insert(library_env(name), path_text(folder));
                (name.clone(), folder.clone(), snapshot(folder))
            })
            .collect();
        let run = context.run_id.to_string();
        let owner = if is_owner(&input.conversation_id) {
            input.conversation_id.clone()
        } else {
            run.clone()
        };
        Some(Self {
            store: store.clone(),
            owner,
            run,
            mentioned: if isolated {
                Vec::new()
            } else {
                mentioned_paths(&input.argv[1..], cwd)
            },
            cwd: cwd.to_path_buf(),
            script_dir: script_dir.to_path_buf(),
            before: snapshot(cwd),
            libraries,
            started: std::time::SystemTime::now(),
        })
    }

    fn collect(self) -> Vec<ArtifactDto> {
        let results: Vec<PathBuf> =
            produced(&self.cwd, &self.before, &self.mentioned, self.started)
                .into_iter()
                .filter(|path| {
                    !path.starts_with(&self.script_dir)
                        && path
                            .strip_prefix(&self.cwd)
                            .map_or(true, |relative| !is_working(relative))
                })
                .collect();
        let mut kept = self.store.keep(&self.owner, &self.run, &results);
        for (name, folder, previous) in &self.libraries {
            kept.extend(
                self.store
                    .adopt(name, &produced(folder, previous, &[], self.started)),
            );
        }
        kept
    }
}

pub struct ShellRunNode(Tools);

impl ShellRunNode {
    pub fn new(folders: &FolderAccessService, options: CommandToolOptions) -> Self {
        Self(Tools::new(folders, options))
    }

    fn chat_folder(&self, conversation: &str) -> Option<PathBuf> {
        let roots = &self.0.options.roots;
        roots.chats()?;
        roots.chat_folder(conversation).ok()
    }

    fn cwd(
        &self,
        context: &StepContext,
        input: &ShellRunInput,
        script: bool,
    ) -> Result<(PathBuf, Option<FolderAccess>), AppError> {
        let tools = &self.0;
        let located = input
            .cwd
            .as_deref()
            .map(|cwd| tools.options.roots.locate(&input.conversation_id, cwd))
            .transpose()?
            .flatten();
        if let Some(located) = located {
            let refused = match located.kind {
                RootKind::Chat => None,
                RootKind::Skill => Some(SKILL_READ_ONLY),
                RootKind::Project => Some(PROJECT_READ_ONLY),
            };
            if let Some(message) = refused {
                return Err(AppError::new(AppErrorCode::PermissionDenied, message));
            }
            return if located.path.is_dir() {
                Ok((located.path, None))
            } else {
                Err(AppError::new(AppErrorCode::NotFound, FOLDER_MISSING)
                    .with_detail("path", path_text(&located.path)))
            };
        }
        if script && input.cwd.is_none() {
            let folder = match self.chat_folder(&input.conversation_id) {
                Some(folder) => folder,
                None => prepare_scratch(&tools.options.scratch, &context.run_id.to_string())?,
            };
            return Ok((folder, None));
        }
        let (folder, access) = match &input.cwd {
            Some(cwd) => {
                let call = tools.folders.call(&input.conversation_id, SHELL_RUN);
                let access = tools.folders.plan(&call, &[FolderTarget::folder(cwd)])?;
                let folder = access
                    .resolved
                    .first()
                    .map(|target| target.path.clone())
                    .ok_or_else(|| AppError::new(AppErrorCode::NotFound, FOLDER_MISSING))?;
                (folder, Some(access))
            }
            None => (
                tools
                    .working_folder(&input.conversation_id)?
                    .ok_or_else(|| AppError::new(AppErrorCode::ValidationFailed, NO_FOLDER))?,
                None,
            ),
        };
        if folder.is_dir() {
            Ok((folder, access))
        } else {
            Err(AppError::new(AppErrorCode::NotFound, FOLDER_MISSING)
                .with_detail("path", path_text(&folder)))
        }
    }
}

pub struct ShellRun {
    isolation: super::sandbox::Isolation,
    input: ShellRunInput,
    skill: Option<SkillScript>,
    shells: Option<BackgroundShells>,
    cwd: PathBuf,
    spec: LaunchSpec,
    process: ProcessPlanDto,
    folder: Option<FolderAccess>,
}

#[async_trait]
impl NodeDef for ShellRunNode {
    type Input = ShellRunInput;
    type Output = ProcessToolOutput;
    type Prepared = ShellRun;

    fn node_type(&self) -> &str {
        SHELL_RUN
    }

    fn permission(&self) -> PermissionRequirement {
        PermissionRequirement::tool(SHELL_RUN)
    }

    fn permission_for(&self, _input: &Value) -> PermissionRequirement {
        PermissionRequirement::tool_at(SHELL_RUN, ToolTier::Ask)
    }

    fn side_effect(&self) -> bool {
        true
    }

    async fn prepare(
        &self,
        context: &StepContext,
        mut input: ShellRunInput,
    ) -> Result<ShellRun, AppError> {
        context.check_cancelled()?;
        let tools = &self.0;
        // Resolve once, before script inspection, approval and either launch path.
        // Never substitute inside a command string or an option value.
        for argument in input.argv.iter_mut().skip(1) {
            if [CHAT_ROOT, PROJECT_ROOT]
                .iter()
                .any(|root| argument.starts_with(root))
            {
                let located = tools
                    .options
                    .roots
                    .locate(&input.conversation_id, argument)?
                    .ok_or_else(|| invalid("argv", "path"))?;
                let bad_path = || {
                    AppError::new(
                        AppErrorCode::ValidationFailed,
                        crate::files::roots::BAD_ROOT_PATH,
                    )
                };
                let target = crate::workspace::grant_target(
                    &located.path,
                    crate::workspace::TargetKind::File,
                )
                .map_err(|_| bad_path())?;
                let root = crate::workspace::canonical(&located.base).map_err(|_| bad_path())?;
                if !crate::workspace::covers(&root, &target.path) {
                    return Err(bad_path());
                }
                *argument = path_text(&target.path);
            }
        }
        check_args("argv", &input.argv)?;
        let program = input.argv.first().map(String::as_str).unwrap_or_default();
        let skill = match path_root(program) {
            PathRoot::Skill { key, rest } => {
                Some(skill_script(&tools.options, key, rest, &input.argv[1..])?)
            }
            _ => None,
        };
        let may_continue = input.background || input.wait_ms.is_some();
        let shells = tools.shells(may_continue, &input.conversation_id)?;
        let (cwd, folder) = self.cwd(context, &input, skill.is_some())?;
        let isolation = super::sandbox::Isolation::prepare(
            tools.options.settings.as_ref(),
            input.outside_sandbox,
        )?;
        let chat = skill
            .as_ref()
            .and_then(|_| self.chat_folder(&input.conversation_id));
        let spec = match &skill {
            Some(script) => {
                let mut spec = script.spec.clone();
                spec.cwd = Some(cwd.clone());
                spec.env.insert(SCRATCH_DIR_ENV.to_owned(), path_text(&cwd));
                if let Some(folder) = &chat {
                    spec.env.insert(CHAT_DIR_ENV.to_owned(), path_text(folder));
                }
                spec
            }
            None => {
                let dirs = tools.options.launcher.as_ref().map_or_else(
                    || path_dirs(std::env::var_os("PATH").as_ref()),
                    |launcher| launcher.program_dirs(),
                );
                shell_spec(&input.argv, &cwd, &dirs)?
            }
        };
        #[cfg(windows)]
        let spec = super::sandbox::windows_launch_spec(spec, isolation)?;
        let script = if skill.is_none() {
            super::script::script_source(&input.argv, &cwd, input.stdin.as_deref())
        } else {
            None
        };
        let process = ProcessPlanDto {
            program: spec.command.clone(),
            language: script.as_ref().map(|script| script.language),
            argv: input.argv.clone(),
            cwd: path_text(&cwd),
            source: script.map(|script| script.source),
            packages: Vec::new(),
            background: may_continue,
            script_string: skill.is_none() && super::script::script_string(&input.argv),
            reason: Some(isolation.reason(input.reason.trim())),
        };
        Ok(ShellRun {
            isolation,
            input,
            skill,
            shells,
            cwd,
            spec,
            process,
            folder,
        })
    }

    fn access(&self, prepared: &ShellRun, request: AccessRequest) -> AccessRequest {
        let mut request = request.with_effect(Effect::Process {
            sandboxed: prepared.isolation.sandboxed(),
            tool: SHELL_RUN.to_owned(),
            process: prepared.process.clone(),
        });
        if let Some(folder) = &prepared.folder {
            request = folder.describe(request, SHELL_ACTION);
        }
        let conversation = &prepared.input.conversation_id;
        request.prompt.conversation = (!conversation.is_empty()).then(|| conversation.clone());
        request.always_ask |= prepared.isolation.escalated();
        request.prompt.action = Some(if prepared.isolation.escalated() {
            super::sandbox::OUTSIDE.to_owned()
        } else {
            SHELL_ACTION.to_owned()
        });
        request.prompt.denied = Some(PROCESS_DENIED.to_owned());
        request
    }

    async fn execute(
        &self,
        context: &StepContext,
        admitted: Admitted<ShellRun>,
    ) -> Result<ProcessToolOutput, AppError> {
        let ShellRun {
            isolation,
            input,
            skill,
            shells,
            cwd,
            spec,
            process,
            folder,
        } = admitted.into_inner();
        if let Some(folder) = &folder {
            folder.touch()?;
        }
        let tools = &self.0;
        let limits = tools.options.limits;
        let work = isolation
            .sandboxed()
            .then(|| self.chat_folder(&input.conversation_id))
            .flatten();
        let workspace = if isolation == super::sandbox::Isolation::WorkspaceWrite && skill.is_none()
        {
            match tools.working_folder(&input.conversation_id)? {
                Some(root) => {
                    let root = tools.folders.working_folder(&root)?;
                    let resolved_cwd = crate::workspace::canonical(&cwd).ok();
                    if resolved_cwd.is_some_and(|path| crate::workspace::covers(&root, &path))
                        && tools.folders.covered(&input.conversation_id, &root)?
                    {
                        Some(root)
                    } else {
                        None
                    }
                }
                None => None,
            }
        } else {
            None
        };
        let output_dir = work.as_deref().unwrap_or(&cwd);
        let wrap = |spec: &LaunchSpec| {
            isolation.wrap(
                spec,
                &tools.options.scratch,
                &context.run_id.to_string(),
                work.clone(),
                skill.as_ref().map(|script| &script.dir),
                workspace.clone(),
            )
        };
        if let Some(shells) = shells {
            let mut spec = spec;
            let mut launch = ShellStart::notify(input.notify);
            let mut not_started = SHELL_NOT_STARTED;
            if let Some(script) = &skill {
                not_started = SCRIPT_NOT_STARTED;
                let pin = cwd
                    .starts_with(&tools.options.scratch)
                    .then(|| pin_scratch(&cwd));
                let outputs = ScriptOutputs::watch(
                    tools.options.roots.chats(),
                    &mut spec,
                    context,
                    &input,
                    output_dir,
                    &script.dir,
                    isolation.sandboxed(),
                );
                launch = launch.finishing(Box::new(move || {
                    let kept = outputs.map(ScriptOutputs::collect).unwrap_or_default();
                    drop(pin);
                    kept
                }));
            }
            if isolation.sandboxed() {
                launch.worker = Some(wrap(&spec)?);
            }
            context.check_cancelled()?;
            let shell = shells.start(
                &input.conversation_id,
                &spec,
                &input.argv,
                not_started,
                launch,
            )?;
            if let Some(wait) = input.wait_ms
                && let Some(output) = shells
                    .wait_briefly(
                        &input.conversation_id,
                        &shell.id,
                        std::time::Duration::from_millis(wait),
                        &context.cancel,
                    )
                    .await?
            {
                let mut result = ProcessToolOutput::background(&output.shell, process, false);
                result.text = format!(
                    "exit code: {}\nstatus: {}{}\n{}",
                    output
                        .shell
                        .exit_code
                        .map_or_else(|| "none".to_owned(), |code| code.to_string()),
                    output.shell.status.as_str(),
                    if output.truncated {
                        " (output truncated)"
                    } else {
                        ""
                    },
                    crate::toolchain::process::fenced("output", &output.text),
                );
                result.is_error = output.shell.exit_code != Some(0);
                result.exit_code = output.shell.exit_code;
                result.timed_out =
                    output.shell.status == zvs_contract::BackgroundShellStatus::TimedOut;
                result.truncated = output.truncated;
                result.duration_ms = output.shell.ended_at.map_or(0, |ended| {
                    u64::try_from(ended.saturating_sub(output.shell.started_at)).unwrap_or(0)
                });
                return Ok(result);
            }
            return Ok(ProcessToolOutput::background(&shell, process, input.notify));
        }
        let Some(script) = &skill else {
            let run = run_process(
                &wrap(&spec)?,
                input.stdin.as_deref(),
                limits,
                &context.cancel,
                SHELL_NOT_STARTED,
            )
            .await?;
            let text = process_text(&run, "process", limits);
            return Ok(ProcessToolOutput::of(&run, text, process));
        };
        let mut spec = spec;
        let outputs = ScriptOutputs::watch(
            tools.options.roots.chats(),
            &mut spec,
            context,
            &input,
            output_dir,
            &script.dir,
            isolation.sandboxed(),
        );
        let run = run_process(
            &wrap(&spec)?,
            input.stdin.as_deref(),
            limits,
            &context.cancel,
            SCRIPT_NOT_STARTED,
        )
        .await?;
        let artifacts = outputs.map(ScriptOutputs::collect).unwrap_or_default();
        let mut text = process_text(&run, "script", limits);
        if !artifacts.is_empty() {
            let names: Vec<&str> = artifacts
                .iter()
                .map(|artifact| artifact.name.as_str())
                .collect();
            text.push_str(&format!(
                "\n\nFiles shown to the user with download buttons: {}",
                names.join(", ")
            ));
        }
        Ok(ProcessToolOutput {
            artifacts,
            ..ProcessToolOutput::of(&run, text, process)
        })
    }

    fn tool_meta(&self, _input: &Value, output: &ProcessToolOutput) -> Option<Value> {
        Some(output.meta())
    }
}

#[cfg(test)]
impl ShellRunNode {
    pub async fn run(
        &self,
        context: &StepContext,
        input: ShellRunInput,
    ) -> Result<ProcessToolOutput, AppError> {
        let prepared = self.prepare(context, input).await?;
        if let Some(folder) = prepared
            .folder
            .as_ref()
            .filter(|folder| folder.needs_grant())
        {
            let request = folder.request(SHELL_ACTION);
            crate::access::grant(self.0.folders.approvals(), context, request).await?;
        }
        self.execute(context, crate::access::admitted(prepared))
            .await
    }
}

pub fn register_command_nodes(
    nodes: &NodeRegistry,
    folders: &FolderAccessService,
    options: CommandToolOptions,
) -> Result<(), AppError> {
    let tools = Tools::new(folders, options);
    nodes.register(ShellRunNode(tools))
}
