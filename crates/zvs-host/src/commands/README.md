# commands

The `shell.run` kernel tool: runs a project program (`npm test`, `cargo check`) or a skill
script on the model's behalf, in the foreground or as a background shell, after admission
by the host. There is no shell parser on purpose: `argv` is an array, so pipes,
redirections and substitutions cannot be smuggled into an approved command.

## Files

| File        | Contents                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------- |
| `nodes.rs`  | `ShellRunNode`, `ShellRunInput`, `ProcessToolOutput`, `shell_spec`, `skill_script`, `server_like` |
| `script.rs` | `script_source`: finds the script an interpreter will run, so the approval can show its code      |

## Windows command isolation

The desktop host reads `app.sandbox` for every preparation. The prepared
isolation value drives both policy and launch. A child instance enters the MXC worker
before Tauri starts. Only this worker receives the launch envelope. The contained
process receives a separate environment, restricted filesystem and no network.
The outer supervisor keeps its normal pipes, output caps, timeout and cancellation.
An unavailable backend fails the call. A new `outsideSandbox` request asks the person
for this invocation only. Disabling the setting selects the original native path.

The worker allows writes to the conversation's work directory and run scratch space.
The `app.sandbox` modes are `read-only` (default), `workspace-write`, and `native`.
Legacy booleans still work. `workspace-write` permits writes to the approved workspace
root bound to the conversation for non-skill commands running inside that root. Attachments and selected skills remain read-only. The network
remains disabled. Win32k is enabled for
console runtime compatibility, with clipboard access and input injection disabled.
For Python skills with simple pinned manifests, the worker can use a matching existing
uv environment read-only. It does not install packages or grant writes to shared
caches. A missing dependency may require an approved native invocation.

Standalone `chat:` and `project:` path arguments resolve from the conversation or project root before
script inspection and approval, even when the process cwd is a subdirectory.
Windows launches obtain `LOCALAPPDATA` from the OS known folder. In MXC the
generic WindowsApps Python alias resolves to a local Python install manager
runtime only when there is exactly one matching installation.

On Windows with MXC available, run the native boundary test with
`cargo test -p zvs-host --lib sandbox_enforces_file_boundaries -- --ignored`.

## Pipeline: one `shell.run` call

1. **Tier.** The node always asks (`permission_for` → `ToolTier::Ask`). Steps 2–4 run in
   `prepare`, before admission, so the approval can carry the resolved program, working folder
   and script source instead of raw arguments; `execute` receives the admitted plan.
2. **Program.** `argv[0] = skill:<key>/scripts/<file>` resolves through `skill_script`: the
   skill library locates the file, `ScriptRuntime` picks `uv` for `.py` or Node.js for
   `.js/.mjs/.cjs`, and the toolchain launcher builds the command. Otherwise `shell_spec`
   looks the program up in the connected toolchain folders first, then `PATH`, honouring
   `PATHEXT`, and fails with `PROGRAM_NOT_FOUND`.
3. **Working folder.** `cwd` (a path or `chat:`), else the conversation's working folder, else
   the chat folder for skill scripts. A folder outside the grants is declared as a resource in
   `access`, and the person step asks for it before the process approval.
4. **Environment.** `PATH` is set to the toolchain folders; skill scripts get
   `ZVS_SKILL_DIR`, `ZVS_SCRATCH_DIR` and `ZVS_CHAT_DIR`; Python gets `PYTHONUTF8=1` and
   `PYTHONIOENCODING=utf-8` so output decodes predictably.
5. **Approval.** `access` declares `Effect::Process` with the `ProcessPlanDto` (program, argv,
   cwd, reason, background flag, and the script source when known). The access pipeline
   (`../access`) reviews it through the execution policy (`../policy`), which may allow it by
   rule; otherwise the person step raises the `process` approval and the user decides.
6. **Run.** Foreground runs go through `toolchain::run_process` with time and output limits
   and the step's cancellation token. `background: true` hands the process to
   `BackgroundShells` and returns its id at once; `notify: true` asks the chat to continue
   with the result when it ends. `waitMs` (1–10 000) starts the process the same way and waits that
   long for it, returning the finished output or the id of the still running shell.
7. **Artifacts.** Before and after the run the working folder is snapshotted and new or
   changed result files are registered (`../artifacts/README.md`), skipping working files
   whose path has a `_`-prefixed component.

## Algorithms

**Server detection** (`server_like`). `notify: true` is refused for servers and watchers,
because they never finish. A command is server-like when the program stem is a known server
program (`nodemon`, `vite`, `http-server`, `live-server`, `serve`, `webpack-dev-server`,
`cargo-watch`), when a script runner (`npm`, `pnpm`, `yarn`, `bun`) runs a script named `dev`,
`start`, `serve`, `watch` or `preview` (directly or via `run`), or when any argument is
`serve`, `runserver`, `watch`, `--watch`, `--watch=…`, `http-server` or ends in `.server`.

**Script strings** (`script_string`, TASK_079). The plan's `scriptString` flag says the
command line itself carries a program, so argv rules cannot read it and the vendor rule
`review-script-strings` sends it to the judge, or to the person without one. It is set for:
PowerShell `-Command`, `-EncodedCommand` and `-CommandWithArgs` in any unambiguous prefix or
alias (`-c`, `-com`, `-e`, `-ec`, `-en`, `-enco`, `-cwa`), with `-` or `/`, after skipping the
values of `-ExecutionPolicy`, `-WindowStyle` and the other value parameters; a bare positional
command for Windows PowerShell (`powershell Get-ChildItem`, not a `.ps1` file, and not for
`pwsh`, which reads a positional as a file); `cmd` with `/c`, `/k` or `/r` in either case and
`forfiles /c`; `wsl` with anything but its listing flags (`wsl rm …`, `wsl -e`, `wsl --`, a
bare `wsl`); and the inline flags of other interpreters seen before their first argument —
`-c` in any short-flag cluster for `bash`, `sh`, `zsh` and Python (`-lc`, `-Ic`; Python's
`-m` ends the scan), `-e`, `-p`, `--eval`, `--print` and `deno eval` for JavaScript runtimes,
`-e`/`-E` for Ruby, Perl and Lua, `-r` for PHP. An argument after the script or module belongs
to it and is not read.

**Script source** (`script_source`). If `argv[0]`'s stem is an interpreter (`python*`, `py`,
`pyw`, `uv run`, `node`, `deno`, `bun`, `tsx`, `pwsh`, `powershell`, `bash`, `sh`, `zsh`) and
the command is not a script string, the first non-flag argument with a matching extension
(`.sh`, `.bash` and `.zsh` for the shells, language `shell`) is the script. Its text is read
only if it resolves inside the working folder and is below `PROCESS_SOURCE_MAX`; otherwise a
placeholder says it could not be read. With no script file, inline code from stdin is shown.
The approval then displays what will actually execute.

**Input limits.** `stdin` is capped at 1 MiB of characters and the composed `PATH` at
32 767 characters (the Windows limit).
