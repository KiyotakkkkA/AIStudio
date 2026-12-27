# CLAUDE.md

Guidance for Claude Code working in this repository.

## What this is

ZVS AI Studio: a Tauri desktop app with a Rust host. The renderer is React + MobX +
Tailwind; the host owns all I/O, state and policy.

```
apps/studio/src/renderer   React renderer: features/, ui/, app/, pages/, stores/
apps/studio/src-tauri      the shell: Tauri commands, ports, webviews
crates/zvs-contract        DTOs and AppError, mirrored by packages/shared
crates/zvs-host            services, execution kernel, repositories, drivers
crates/zvs-core            vectors and indexing      crates/zvs-jobd  sidecar
crates/zvs-{qwen-web,zai-web,openai,copilot}   provider protocols
packages/shared            Zod schemas + fixtures     packages/ipc   typed client
docs/PASSPORT.md           binding architecture reference
test/helpers/             Shared test fakes
```

Read `docs/PASSPORT.md` before changing architecture, the IPC contract or the permission
model — it is binding, not background. `CONTRIBUTING.md` owns the testing policy and the
gates. `CONVENTIONS.md` owns user-facing text and the locale rules.

## Gates

A change is not done until these pass. Run the ones your change can affect, always including
the formatters:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm format:check
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

`pnpm build` and `zvs-studio` clippy need Windows; CI runs
them. In a Linux container they fail on missing GTK (`gdk-3.0`) and WebView2 — verify the
host crates and the renderer instead, and say in the PR what you could not run rather than
reporting a full pass.

`cargo` needs `protoc` (LanceDB). Node is pinned to 26 and the package manager is pnpm; never
run `npm install` here.

## Locale: read `CONVENTIONS.md` before writing a string

One locale, no `t()` shim (PASSPORT §18.6). **Every label, hint, empty state, confirmation and
user-visible error message is Russian; code identifiers, logs, system prompts and developer
communication are English.** Host `AppError` messages that the renderer shows verbatim — the
`HOST_WORDED` sets, and stores that render `error.message` — are user-facing copy and are
Russian too. Tool descriptions and model-facing tool schema field descriptions are English,
even when tool descriptions also appear on the «Инструменты» page.

Tone is neutral and formal. No `мы` about what the app is doing (`Проверка…`, not
`Проверяем…`), no anthropomorphised model (`Обработка запроса`, not `Думает`), no
reassurance, no implementation trivia, no notes about what is still unbuilt, no exclamation
marks or emoji. Counts go through `plural()`; numbers through `toLocaleString("ru-RU")`.
Terminology is fixed — «диалог», «проект», «хранилище», «фрагмент», «инструмент», «коннектор».

Assert against the exported string constant, never against a substring of Russian prose: a
test that greps for `"active turn"` breaks the moment the message is translated.

## Release notes

- For a user-visible change, update `changelogs/MAJOR.MINOR.PATCH.md` for the upcoming
  release. Check `ZVS_APP_VERSION` in `app.env` and the release history first. Never guess
  a version or rewrite an already published release. If the next version is unknown, flag it.
- Use SemVer. Bump major for breaking changes, minor for backward-compatible features,
  patch for backward-compatible fixes. Reset lower components to zero after a bump.
- Before drafting or reviewing any entry, read [the release notes guide](CONVENTIONS.md#release-notes)
  and [the Studio glossary](docs/CHANGELOG_GLOSSARY.md). Match the changed code to a
  module and verify the term and UI label in the release. Clarify unresolved ambiguity
  before writing. Add new terms to the glossary in the same change.
- Start with `# YYYY-MM-DD` (release date). Use only the lowercase headings `## added`,
  `## changed`, `## fixed`, `## removed`, in that order. Omit empty groups.
- Write Russian bullets starting with `- [style] ` for visual changes or `- [func] `
  for changes in behaviour. Merge related changes into one useful entry. Check every
  claim against the release diff. Exclude internal changes, tests, commit IDs and promotion.
- The desktop build embeds these files. Startup copies them to the shared
  `ZVS\AI Studio\changelogs` directory (`AI Studio-Dev` in development).

## Working here

- Keep copy beside what renders it, or in the feature's `*Presentation.ts` / `*Copy.ts` when
  two components share it.
- The renderer maps `AppErrorCode` to copy and never parses error strings (PASSPORT §7).
- Every DTO change touches three places: the Rust type, the Zod schema and a golden fixture
  in `packages/shared/fixtures/`. `cargo test -p zvs-contract` requires byte-equal JSON.
- Read `crates/zvs-qwen-web/README.md` before any work with the Qwen web API (the crate, the
  `qwen_web` adapter, its fixtures). Every change to `zvs-qwen-web` updates that README in the
  same commit, with the new observation date. The same holds for `crates/zvs-zai-web/README.md`
  and the Z.ai web API (`zvs-zai-web`, the `zai_web` adapter, its fixtures).
- Stores take clock and bridge dependencies so they can be tested — use `createFakeBridge()`
  and `createFakeClock()` from `test/helpers/`, not real time or a real Tauri runtime.
- Tests are mandatory for services, the kernel, repositories, the permission model and the
  contract. Test the logic a surface carries, not its markup.
- Playwright was removed as unnecessary by project decision on 2026-11-18. Do not add or
  run Playwright tests or require them as a gate.
- Do not widen scope. Note what you find and leave it; `mcp__ccd_session__spawn_task` or a
  line in the PR is the right place for it.
- Never invent a version — resolve the latest stable and pin it exactly. Never commit
  secrets, tokens or `.env` files.
- One commit per task, `TASK_{N}: <title>`, when working a numbered backlog task; otherwise a
  conventional prefix (`fix:`, `feat:`, `l10n:`) and a body that says why.
