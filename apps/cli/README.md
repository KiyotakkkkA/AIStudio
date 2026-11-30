# AI Studio CLI

The `aistudio` terminal client. It runs as a separate app under `apps/cli` and keeps its own
state under the `AI Studio CLI` root. The CLI composes the Rust host in-process for local providers and tools. Desktop capabilities
are reached over the per-user named pipe. The UI is `ratatui`, laid out as an Elm-style loop: messages in, state update,
requests out, redraw.

```
aistudio                       open a session in the current folder
aistudio --resume <id>         reopen a conversation
aistudio mcp add [-e K=V]... [-H "Name: value"]... <name> <url | command [args]...>
aistudio --version | --help
```

## Modules

| Module                      | Contents                                                                 |
| --------------------------- | ------------------------------------------------------------------------ |
| `args`                      | Argument parsing into `Args` and the Russian usage/error text            |
| `launch`                    | Finding, starting and connecting to the desktop app                      |
| `keymap_file`               | Resolving the private CLI root and shortcut settings                     |
| `link`                      | `Link`: the request/response and event protocol over the pipe            |
| `runtime`                   | `run()`: terminal setup, the event loop, and the executor for `Request`s |
| `state`                     | `App` and its update function (see `src/state/README.md`)                |
| `ui`                        | Rendering of `App` into a frame (see `src/ui/README.md`)                 |
| `shell`                     | `!` mode: runs a `cmd` line in the working folder and streams its output |
| `mcp_add`                   | `mcp add` word splitting and `CreateMcpServerInput` building             |
| `theme_file`, `keymap_file` | The CLI theme and shortcut files in the app-data folder                  |
| `format`                    | Russian number, plural, date, duration and percent formatting            |
| `copy`                      | Every user-visible string                                                |
| `version`                   | Version and release channel label                                        |

## Pipeline: start-up and connection

1. `args::parse` turns the command line into `Args`. `mcp add` runs once without a UI and exits.
2. `runtime::run` opens a Ratatui viewport on the alternate screen and starts `session`. The
   transcript scrolls within the viewport while the composer and status bar stay in place. The
   runtime restores the shell screen and prints the transcript when the session exits.
3. The CLI initializes its private and shared AI Studio roots, opens its local database, and
   starts the local host. OpenAI and Copilot use the host’s account flows in the system browser.
   The CLI can import a provisioned OpenAI credential reference from shared storage.
4. The CLI loads browser providers from a running Desktop when available. Previously seen
   browser models are shown as unavailable while Desktop is closed. Browser account setup,
   a turn using a saved browser model, and store selection can start registered Desktop on
   demand. The bridge uses the existing versioned pipe handshake and Desktop consent rules.
5. Both apps read both history roots and share a per-dialog writer lock. New dialog history
   is written under the app that created it. Desktop serves searches for stores attached to
   the current dialog. MCP uses the local host and stores server definitions and protected
   parameter references under the `[mcp]` tables in `config.toml`.

The CLI follows the terminal background. Set `ZVS_CLI_BACKGROUND=light` or
`ZVS_CLI_BACKGROUND=dark` if the terminal does not report it through `COLORFGBG`.
`NO_COLOR` disables color, and 256-color terminals use indexed colors when true color is unavailable.

Use `/desktop dialog` to open the current saved dialog in Desktop. The command discovers
Desktop through `desktop_executable` in the shared AI Studio `layout.json`. Start a Desktop
build that supports shared dialogs once to register its executable after an update.
Use `/rename <title>`
to change its title, `/pin` to toggle its pinned state, and `/branch [message-id]` to create
a branch through the specified or latest completed message. Open the new branch with
`/resume <id>`. Use `/skills inspect <name>` to view a skill’s instructions and files.
Use `/mcp auth <name>` to start a server’s sign-in in the default browser.

## Workspace and dialog settings

CLI chat parameters are merged per field. From lowest to highest priority, the sources are
`[globals.chat]`, the deepest matching workspace, the CLI’s dialog entry for that workspace,
saved dialog settings, the dialog’s `.settings` file, and the current request. Workspace
paths are absolute. A workspace matches its own directory and its descendants.

```toml
[globals.chat]
temperature = 0.4

[workspaces.project]
path = 'D:\work\project'

[workspaces.project.chat]
topP = 0.9

[workspaces.project.dialogs."0199aa11-2222-7111-8111-000000000001".chat]
maxOutputTokens = 2048

[workspaces.project.aliases]
report = "0199aa11-2222-7111-8111-000000000001"
```

Use `aistudio --resume report` or `/resume report` inside the matching workspace. Both apps
read `.settings` from the owning dialog directory. For example, a file containing
`[chat]` and `temperature = 0.2` applies the setting to that dialog in either app.

CLI-only access restrictions go in `[access]`, `[access.workspaces.<name>]`, and
`[access.dialogs."<id>"]` in `config.toml`. All matching `blocked_tools` entries apply.
To apply the same restriction in Desktop and CLI, place it under the dialog ID in
`metadata/dialog-access.toml` in the shared AI Studio root.

```toml
[dialogs."0199aa11-2222-7111-8111-000000000001"]
blocked_tools = ["shell.run", "fs.apply"]
```

Tool approvals and signed allow rules are managed by the app that granted them. The
portable restriction file can only deny tool use.

## Protocol

Both directions are newline-delimited JSON (`CliClientMessage`, `CliServerMessage` from
`zvs-contract`). The client sends `Call { id, channel, payload }`; the host answers with the
same result envelope the renderer gets (`{ ok, data | error }`), and `Link` resolves the
matching waiter by `id`. Host events (`HostEvent`) and CLI notices (verification prompts and
the like) arrive unsolicited and are forwarded into the event loop as `Incoming`. If the pipe
closes, every pending call fails with `copy::DISCONNECTED` and the UI shows the session as
closed. The host only accepts the channels listed in `zvs-host/src/ipc/policy.rs`
(the console rows of `zvs_host::ipc::POLICY`); anything else is refused. A change that loosens
access waits for a confirmation in the studio window; meanwhile the status line shows
«Ожидает подтверждения в приложении» (a `consent` notice).

## Pipeline: the event loop

`session` funnels four sources into one `mpsc` channel of `Signal`s:

- a blocking thread reading terminal events, batched up to `BATCH_MAX` per wake-up so a paste
  arrives as one batch (`translate` turns key events into `Msg`s; bracketed paste and
  "typed later" detection keep pasted newlines from submitting),
- a 100 ms tick (`Msg::Tick`) driving spinners, elapsed times and output polling,
- the connection task, then the host's events and notices,
- a 1 s poll of the theme file, so a theme changed in the desktop app applies live.

Each turn of the loop draws the frame, waits for the next signal, drains everything already
queued, and feeds each message to `App::update`. `update` returns `Vec<Request>`; `dispatch`
runs each request on the tokio runtime (an IPC call, a shell command, a clipboard write, a
desktop hand-off) and posts the result back as another `Msg`. State changes therefore happen
in exactly one place and are testable without a terminal.

## Shell mode

`!command` runs through `shell::run`: `cmd.exe /D /S /C` in the working folder (AutoRun skipped), stdout and stderr
decoded with `zvs_pipe::ConsoleText` (UTF-8, OEM or ANSI per line), streamed into the
transcript. Only the last `SHELL_LINES_KEPT` (2000) lines are kept. `ShellControl::stop` kills
the process tree.

## Tests

`cargo test -p zvs-cli`. `state/tests.rs` covers the update function message by message;
`ui` tests render into a `ratatui` test backend.
