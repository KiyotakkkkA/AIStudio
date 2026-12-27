# ZVS AI Studio — Architecture Passport

**Status:** locked · **Date:** 2026-10-10 · **Doc version:** 2.0

> **Revision 2.0 (2026-10-10): Tauri and a Rust host.** Electron is replaced by Tauri 2, and
> the whole host (services, kernel, repositories, drivers) is rewritten in Rust. See D10. Phase
> M in `/tasks/INDEX.md` (TASK_058 – TASK_076) carried out the move, and it is **complete**
> (2026-10-19): the Electron shell, the TypeScript host, the napi addon, Drizzle and
> `better-sqlite3` are gone. §5 maps every old path to its new home for tasks written before
> the revision. Version 1.1 is in git history.

This is the binding reference for stack and structure. Design mockups for all fifteen
surfaces live in `/design`, kept local and not in the repository (canvas:
`zvs-ai-studio-maket.html`). Anything in this document
marked **Assumption** was not explicitly specified and may be changed cheaply before
bootstrap; anything marked **Locked** was decided and should only change through a new
revision of this file.

---

## 1. What the product is

A local-first desktop studio for building and running AI automations. Fifteen pages on one
navigation rail, two more routed pages (Profile, opened from the rail identity, and Changelog,
opened from the title bar), plus one surface that is not a route:

| Group | Pages |
| --- | --- |
| Workspace | Chat · Workshop · AI Providers |
| Storage | Secrets · Vector Stores · Gallery |
| Extend | Skills · Connections (MCP) · Plugins · Tools · Browser |
| System | Downloads · Settings |
| Logging | Tasks · Runs & Logs |

- **Document viewer** — docks into whatever page is open; never a route of its own (§20).
- **Browser** — real websites in child webviews attached to the studio window, in a persistent
  profile the agent can drive (§21). The rail item is hidden while the browser is disabled.

Guiding constraints: everything runs on the user's machine; no server component; secrets
never leave the device; the host and all heavy work (indexing, OCR, embedding, vector search)
are Rust.

---

## 2. Locked decisions

| # | Decision | Choice | Why | Accepted cost |
| --- | --- | --- | --- | --- |
| D1 | Rust boundary | **In-process host + job sidecar** *(rev. 2.0; was napi-rs addon + sidecar)* | The host is Rust, so `zvs-core` is linked directly: search, embedding and hashing are plain async calls. Long or crash-prone work (PDF parsing, downloads, long jobs) stays in a killable child process with progress and cancellation, which is exactly what the Tasks page promises | A panic in-process must be caught at every core port (`catch_unwind`), and blocking work must go to `spawn_blocking` |
| D2 | SQLite ownership | **Rust host only** *(rev. 2.0; was TypeScript only)* | One writer, one schema owner, one migration runner, in `zvs-host::data`. It still upholds "host reaches data only through Entity Repository" | Hand-written SQL in repositories; no ORM or schema generator |
| D3 | IPC contract | **Hand-rolled typed contract registry; Zod in the renderer, serde mirror in `zvs-contract`, golden fixtures between them** | Full control, plain cloneable payloads that MobX can own outright, validation on both sides | Two definitions of every DTO, kept honest by fixtures both toolchains parse (§6) |
| D4 | Streaming | **One multiplexed event channel** (a Tauri `Channel`) | Token deltas, task progress, step events and log lines share one mechanism; trivially recordable and replayable | A routing layer keyed by `streamId` |
| D5 | Repo layout | **pnpm workspace + Vite + Tauri + cargo workspace** *(rev. 2.0; was electron-vite)* | Enforced package and crate boundaries, fast HMR, one command to build both toolchains | Monorepo orchestration to configure once |
| D6 | Renderer structure | **Atomic for UI, feature modules for domains** | Atomic Design has no answer for where a store or use-case goes; feature modules fill that gap without discarding it | Two organizing axes to teach |
| D7 | Execution | **One shared kernel** | Chat, goals, subagents and background tasks share Run/Step/Event and one Tasks page | The kernel must be general enough on day one |
| D8 | Document viewer | **Right dock that expands to overlay; every kind renders in the renderer, office included (ADR 0003)** | No converter to install or keep alive; read-while-chatting stays possible | Office layout is approximate |
| D9 | Agent browser | **Child webviews attached to the studio window, in their own WebView2 profile, driven over WebView2's CDP; tiered approval** *(rev. 2.0; was `BrowserWindow` + `WebContentsView`)* | No second browser to ship, every action visible live, instant takeover; the user logs into sites once | We own the automation primitives, a logged-in profile raises the stakes on prompt injection, and CDP access is WebView2-only, so automation is Windows-only |
| D10 | Shell and host | **Tauri 2 (WebView2 on Windows); the whole host in Rust; no Node runtime in the shipped app** *(decided 2026-10-10; complete 2026-10-19, TASK_076)* | One language for host and core, so no FFI layer, no Node ABI rebuilds and no JSON hop to reach `zvs-core`. A much smaller install and memory footprint than a bundled Chromium. Capability-scoped IPC instead of a preload convention | A rewrite of ~22k lines of host TypeScript (Phase M). Multi-webview needs Tauri's `unstable` feature. Only WebView2 is verified. Electron APIs are replaced one by one, as listed below |
| D11 | Account-mode providers | **Qwen, Z.ai, OpenAI and GitHub Copilot; the host never solves or forges a vendor's anti-automation challenge** *(ADR 0001, revised by ADR 0002, 0005 and 0007)* | Web families send the requests the user's own signed-in page sends and nothing more, OpenAI and Copilot use the vendor's OAuth; solving a vendor's anti-bot challenge would mean shipping code that defeats its abuse protection | DeepSeek is offered only through its official API (`openai-compatible`) or OpenRouter; existing `deepseek-web` rows are deleted by migration 0002 |
| D12 | Inbound events | **No webhooks; integrations pull through supervised background workers (long polling, IDLE, interval polling)** *(decided 2026-10-28, ADR 0004)* | A desktop app has no public endpoint, and a listener open to the internet is a server product with its own attack surface | Event latency is the poll interval; events arrive only while the app runs |
| D13 | Secrets | **A secret has a name, a value and metadata. Every picker lists every user secret.** *(ADR 0006, revised after scenarios were retired)* | Secret usage is recorded by consumer | Choosing the right secret is the user's job, helped by search |
| D14 | Computer use | **The live Windows desktop driven by a Python sidecar (`uv run --script`) shipped in the bundled `computer-use` skill; generic function tools for every vision-capable provider; per-app grants** *(decided 2026-11-04)* | Screenshots, OS input and UI Automation come from the mature Windows Python stack (mss, Pillow, uiautomation, Win32 `SendInput`) without a native dependency in the host; the same tool set works for every provider that can read images | Needs uv (managed or global); one dialog controls the desktop at a time; Windows-only; providers without image input cannot use it |

**D10, what replaced what.** `BrowserWindow` became a Tauri window with a `studio` webview.
The preloads became capabilities: the studio webview may call only `ipc_call` and
`events_subscribe` (§7, §14). `WebContentsView` became child webviews (§21). The
`persist:browser-work` partition became a dedicated WebView2 user-data directory,
`<state root>/profiles/browser/work`, still called "the work profile". `safeStorage` became Windows
DPAPI (§9). `net.fetch` became one shared `reqwest` client for API traffic. `session.fetch`
for account mode became requests issued *inside* a hidden webview of the work profile, so
cookies never leave it (§12). `webContents.debugger` became WebView2's DevTools Protocol API.
`app.getGPUInfo` became DXGI adapter enumeration. `dialog` became `tauri-plugin-dialog`. Single
instance became `tauri-plugin-single-instance`. `better-sqlite3` and Drizzle became `rusqlite`.
The napi addon became direct linking to `zvs-core`. Playwright UI tests were removed as
unnecessary by project decision on 2026-11-18; Vitest and Rust tests remain the automated
test suites. The native WebView2 integration test retains the `e2e` cargo feature.
electron-builder became the Tauri
bundler (NSIS). Electron user data is **not** migrated: the Tauri build starts fresh.

---

## 3. Stack

### Verified and pinned

| Piece | Version | Note |
| --- | --- | --- |
| Node | 26.x (`engines`: `>=26 <27`) | dev toolchain only (renderer build, Vitest); not shipped |
| pnpm | 12.3.4 | workspace manager |
| Rust / cargo | stable | no toolchain pin (CI uses `stable`), edition 2024; the host, the core and the sidecar |
| `@kiyotakkkka/zvs-uikit-lib` | 8.7.3 | ESM-only; peers `react@^19`, `react-dom@^19`; subpaths `.`, `./chart`, `./code-view`, `./server`, `./styles.css`; brings `clsx`, `tailwind-merge`, `shiki`, `recharts`, `@tanstack/react-virtual` |

### Chosen, pin exact versions at bootstrap

Do not copy version numbers into `package.json` from this table — resolve latest stable at
bootstrap and pin there.

| Layer | Choice |
| --- | --- |
| Shell | Tauri 2 (current stable, `unstable` feature for multi-webview); WebView2 on Windows |
| Build | Vite (renderer, browser-ui, computer-ui, boot and recovery pages), Tauri CLI, cargo, Turborepo |
| Language | Renderer: TypeScript, `strict: true`, `verbatimModuleSyntax`, ESM. Host: Rust, edition 2024, `unsafe_code` denied outside named Win32/COM modules |
| UI | React 19, Tailwind CSS, `@kiyotakkkka/zvs-uikit-lib` |
| State | MobX + `mobx-react-lite` |
| Routing | react-router (hash history) — **Assumption** |
| Validation / DTO | Zod in the renderer and `packages/shared`; serde (+ a `Validate` trait) in `zvs-contract` |
| Data | `rusqlite` (`bundled` SQLite), hand-written repositories, embedded SQL migrations with checksums |
| AI | Hand-written adapter families in the Rust host over one shared `reqwest` client — no vendor SDK |
| Vector | LanceDB (Rust crate) in `zvs-core`, linked in-process |
| Native | tokio (async), `tokio-util` cancellation, a plain Rust binary for the sidecar, the `windows` crate for DPAPI/DXGI/WebView2 COM |
| Test | Vitest (`packages`, renderer), `cargo test` (host, core, sidecar); native WebView2 integration tests |
| Viewer | `pdf.js`, `docx-preview` and `jszip` in the renderer; sidecar text extraction for indexing |
| Browser | Tauri child webviews in a dedicated WebView2 profile + WebView2's DevTools Protocol API (CDP) |
| Package | Tauri bundler, NSIS, per-user install |

---

## 4. The three domains

```
┌──────────── host (Rust, inside the zvs-studio process) ────────────┐
│  zvs-studio: Tauri shell · windows · webviews · CDP · OS ports     │
│      ↓ composition root                                            │
│  zvs-host:  ipc handlers → services → repositories → SQLite        │
│                    ↓                                               │
│              drivers: core · sidecar · ai · mcp · integrations     │
└──────────────────────────────┬─────────────────────────────────────┘
                               │  ipc_call + events Channel (capability-scoped)
┌──────────────────────────────┴─────────────────────────────────────┐
│              renderer (React + MobX, in the `studio` webview)      │
│  pages → features → organisms → molecules → atoms                  │
└────────────────────────────────────────────────────────────────────┘

   packages/shared — Zod DTOs + IPC contract (renderer side)
   crates/zvs-contract — the serde mirror (host side)
   golden fixtures in packages/shared/fixtures bind the two
```

**Rules.** On the TypeScript side, `shared` never imports from `renderer`, and `ui/` never
imports features or stores. This is enforced by ESLint boundary rules and TypeScript project
references. On the Rust side, the crate graph is one-way:
`zvs-studio → zvs-host → { zvs-contract, zvs-core }` and `zvs-jobd → zvs-core`. The vendor
protocol crates (`zvs-qwen-web`, `zvs-zai-web`, `zvs-openai`, `zvs-copilot`) are leaves used by
`zvs-host` (the web ones also by `zvs-studio`).
**`zvs-host` has no Tauri dependency**: anything that needs the shell (dialogs, theme,
webviews, GPU) reaches it through a port trait that `zvs-studio` implements. `zvs-core`
and `zvs-contract` depend on nothing of ours. A violation fails the build, not review.

---

## 5. Repo layout

```
zvs-ai-studio/
├─ apps/
│  └─ studio/                    # the Tauri app
│     ├─ vite.config.ts          # web entries: renderer, browser-ui, computer-ui, boot, recovery
│     ├─ tests/renderer/         # renderer Vitest suites
│     ├─ src/                    # web code only — no host code lives here any more
│     │  ├─ renderer/            # React — see §13
│     │  │  ├─ app/              # bootstrap, bridge, router, providers, theme
│     │  │  ├─ ui/               # atoms · molecules · organisms · templates
│     │  │  ├─ features/         # one folder per domain
│     │  │  ├─ pages/            # one per route, composition only
│     │  │  ├─ viewer/           # document viewer dock — see §20
│     │  │  ├─ hooks/            # shared React hooks
│     │  │  └─ stores/           # root store + cross-cutting stores
│     │  ├─ browser-ui/          # chrome for the browser workspace — see §21
│     │  ├─ computer-ui/         # computer use panel and glow — see §22
│     │  └─ boot/ recovery/      # upgrade progress and failed-migration pages
│     └─ src-tauri/              # crate `zvs-studio`: the shell and composition root
│        ├─ tauri.conf.json      # windows, CSP, isolation pattern, bundle
│        ├─ capabilities/        # what each webview label may invoke
│        ├─ isolation/           # the isolation-pattern page
│        └─ src/
│           ├─ lib.rs            # composition root: builds zvs-host, registers commands
│           ├─ commands.rs       # ipc_call · events_subscribe · browser_* · computer_* — label-checked
│           ├─ browser/          # child webviews, tabs, account gateway, CDP client
│           ├─ window.rs …       # theme, window chrome, picker, toast, computer panel
│           └─ platform/         # OS adapters
│              └─ windows/       #   DXGI · WebView2 COM · shell, audio, clipboard (the `unsafe`)
├─ packages/
│  ├─ shared/                    # Zod DTOs + contract + error codes + event types + fixtures
│  ├─ ipc/                       # renderer client (`call`/`subscribe` → typed client)
│  └─ tsconfig/  eslint-config/  # shared configs
├─ crates/
│  ├─ zvs-core/                  # pure logic: chunking, OCR, embedding, lance, graph
│  ├─ zvs-contract/              # serde mirror of packages/shared
│  ├─ zvs-qwen-web/ zvs-zai-web/ zvs-openai/ zvs-copilot/  # vendor protocols, no I/O
│  ├─ zvs-host/                  # the host — no Tauri dependency — see §8
│  │  ├─ migrations/             # NNNN_name.sql, embedded, checksummed
│  │  ├─ skills/                 # bundled skills
│  │  └─ src/
│  │     ├─ ipc/                 # IpcServer + channel handlers, thin
│  │     ├─ services/            # ALL business logic
│  │     ├─ kernel/              # execution kernel — see §11
│  │     ├─ drivers/             # core, sidecar, ai, mcp
│  │     ├─ integrations/        # mail, telegram, git
│  │     ├─ access/              # the access pipeline — §11, §14
│  │     ├─ data/                # schema rows, repositories, migration runner
│  │     ├─ boot/                # state layout upgrades, run before the database
│  │     ├─ indexing/ downloads/ runtimes/ tools/ documents/
│  │     ├─ skills/ computer/ images/ notes/ terminal/ toolchain/ …
│  │     ├─ browser/             # pure browser policy, lifecycle, automation policy
│  │     └─ platform/            # paths, logger, ids, clock, events, DPAPI, archive, metrics
│  └─ zvs-jobd/                  # sidecar binary, thin wrapper over zvs-core
├─ design/                       # the maket (source of truth for UI)
├─ docs/                         # this file, ADRs
├─ Cargo.toml                    # cargo workspace
├─ pnpm-workspace.yaml
└─ turbo.json
```

`crates/zvs-core` holds the real compute. The host links it directly, and the sidecar is a
thin adapter over it, so a capability can move between in-process and the sidecar without a
rewrite.

### Path map (Electron TS host → Rust), for tasks written before revision 2.0

| Old path (TypeScript, Electron) | New home |
| --- | --- |
| `apps/studio/src/host/main.ts` | `apps/studio/src-tauri/src/lib.rs` (composition root) |
| `host/ipc/*.ts` | `crates/zvs-host/src/ipc/*.rs` |
| `host/services/<Domain>Service.ts`, helpers | `crates/zvs-host/src/services/<domain>.rs` |
| `host/kernel/*` | `crates/zvs-host/src/kernel/*` |
| `host/data/schema`, `repositories`, `migrate.ts` | `crates/zvs-host/src/data/{schema,repositories,migrate}`; SQL in `crates/zvs-host/migrations/` |
| `host/drivers/ai`, `drivers/mcp`, `drivers/sidecar` | `crates/zvs-host/src/drivers/{ai,mcp,sidecar}` |
| `host/drivers/rust` (napi `RustCore`) | `crates/zvs-host/src/drivers/core.rs` (direct `zvs-core` calls) |
| `host/indexing`, `downloads`, `runtimes`, `tools` | `crates/zvs-host/src/{indexing,downloads,runtimes,tools}` |
| `host/browser/policy.ts`, `lifecycle.ts` | `crates/zvs-host/src/browser/` |
| `host/browser/BrowserViewManager.ts`, `sessionGateway.ts` | `apps/studio/src-tauri/src/browser/` |
| `host/platform/{paths,logger,ids,events,eventRecorder,archive,longPath,metrics,device}.ts` | `crates/zvs-host/src/platform/` |
| `host/platform/{windows,windowState,theme,gpu}.ts` | `apps/studio/src-tauri/src/{window,theme}.rs`, `src/platform/windows/dxgi.rs`; ports in `crates/zvs-host/src/platform/` |
| `host/services/CryptoService.ts` backend (`safeStorage`) | `crates/zvs-host/src/platform/dpapi.rs` behind `CryptoBackend` |
| `src/preload/*` | gone; `capabilities/*.json` + `src/renderer/app/tauriBridge.ts` |
| `crates/zvs-napi` | gone |
| `apps/studio/tests/*.test.ts` (host) | `#[cfg(test)]` modules and `crates/zvs-host/tests/` |

---

## 6. `shared` — the DTO layer

**Every** value crossing IPC is a Zod-validated DTO. DTOs are plain JSON-serializable data:
no class instances, no `Date`, no `Map`/`Set`, no functions, no getters. This is not
stylistic — it is what keeps structured-clone happy and lets MobX take full ownership of the
object on the renderer side without proxy-cloning surprises.

Rules:

- Timestamps are epoch milliseconds (`z.number().int()`). Format at the view layer.
- Ids are branded strings: `z.string().uuid().brand<'ProviderId'>()`.
- Money/precision values are strings, never floats.
- Optional means optional; never `null | undefined` both.
- One file per DTO, named `<Thing>Dto`. Type is derived, never hand-written:
  `export type ProviderDto = z.infer<typeof ProviderDto>`.
- DTOs are **not** entities. A DB row shape lives in `zvs-host/src/data/schema`; mapping to a DTO is
  explicit and lives in the service. They will diverge, and that is correct.
- Breaking a DTO means a new channel version (`providers.list@2`), not a silent edit.

### The Rust mirror (`crates/zvs-contract`)

The host is Rust, so every DTO also exists as a serde type with the **same name**.
- `#[serde(rename_all = "camelCase")]` on every struct.
- An optional field is `Option<T>` with `default` and `skip_serializing_if = "Option::is_none"`.
  It is never `null` on the wire.
- Ids are `#[serde(transparent)]` newtypes, and enums carry the same tags.
- Unknown fields are ignored, as Zod strips them.
- Refinements that serde cannot express live in a `Validate` impl.

The two definitions are bound by **golden fixtures** in `packages/shared/fixtures/`. Vitest
parses each one with the Zod schema. `cargo test` deserialises, validates and re-serialises
each one and requires byte-equal JSON. That catches casing, null-versus-absent and tag drift
in CI. The channel list is generated from `contract.ts` into
`packages/shared/contract.channels.json`, which the Rust IPC server must cover exactly. Code
generation in either direction was rejected: the renderer's Zod schemas carry refinements and
Russian messages that do not round-trip.

---

## 7. IPC

### Contract registry

`packages/shared/src/ipc/contract.ts` is the single source of truth for every channel:

```ts
export const contract = defineContract({
  'providers.list':      { input: ProviderListFilter, output: z.array(ProviderSummaryDto) },
  'providers.probe':     { input: ProbeRequest,       output: ProbeResultDto },
  'vectorStores.search': { input: VectorSearchInput,  output: z.array(VectorSearchHitDto) },
  'runs.start':          { input: StartRunInput,      output: RunHandleDto },
  'runs.cancel':         { input: RunIdInput,         output: z.void() },
} as const);

export type Contract = typeof contract;
```

From that one object:

- `packages/ipc` (`src/client.ts`) produces a typed renderer client — `await ipc.call('providers.probe', input)`
  is fully inferred in both directions.
- `zvs-host::ipc::IpcServer` is the host registrar. Handlers are typed by their `zvs-contract`
  input and output, and `finish()` checks the registered set against the generated channel
  list, so a forgotten channel fails a test. Every call enters through one Tauri command,
  `ipc_call(channel, payload)`, which checks that the caller is the `studio` webview and then
  dispatches as `Caller::Studio`. A panicking handler is caught and costs one call.

### Validation policy

Validate on **both** sides. Host-side because the renderer is the less trusted half and a
compromised renderer must not reach services with junk. Renderer-side because a DTO drift
should fail loudly at the boundary rather than corrupt a store. In production builds the
renderer-side parse can be swapped for a type assertion if profiling demands it — that is a
deliberate switch, not a default.

### Error model

Handlers never throw raw errors across IPC. Every failure becomes:

```ts
{ ok: false, error: { code: AppErrorCode, message: string, details?: unknown } }
```

`AppErrorCode` is a shared enum (`PROVIDER_UNREACHABLE`, `SECRET_MISSING`,
`PERMISSION_DENIED`, `RUN_CANCELLED`, …). The renderer maps codes to copy; it never parses
error strings. Stack traces stay on the host and go to the log file.

### The event channel (D4)

One channel carries a discriminated union. Under Tauri it is a `Channel` the renderer hands
to the host once, through `events_subscribe`; the host's `EventBus` writes to it through an
`EventSink` port (the constant `EVENT_CHANNEL` still holds the Electron-era name
`zvs:events`; nothing reads it). Every variant also carries `ts`, and `token` an optional
delta `kind`:

```ts
export const HostEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('token'),    streamId: StreamId, seq: z.number(), delta: z.string() }),
  z.object({ type: z.literal('progress'), streamId: StreamId, seq: z.number(), done: z.number(), total: z.number() }),
  z.object({ type: z.literal('step'),     streamId: StreamId, seq: z.number(), step: StepEventDto }),
  z.object({ type: z.literal('log'),      streamId: StreamId, seq: z.number(), line: LogLineDto }),
  z.object({ type: z.literal('approval'), streamId: StreamId, seq: z.number(), request: ApprovalRequestDto }),
  z.object({ type: z.literal('question'), streamId: StreamId, seq: z.number(), request: QuestionRequestDto }),
  z.object({ type: z.literal('end'),      streamId: StreamId, seq: z.number(), outcome: RunOutcomeDto }),
]);
```

`seq` is monotonic per stream so the renderer can detect gaps. An `EventRouter` in the
renderer dispatches by `streamId` to whichever store registered for it. Because every event
passes one point, recording a session to disk and replaying it into the UI is a few lines —
useful for debugging execution streams.

### Bridge and capabilities

There is no preload. The renderer's bridge, `src/renderer/app/tauriBridge.ts`, implements the
same two functions as before, `call(channel, payload)` and `subscribe(handler)`, over Tauri's
`invoke` and a `Channel`. Nothing else in the renderer talks to Tauri. What the webview can
reach is fixed by its **capability**, not by convention. The `studio` webview may invoke
exactly `ipc_call` and `events_subscribe`, with no core plugin permissions: no filesystem, no
shell, no HTTP. Every command re-checks the caller's webview label. Tauri's isolation pattern
filters messages before they reach the core. Adding a third command is a security decision,
not a convenience.

### IPC caller policy

The studio webview dispatches through the contract as `Caller::Studio`. The browser
chrome and computer panel use dedicated commands and cannot dispatch through the
studio contract. The IPC policy table has one entry per contract channel in
contract order. Each entry records its effect (`read`, `act`, or `loosen`).

Desktop projects its dialog history into SQLite from local JSONL checkpoints.
It reads portable chat overrides from the dialog's `.settings` and tool
restrictions from `metadata/dialog-access.toml`. The restrictions deny tools
before admission. Under `[dialogs.<id>]`, `blocked_tools` wins over
`allowed_model_tools`. Optional `allowed_mcp_servers` (server IDs),
`allowed_folder_grants` (folder roots), `allowed_app_grants` (executable names)
and `browser_origins` (exact web origins) narrow existing access. An omitted
list imposes no extra limit. An empty list permits none of that category.

---

## 8. Host layering

Strict one-way dependency:

```
ipc/  →  services/  →  data/repositories/  →  rusqlite
             ↓
         drivers/  (zvs-core in-process · sidecar · ai adapters · mcp)
         integrations/  (mail · telegram · git)
```

All of this lives in `crates/zvs-host`, which has no Tauri dependency. Shell capabilities
(file dialogs, window theme, webviews and the account gateway, GPU enumeration) are
port traits implemented in `zvs-studio` and handed in by the composition root. DPAPI sits
behind the `CryptoBackend` port inside `zvs-host` itself. Async code is
tokio. Cancellation is a `CancellationToken`, the Rust form of `AbortSignal`. A database lock
is never held across an `.await`.

- **`ipc/`** handlers are thin: parse input, call one service method, map the result to a
  DTO. No branching on business rules, no DB access, no driver calls. If a handler is longer
  than about fifteen lines, logic has leaked into it.
- **`services/`** hold all business and application logic. A service may call repositories,
  drivers and other services. Services are constructed with their dependencies (plain
  constructor injection through the composition root in `apps/studio/src-tauri/src/lib.rs`)
  so they can be unit-tested without Tauri.
- **`repositories/`** are the *only* code that writes SQL. One repository per aggregate,
  exposing intention-revealing methods (`findEnabledByCapability`), never a leaked query
  builder. Repositories return entities; services map entities to DTOs.
- **`drivers/`** wrap everything external behind a trait owned by us. The AI adapters,
  `zvs-core`, the sidecar, an IMAP client: each sits behind a port so it can be faked in tests
  and swapped without touching services.

**Transactions** belong to services, not repositories: a service opens the transaction
(`db.transaction(|tx| …)`) and passes the handle down, so one unit of work can span several
repositories.

---

## 9. Data layer

- `rusqlite` (bundled SQLite) opened in **WAL** mode, `foreign_keys = ON`,
  `busy_timeout = 5000`, `synchronous = NORMAL`. One connection, one writer.
- Windows resolves the vendor base through the Local App Data known folder. Under `ZVS`,
  `AI Studio Desktop` owns the desktop state. `AI Studio` holds skills, package caches, and
  provider credentials. Development roots use the `-Dev` suffix. `ZVS_DATA_DIR` keeps E2E state isolated.
  The Desktop root is split by lifecycle —
  `data`, `assets`, `indexes`, `profiles`, `cache`, `temp`, `logs`, `backups` — and
  `StudioPaths` is the only place that names a folder in it. The tree, the lifecycle rules and
  the migration from the old `%APPDATA%\com.zvs.aistudio` root are in
  [FILES_STRUCTURE.md](FILES_STRUCTURE.md). Files that ship with the program are bundled
  resources and never copied into the state root.
- Database file `data/studio.sqlite` under the state root. Never bundled, never in the app
  directory. Electron's old `userData` is not read: the Tauri build started fresh.
- On-disk formats outside SQLite are versioned schemas recorded in `aistudio.toml` at the state
  root. The boot module (`zvs-host/src/boot`) compares them with the build's `SCHEMAS` before
  the logger, the database or any webview starts, runs the missing steps in order behind a
  progress window, and refuses a root written by a newer build with the recovery window.
  Expected versions are constants of the build, never environment variables. The layout
  2 → 3 step relocates the Desktop root, moves installed skills into the shared root and
  adopts eligible encrypted provider credentials. Desktop initializes the versioned shared
  root through `zvs-host::boot::shared` and keeps dialogs in its state root.
- Paths that record where an installed resource lives (`download.target_path`, `skill.path`)
  are stored relative to their root (`assets:models/x.gguf`, `skills:example`), so moving
  a root rewrites no rows that already use its prefix.
- Row types in `zvs-host/src/data/schema/*.rs`, one module per table.
- Migrations are hand-written SQL in `crates/zvs-host/migrations/NNNN_<name>.sql`, embedded
  with `include_str!`, recorded with a checksum in `__migrations`, and applied **on startup
  before any service is constructed**. `0000_baseline.sql` is the squashed equivalent of the
  Electron-era Drizzle migrations `0000`–`0021`. Editing an applied migration is a hard
  failure. A failed migration blocks boot and shows a recovery window. The app never runs on
  a half-migrated database.
- Backup the DB file before each migration run; keep the last three.
- Explicit data transfer uses the versioned `.dbox` format described in [DBOX.md](DBOX.md).
  `dataTransfer.*` is studio-only; the renderer selects categories and uploads bounded
  chunks, while the Rust host validates, exports and restores through a dedicated service
  and repository. Conversation transfers carry summaries of finished chat runs referenced by
  replies so restored branches retain their shared run identity. Secrets, account sessions,
  grants, model binaries and run execution data are excluded. Import adds fresh entity IDs,
  starts executable configuration disabled and
  journals filesystem publication alongside its SQLite transaction. Version 2 imports
  ordinary dialogs into JSONL. Startup journal recovery runs immediately after database
  preparation, before replaying committed dialog history and constructing services.
- `run_event` is the replay log, kept lean (TASK_045_EXTRA_5). Kernel step events are stored
  without `input` and `output`; `runs.events` puts them back from the `step` row (the output
  only when the event's status is the row's). Tokens reach the renderer one by one, but they
  are stored merged per kind: a merged row is written when another event commits, the kind
  changes, or 250 ms have passed. The row carries the last token's `seq`, so the log has gaps.
  `RunService::record` adds the tail that has not been written yet for a live run. The chat
  batches text deltas at most every 250 ms and records usage with each delta. Chat tool-call
  progress is a `step` event `{ domain: "tool-call", index, call }` with one call. The full
  list is stored one row per call in `message_tool_call (message_id, idx)`: a change rewrites
  only that call, and reading a message assembles the list in order.
- `project` (migration 0052) holds project settings; `memory` references it with
  `ON DELETE CASCADE`. `conversation.project_id` (migration 0053) belongs to the dialog history
  and is restored by a projection rebuild. Each project owns `data/projects/<id>/work/` with
  `files/` and `notes/`; removing the project removes the folder.
- `conversation.archived` (migration 0055) also belongs to the dialog history. The renderer hides
  archived dialogs from the list and search; «Параметры» → «Данные» → «Архив диалогов» restores
  or deletes them. `chat.conversations.archive` refuses a dialog with a running turn and leaves
  `updated_at` unchanged. Starting a turn restores the dialog.
- The Tauri-free dialog history repository uses `history.jsonl` in the owned dialog folder.
  Version 1 records carry the dialog ID and a batch of changes. A newline ends a commit.
  Replay applies complete commits in order and ignores an incomplete final record. One OS file
  lock per dialog serializes writers. SQLite stores a rebuildable projection with the byte
  offset of the last indexed commit. A writer syncs the log before publishing the index
  transaction. The Desktop projection in `studio.sqlite` supports pinned and workspace order,
  message search, activity and cursor-based history. The layout 1 → 2 step converts supported
  SQLite histories, validates them in a staged index, and publishes each JSONL into its existing
  dialog folder. Startup rebuilds the Desktop projection from JSONL. Scoped grants and memory link
  to projected dialog IDs. The message history retains run IDs after audit retention prunes a run.
- One folder per conversation: `data/conversations/<id>/` under the state root, with
  `work/` (the chat folder), `outputs/manifest.json` (created files, recorded by reference,
  never copied) and `snapshots/<runId>/` (`fs.apply` originals). A run without a conversation
  uses its own id as the folder. Removing the conversation removes the folder. Retention
  removes a pruned run's snapshots and manifest entries, but not the files they point to.
  `storage.usage` reports bytes per category, cached until `refresh`. `storage.clearCache`
  empties the Desktop cache and is refused while a run is unfinished. Shared package caches
  follow the shared-root lifecycle.
  `storage.resetChallenge` issues a short random confirmation string; `storage.reset`
  accepts only the current string once. Both channels are studio-only. A successful reset
  writes a durable marker in the state root and asks the shell to restart through normal
  shutdown. Before opening any database, logger or webview on the next launch, the host
  removes all state-root contents, recreates the current layout stamp (to prevent legacy
  reimport), then removes the marker. Failed or interrupted deletion retains the marker
  for retry. Hosts hold a shared OS lock on the state root and reset requires exclusive access.
  The sibling lock file survives reset. A pending reset prevents new hosts from opening the
  state root and resumes after its current users close.

Aggregates: `secret`, `account`, `provider`, `model`, `vector_store`, `vector_source`,
`vector_document`, `graph_edge`, `conversation`, `message`, `project`, `memory`, `run`,
`step`, `skill`, `mcp_server`, `tool`, `access_grant`, `integration_account`, `download`,
`browser_*`, `setting`.

**Secrets at rest**: the secret *value* is encrypted with **Windows DPAPI** (current-user
scope, called through the `windows` crate behind a `CryptoBackend` port; on other platforms
the backend reports itself unavailable until verified). Desktop-private ciphertext is stored in SQLite;
metadata (name, tags, note, rotation date) is plaintext so the Secrets page can list
and search without decrypting. Secrets have no types (D13, ADR 0006): the `type` column is a
host-side kind, `user` for every secret the Secrets page shows and other values for
host-internal credentials (account tokens), which `secrets.*` never lists or touches. Migration 49 removes the visibility column. Decryption happens in a service, only at point of use, and a
decrypted value is never logged, never returned in a DTO, and never crosses IPC.
The shared credential store uses the same OS protection. OpenAI OAuth refresh and revocation
hold an OS lock for the credential while reading and applying provider changes. Existing
OpenAI OAuth ciphertext is reused only after a decrypt-and-encrypt round trip succeeds.
Copilot credentials belong to its vendor client. Browser-backed credentials and browser
sessions belong to Desktop.

---

## 10. Rust boundary (D1)

| Capability | Where | Why |
| --- | --- | --- |
| Vector search / upsert (LanceDB) | **in-process** (`zvs-core`) | Latency matters; called on every chat turn |
| Embedding a short text | **in-process** | Small, fast, bounded |
| Hashing, chunking, tokenizer counts, graph traversal | **in-process** | Pure and quick |
| Corpus indexing / re-index | **host orchestration + sidecar jobs** | Minutes long; needs progress, pause, cancel |
| PDF parsing, OCR input extraction | **sidecar** | The least trustworthy input; native parsing is the likeliest crash |
| Downloads, model file verification / conversion | **sidecar** | Long, IO-bound, killable |

**In-process rules** (they replace the old addon rules). `zvs-core` is reached only through
the `drivers::core` ports (`TextCore`, `VectorCore`, `GraphCore`). Synchronous core work runs
on `spawn_blocking`, so the async host never blocks. Every port method is wrapped in
`catch_unwind`, which turns a panic into `NATIVE_ERROR` and costs one call, not the app.
Cancellation is a `CancellationToken` passed into the core.

**Sidecar protocol.** One long-lived child process, newline-delimited JSON over
stdin/stdout, stderr to the log file. Messages: `job.start`, `job.cancel`, `job.progress`,
`job.done`, `job.error`, `ping`. The host owns the lifecycle: spawn on demand, health-check,
restart with backoff, and hard-kill on cancel. Because the sidecar is a separate process,
"pause"/"cancel" on the Tasks page are real, and a crash costs one job, not the app.

The sidecar ships as a bundled resource next to the main executable and is located through
`platform::paths`.

**Per D2**, neither `zvs-core` nor the sidecar opens SQLite. They return results; the host
persists through repositories.

---

## 11. Execution kernel (D7)

One core in `zvs-host/src/kernel/`, three front-ends.

```rust
#[async_trait]
pub trait NodeDef: Send + Sync {
    type Input: DeserializeOwned + JsonSchema + Validate + Send;  // schema also feeds tool exposure
    type Output: Serialize + JsonSchema + Validate;
    type Prepared: Send + Sync;              // what the node will do: plan, diff, element, window
    fn node_type(&self) -> &str;             // "llm.generate", "vector.search", "mail.send"
    fn permission(&self) -> PermissionRequirement;  // resolved against the tool ceiling — §14
    fn permission_for(&self, input: &Value) -> PermissionRequirement;  // defaults to permission()
    fn side_effect(&self) -> bool;           // decides whether recovery may resume it
    async fn prepare(&self, ctx: &StepContext, input: Self::Input) -> Result<Self::Prepared, AppError>;
    fn access(&self, prepared: &Self::Prepared, base: AccessRequest) -> AccessRequest;
    async fn execute(&self, ctx: &StepContext, admitted: Admitted<Self::Prepared>)
        -> Result<Self::Output, AppError>;
    async fn refused(&self, prepared: Self::Prepared, error: &AppError) {}  // undo what prepare began
}

pub trait PlainNode { /* Input, Output, permission, side_effect, execute(Admitted<Input>) */ }
impl<T: PlainNode> NodeDef for T { /* Prepared = Input, access = base */ }

pub struct StepContext {
    pub run_id: RunId,
    pub cancel: CancellationToken,           // cancellation is cooperative and universal
    pub services: KernelServices,            // narrow, explicit
    link: Arc<dyn StepLink>,                 // events, approvals, questions, nested tool calls
    gate: Option<SharedGate>,                // the access pipeline: screen and admit
}
```

Typed nodes are registered type-erased over `serde_json::Value`. The registry validates input
on the way in and output on the way out.

Core concepts:

- **Run** — one execution of a graph. Has a status, a checkpoint and an event stream.
- **Step** — one node invocation. Persisted with input, output, timing and error.
- **Scheduler** — walks the graph, respects concurrency limits, retries per policy.
- **Checkpoint** — after each step, so a run survives an app restart and can resume.
- **Approval gate** — a node whose permission exceeds its grant suspends the run and emits
  an `approval` event. The Tasks page renders this state.
- **Per-input permission** — admission (graph steps and model tool calls alike) asks
  `permission_for(input)`, so one call of a tool can need a stricter minimum tier than
  another; `fs.apply` asks at least `ask` when its batch deletes a file. The ceiling still
  applies on top, and `off` still denies. A call that touches only the app's own folders
  (`chat:`, `project:`, `skill:<key>/`) returns `PermissionRequirement::AppFolder`, and the permission
  service resolves it to allow unless the tool is disabled or `off`.
- **Prepare, access, execute** (TASK_078) — nodes describe, the kernel decides. Every call,
  graph step or model tool call, runs `screen → prepare → access → admit → execute` in the
  registry: the gate first screens the bare requirement through the floor (a disabled, `off` or
  unlisted tool fails before the node does any work); `prepare` resolves what the call will do
  (the process plan, the combined diff, the browser element, the desktop windows, the letter);
  `access` turns it into an `AccessRequest` (effect, resources, `always_ask`, the prompt the
  person sees) on top of the base request built from `permission_for`; the gate runs the
  pipeline and the person; only then does `execute` receive `Admitted<Prepared>`. `Admitted` is
  made only from a `Clearance`, and a `Clearance` only inside `access/`, so a node cannot run
  without admission. A refused or cancelled admission hands the prepared value back through
  `refused` (the browser and the desktop agent close the action they opened). Nodes with nothing
  to prepare implement `PlainNode`. A node with a side effect must declare its access: a node
  whose `permission()` is `None` and whose `side_effect()` is true is refused at registration;
  steps owned by the kernel itself (`chat.prepare`, `chat.persist`, subagents)
  declare `PermissionRequirement::Kernel`. The step timeout covers `execute` only, not the
  approval.
- **One person step** — `access/person.rs` is the only place an approval is created and
  requested. It builds every approval kind from the request: plain (the gate), `process`,
  `files`, `folder`, `apps`, the desktop action, the browser action and integration kinds such
  as `mail`, with the same fields and key order as before. Resource grants (uncovered folders,
  ungranted apps) are asked before the tool approval; a `files` effect with uncovered folders
  merges both into one `folder` modal with the diff. Folder and app answers stay in their own
  stores: the folder service and the computer agent attach an `Attendant` that records the
  pending request and reads the answer. A grant needed in the middle of `execute` (a folder
  passed to `fs.read`, an app whose window `computer.inspect` meets) goes through the same
  builder (`access::grant`, `StepContext::admit`).
- **Wake-up turn** — a chat turn the host starts when a background process started with
  `notify: true` ends (§14 *Background processes*). It is an ordinary chat run: the same graph,
  tools, approvals, questions, execution policy and run concurrency limits; it only opens with
  a `role: "event"` message instead of a message from the person, and it never widens what the
  turn may do.
- **Question gate** — `StepContext::ask_user` suspends the run on a question to the user,
  counted like an approval: the run is `blocked`, a `question` event carries the request, and
  nothing new is scheduled until `chat.answer` or `chat.skip` resolves it. It has no timeout;
  cancellation ends it. In chat the model reaches it through `chat.ask`, a bridge that is offered
  to every tool-capable turn but is not a registry tool: no admission, no step row, no budget.
- **Concurrent tool calls** — in the chat loop, consecutive side-effect-free calls of one
  round run concurrently; a call with side effects is a barrier and keeps its place. Results
  go back to the model in the original call order. A batch holds up to eight calls,
  at most two per MCP server and one each for the browser and desktop. Failure
  detection normalises JSON object keys and tracks repeated failed sequences.
- **Retained outputs.** A turn can expose `tool.result_page` for truncated results
  and structured MCP data. Each loop owns a separate FIFO (32 results, 4 MiB total)
  and drops it at turn end. Pages are fenced like other tool output. Child loops
  cannot resolve parent references. Offsets count Unicode characters or array rows.
- **What a later turn sees** (`services/chat_carry.rs`, TASK_048_EXTRA_6, DECISION: option a).
  Besides each earlier message's final `content` and selections, every kept assistant answer
  carries (1) its tool calls: name, arguments and the result cut to `RESULT_CAP_TOKENS` =
  2 000 tokens and marked as truncated; a call that did not succeed carries only its status
  (`failed`, `refused`, `denied`, `cancelled`), never its error text; (2) the sources behind every
  `[n]` and `[[n]]` marker in the answer: title, store and location (or URL) and an excerpt of
  up to 300 characters. `[n]` numbers the message's `vector` sources followed by the citations of its
  successful tool calls, as the renderer does; excerpts are read by `VectorSearch::chunks`, not
  by a new search. Uncited passages and reasoning are never carried. Everything carried is
  fenced as untrusted (`<tool_result>`, `<carried_source>`). The sources go as one user message
  before the answer; the calls go as one assistant message with `tool_calls` followed by one
  `tool` message per call id, then the answer. The shape follows the current turn, not the one
  that produced the message: a native adapter offering tools gets that shape (it crosses the
  prepare → generate step in `GenerateMessage.toolCalls` / `toolCallId`); every other turn gets
  it encoded by `DefaultDialect`, the text dialect of the web adapters. Budget: the window keeps
  messages first (`window_chat_history`, unchanged); carried parts then get what is left, at
  most `CARRY_SHARE_PERCENT` = 50 % of the history room. When they do not fit they are shed
  oldest message first, in three passes: results become a one-line stub (the call id keeps
  exactly one result), then whole call records are dropped, then sources. Carried parts never
  push a message out. `chat.stats` reports each part per message (`ChatCarriedPartDto`: `sent`,
  `shortened`, `dropped`), and the «Статистика» view lists reasoning as «Не передаётся».
- **Answer sources** (TASK_084). An assistant message carries one list, `MessageDto.sources`
  (`ChatSourceDto`, one `sources` column), whatever the origin. Each entry is tagged by `kind`
  and keeps that origin's payload unchanged: `vector` is a `ChatCitationDto` (attached-store
  retrieval and the knowledge tools' citation book), `web` is a `WebSourceDto` (vendor web
  search), `note` is a `NoteSourceDto` (a dialog note read in the turn, below). The list is
  ordered by kind (`ChatSourceKind` order), and within a kind by the order
  the origin produced. Inline markers count within their kind: `[n]` is the n-th `vector`
  source (then the tool-call citations, see above), `[[n]]` is the n-th `web` source; the
  vendor's web numbering is therefore never deduplicated or reordered. Each origin writes only
  its own kind through `replace_sources`: the knowledge book replaces `vector` while the loop
  runs, the persist step replaces `web` from the run output. Carry, export, branching and the
  renderer read the list through `vector_sources` / `web_sources` (`sources.ts` in the
  renderer). Adding an origin means a new `ChatSourceDto` variant with its validation, a
  fixture, the producer's `replace_sources` call, and a row kind in `ChatSources`; no new
  column, field or migration. The list holds at most `CHAT_SOURCES_MAX` = 400 entries.
- **Notes** (TASK_085, `zvs-host/src/notes.rs`, `services/chat_notes.rs`). A note is a
  Markdown file `chat:notes/<topic>.md` (physically `conversations/<id>/work/notes/`, a flat
  folder) or, for all dialogs of a project, `project:notes/<topic>.md`
  (`projects/<id>/work/notes/`; nested paths and non-`.md` files are refused for writes) holding knowledge whose
  reconstruction would take substantial work. YAML frontmatter carries `schema_version` (1),
  `id` (UUID), `title` (≤ 200), `created_at`, `updated_at` (UTC, seconds), `context` (≤ 2 000),
  `read_when` (≤ 600), `update_when`, `delete_when` (≤ 2 000 each), then a non-empty body; the
  whole file is ≤ 128 KiB, malformed YAML, duplicate or unknown keys and unknown schema
  versions are refused, nothing is truncated. The model uses the existing file tools — no
  `notes.*` model tools. `fs.apply` validates every planned file in the namespace (through
  `chat:` or the conversation-owned absolute path alike) inside its own transaction (`notes::writes::check_plan`, after planning, before the quota and approval):
  the host assigns `schema_version`, `id` and the dates, keeps `id` and `created_at` on edits
  and renames (a move target inherits the identity of the deleted note with the same id),
  moves `updated_at` only when a field or the body changes, refuses a create whose name
  differs only in case from another note, and fails the whole batch on any invalid note. The
  result lists each written note's canonical path and id. The owned-folder rule makes these
  writes approval-free; `off`, disabled tools and minimum tiers are unchanged. There is no
  cache or index: every listing scans the folder, a missing folder means no notes and is not
  created, and a scan never rewrites a file; an invalid file stays listed with its error and
  is left out of the prompt. A project note must be read in the turn before it is changed, since
  another dialog may have edited it. **Prompt.** With `fs.read` available, the Memory section
  includes one JSON line per valid note (`path`, `title`, `read_when`, `<`/`>` escaped)
  inside `<notes shown total>`, never a body. The directory fits whole entries in path order
  within `NOTES_PROMPT_TOKENS` = 2 000 tokens, split evenly when both folders hold notes. Preview and turn preparation each take one
  snapshot. Changes appear on the next turn. Subagents get no section. **Sources.** A
  successful `fs.read` of a valid note returns `FsReadOutput.notes` (`id`, `title`, path, hash
  of the bytes read); the answering turn's `NotesTurn` keeps them deduplicated by id and hash
  and replaces the message's `note` kind. Directory entries, listings, search hits, writes,
  failed reads and subagent reads never count, and notes are never cited in the answer text.
  **Management.** `notes.listAll` groups every note by its owner for «Параметры» → «Память» →
  «Заметки»; `notes.list`, `notes.read` (by name or id; `NOT_FOUND` renders «Заметка
  удалена»), `notes.save` (with the content hash the editor loaded; a changed file is a
  `CONFLICT`), `notes.rename` and `notes.remove` go through `Services.notes`; list, read and
  remove operate on one owner, a dialog or a project (`NoteOwnerInput`). Deletion is final. Branching copies
  `work/`, so a branch gets its own copies.
- **Projects** (2026-12-27, `services/projects.rs`, `projects.rs`, `services/chat_project.rs`).
  A project groups dialogs and holds what they share: instructions (≤ 16 000 characters),
  knowledge files, notes, project-scope memory, default stores and an optional working folder.
  `project` is a table of `studio.sqlite`; `conversation.project_id` is part of the dialog
  history, has no foreign key and is absent for a dialog outside a project. *Copied once:* a
  dialog created in a project, or moved into one while it has none of its own, receives the
  project's folder and stores; later project edits do not touch it. The exception is a project
  folder that is unreachable or not yet trusted: choosing a folder for the project also rebinds
  the dialogs that still use the old path. *Read live every turn:*
  instructions, files, notes and memory. *Files* live in `data/projects/<id>/work/files/` as
  copies made through the native picker, at most 200, under the quota of a chat folder.
  *Prompt.* The Project section follows Profile: name, description, the instructions (the
  current request and the dialog's own instructions win) and a JSON listing of the files within
  `PROJECT_FILES_TOKENS` = 1 500 tokens, offered only with `fs.read`. A draft dialog previews it
  through `ChatContextInput.projectId`. *Lifecycle.* `projects.move` and `projects.remove`
  refuse a dialog with a running turn. Leaving a project withdraws the grants the project gave
  and unbinds the folder if it is the project's. Removal keeps the dialogs outside any project
  and deletes the project's instructions, files, notes and memory; the working folder on disk is
  never touched. A branch stays in the parent's project. A project has no model, no archive and
  no pin of its own.
- **Memory** (`services/memory.rs`, `services/chat_memory.rs`). A fact is one sentence of at most
  500 characters in one of three scopes: `account` (every dialog, ≤ 100), `project` (every dialog
  of the project, ≤ 100) and `conversation` (one dialog, ≤ 50). Notes hold everything longer. The Memory
  section first gives the rules: decide who needs the information next (scope), then its form (a
  sentence is a fact; a procedure, evidence or a decision with reasons is a note), check for an
  existing fact before saving, and never store secrets. The model calls `memory` with `save`,
  `update`, `move`, `forget` or `list`; refs are `a1`, `p1` and `d1` by scope. The `project`
  scope is offered only inside a project and is the default there; elsewhere the default is
  `account`. The prompt holds `MEMORY_PROMPT_CHARS` = 6 000 characters of facts: each scope is
  guaranteed up to 1 500, the rest goes to conversation, project and account facts in that
  order, and `list` returns the omitted ones. A moved fact keeps its id and merges with an equal
  fact in the target scope. The person manages the same facts through `memory.*`.
- **Message queue** (`services/chat/queue.rs`, 2026-11-02). While a dialog has a running turn
  (or an active goal), a message from the person goes to a per-dialog queue held in host
  memory (`chat.queue.*`, at most `CHAT_QUEUE_MAX` = 10, lost on restart); every change is
  broadcast as a `step` with `domain: "queue"` (`ChatQueueStepDto`) on its own stream, so the
  desktop app shows the queue. When the turn ends `ok`, everything queued
  starts one turn: the messages are stored as separate `user` messages in order and the turn
  answers the last. A cancelled or failed turn keeps the queue unsent. `chat.queue.flush`
  («Отправить все сейчас») sends at once when the dialog is idle; during a turn it marks the
  queue urgent, and the tool loop ends the turn at the next safepoint — after a round of tool
  calls, before the next model request (`LoopHost::yields`). A turn streaming its final answer
  has no safepoint and is not cut. The cut answer keeps its text and tool calls, which reach
  the next turn through the carried parts above (an answer with tool calls but no text is now
  sent too). A goal turn that yields is not settled: the goal stays active and the queued turn
  continues it (`command: goal` on its last message). Adding to the queue while the dialog is
  idle sends at once.

Mapping:

| Front-end | Graph shape |
| --- | --- |
| **Chat** | Fixed short graph: retrieve → generate → persist. Streams tokens as `token` events |
| **Goal** | The chat graph with an open-ended round loop (`services/tool_loop.rs`, TASK_048_EXTRA_3). Ends on `goal.complete` with evidence, a round, token or minute budget (`paused`), the repetition guard or a stop (`stopped`), or a failed turn (`failed`). Progress goes out as `step` events with `domain: "goal"` |
| **Subagent** | A child run (`RunKind::Subagent`, `parentRunId` = the turn) started by `agent.delegate` (`services/chat/subagent.rs`, TASK_048_EXTRA_4). One `subagent.run` node runs the shared tool loop with a narrowed tool set and its own budget, and returns only a report to the parent call. Its tool steps reach the parent's stream as `step` events with `domain: "subagent"` and the child `runId`; its tokens are not streamed. Cancelling the parent cancels every child |

The Tasks page lists runs and exposes their history, cancellation and progress. Migration 48
removes the retired scenario, agentic session and plugin trigger tables after backing up the
database. Historical scenario and agentic run records remain visible and cannot be replayed.

---

## 12. AI layer

### Copilot CLI account provider (2026-10-31)

`copilot` is an account-only adapter. `zvs-copilot` contains credential-free protocol types;
the host owns a framed JSON-RPC stdio client to the installed Copilot CLI. GitHub OAuth is
performed in the system browser by the CLI's own account flow; credentials stay in its
credential store. ZVS stores the account identity and checks it before model discovery and
every turn. Browser cookie clearing does not revoke CLI credentials. Unlinking preserves
the CLI login. No vendor SDK or Node runtime is bundled in the app.

Copilot sessions have no built-in tools, hooks, skills, plugins, configuration discovery,
custom instructions or remote steering. Only the host transcript is supplied. Model tool
calls use the existing injected dialect and kernel permission gates. Children are terminated
on completion, stream drop, cancellation or failure. Model/effort availability comes from
the live CLI catalog. See `crates/zvs-copilot/README.md` for protocol observations.

The AI layer lives in the **host** only (`zvs-host/src/drivers/ai/`). The renderer has no
vendor code, no API keys and no session cookies. There is no vendor SDK. HTTP adapters are
hand-written over one `Transport` seam; CLI adapters use host-owned stdio clients. API traffic
shares one `reqwest` client that uses
the OS root store (`rustls-tls-native-roots`) and the system proxy, which is what `net.fetch`
gave us under Electron.

### Two independent axes (decided 2026-09-10)

A connection to a vendor is described by two orthogonal choices, and the code must never
collapse them into one enum:

| Axis | Values | What it decides |
| --- | --- | --- |
| **Adapter family** — `provider.adapter` | `openai`, `copilot`, `qwen-web`, `zai-web`, `openai-compatible`, `anthropic`, `local` | The wire shape: request/response mapping, model-list endpoint, streaming format |
| **Auth mode** — `provider.auth_mode` | `api`, `account` | How a request is credentialed and which HTTP stack carries it |

The connection form exposes the adapter family. Ollama, OpenRouter, Mistral, LM Studio and
vLLM share the OpenAI-compatible adapter and use their own base URLs and secrets. Migration 49
moves saved native Ollama URLs to `/v1`. The Anthropic family uses the Messages API and Models
API with `x-api-key`, including on compatible gateways. Official Anthropic requests can use
short-lived prompt caching for repeatable contexts. A vendor whose wire
format is its own — Qwen — gets its own family. **Adding a vendor that speaks a
known dialect must be a row, not a file.**

- **`api` mode** — base URL plus a `secret` reference. `SecretService.resolve()` at point of
  use, `Authorization` header, ordinary host fetch. This is the classic path.
- **`account` mode** — no API key exists. OpenAI uses OAuth and Copilot an installed CLI (see
  *Accounts*). For the web families, Qwen and Z.ai, the user signs into the vendor's own web app inside
  the integrated browser (§21). The host then issues requests **from inside the work
  profile** (decided 2026-10-10). An *account gateway* keeps one hidden webview per vendor
  origin in that profile, showing the vendor's own app. Each request
  is a `fetch()` or XHR run in that page over WebView2's DevTools Protocol. The status, headers and
  body stream back through a `Runtime.addBinding` function that exists only in that hidden
  page. The vendor's cookies ride along exactly as they do in the browser tab, because it *is*
  the browser. No Tauri capability is granted to any remote origin. Where the vendor also
  requires a bearer token (Qwen does), it is captured from the vendor page's own requests
  (WebView2 `WebResourceRequested`, only when the tab's origin matches the request origin) and
  stored through `SecretService` like any other credential: encrypted at rest, never in a
  DTO, never in the renderer. **Cookies are never copied out of the profile**. Reading them
  into a Rust HTTP client was considered and rejected. A challenge is answered only by the
  vendor's own SDK in the vendor's page, or by the person when it shows a puzzle: this is how
  Qwen's verification and the captcha token of each Z.ai completion work. The host never solves
  or forges one, which is why DeepSeek, whose web API needs a computed proof of work, is
  API-only (D11, `docs/adr/0007-account-families-beyond-qwen.md`).

### Structure

- `drivers/ai/ports.rs` — our ports: `TextGenerationDriver`, `EmbeddingDriver`, `ImageDriver`.
  Services depend on these, never on a vendor's wire format.
- `drivers/ai/transport/` — `Transport` is the seam between the two auth modes: `ApiTransport`
  (over `reqwest`) and `AccountTransport` (over the `SessionGateway` port, which the account
  gateway in `zvs-studio` implements) both expose one `request()`/`stream()` shape. **An adapter never
  learns which mode it is running under**, which is why an adapter family can be offered over
  either.
- `drivers/ai/adapters/` — one file per adapter family, each declaring an
  `AdapterCapabilities` descriptor (supports streaming? live model list? honours `topK`?
  requires an account?) so services and UI degrade honestly instead of guessing.
- `drivers/ai/identity/` — per-family identity probes for `account` mode: a small mapper from
  the vendor's "current user" endpoint onto our `AccountIdentity`
  (`chat.qwen.ai/api/v1/auths/`, `chat.z.ai/api/v1/auths/`).
- A **provider registry** maps a `provider` row to a configured driver: pick the adapter
  family, build the transport for the auth mode, cache the client per provider id, invalidate
  on provider, secret or account change. **Never cache a resolved plaintext credential.**
  The three capability tabs on the AI Providers page remain three filters over one table.
- **Test connection** hits the provider's model-list endpoint (or, in `account` mode, first
  the identity endpoint), persists the discovered models and returns latency — the same call
  the Providers page shows and the health check reuses. Its outcome is a union, not a
  boolean, and it includes `account-not-linked` and `session-expired`.
- Streaming: the vendor stream is consumed on the host and re-emitted as `token` events on the
  one event channel (D4). The renderer never sees a vendor payload.

### Vision input (2026-11-04)

Studio's file picker, composer file drops, and composer clipboard pastes use the studio-only
attachment import. A paste of non-text clipboard content reads only files and images through
the native Studio picker port. Screenshot bytes stay on the host and use the same image limits.
The host identifies files through the document viewer's format detection and applies the
viewer's path checks. Non-images are copied into the dialog's attachments folder. Messages
store references for the viewer, and the host inserts one `Attachment: <absolute path>` line
per file in the model request. Ordinary files share the dialog's storage quota and have no
per-message count cap.

Image attachments use a reusable host loading stage, `zvs-host::images::ImageLoader`.
Attachment import accepts up to five PNG/JPEG/GIF/WebP images per message for an image-capable
provider and reports rejected images to the composer. It copies accepted images into the conversation's attachments
folder; IPC and persisted run inputs carry opaque metadata references, never image bytes or
vendor URLs. Message history persists references, and context windowing precedes integrity
checks and pixel loading on blocking tasks. Only Qwen and Z.ai receive pixels. Switching to
another provider preserves local draft and history references but sends textual references
without image bytes, and rebuilds the offered schemas and prompt without image-viewing options.
`fs.read` accepts `viewImage: true` per path entry for supported providers; paths pass the existing
folder checks before immutable copies are imported. The host overwrites the hidden provider
capability, so a model cannot enable it itself. Tool results carry references, not pixels;
Chat loads them for a user-role message after the batch of tool results and
show previews inside the expandable tool card.

Vendor protocol crates build upload metadata without I/O. Z.ai multipart uploads use the
existing account gateway and its page-owned credentials. Qwen obtains temporary OSS grants
through that gateway, then uploads pixels through the host transport's `put_object` seam.
Object-storage PUTs use one dedicated shared HTTP client with the native root store and system
proxy, redirects disabled, no cookie jar and only temporary OSS authorization. This isolated
client is an exception to the ordinary API client above: an API bearer must never reach the
object-storage origin. The upload extension was reference-reviewed on 2026-11-03; live-client
verification remains pending, as recorded in both provider READMEs. Image generation stays
independent of vision input. See `crates/zvs-host/src/images/README.md` for the reusable stages.

### Accounts

OpenAI's `openai` account family uses the public ChatGPT-plan OAuth flow instead of browser
cookies. Credentials remain in encrypted secrets; multiple issued-client/subject registrations
are independent. Its provider setting selects direct Responses or Codex app-server with the
same OAuth grant. The context meter reads `providers.usage`, showing reported windows or an
explicit unavailable state. See [ADR 0005](adr/0005-openai-chatgpt-plan-oauth.md).

The `copilot` family runs an installed GitHub Copilot CLI and reuses its OAuth identity. The CLI
keeps its credentials; ZVS stores only the identity (`crates/zvs-copilot/README.md`).

An `account` row is an identity linked from the browser session: external id, masked email,
display name, avatar, optional bearer-token secret ref, expiry, status, profile (the column
keeps its Electron-era name, `partition`). Its
lifecycle is link → healthy → `needs-relink`. An expired session is a **distinct state** from
a bad API key. Browser sign-in returns to its origin (Providers or Chat). A Qwen or Z.ai
session expiry during chat generation opens the same sign-in flow once per turn. The host
keeps the turn alive and retries just the interrupted round after confirming the original
account, provided no delta has been received for that round. Other providers require explicit sign-in.
The schema permits several accounts per vendor; one browser profile means one live
session per vendor for now.

---

## 13. Renderer

React 19 + MobX. **One component per `.tsx`**, file named for the component, default
export. Entry points and files that group small related pieces use named exports.

### Two axes (D6)

- **`ui/`** — presentational only, domain-free, no store imports, props in / events out.
  `atoms/` (mostly re-exported or thinly wrapped kit components) → `molecules/` →
  `organisms/` → `templates/` (page skeletons: the nav rail, the three-column shell).
- **`features/<domain>/`** — everything that knows about a domain: its store, its view-models,
  its domain-aware organisms, its IPC calls. Example: `features/providers/` holds
  `ProviderStore.ts`, `ProviderFormVm.ts`, `ConnectionCard.tsx`, `ModelGrid.tsx`.
- **`pages/`** — one per route, composition only: pick a template, mount feature organisms,
  wire nothing else.

A component in `ui/` that imports a store is a bug. A component in `features/` that would be
useful to another domain moves down into `ui/`.

### MobX rules

- A **root store** is created once at bootstrap and provided by context; features get their
  store from a typed hook. No singletons imported directly — it breaks tests and HMR.
- Stores hold DTOs (plain objects) in observables. Because DTOs are plain and cloneable, no
  proxy-identity problems and no serialization tricks. `makeAutoObservable` in the
  constructor.
- All mutation happens in actions; async work uses `runInAction` at each await boundary.
- Derived UI state is `computed`, never duplicated state.
- Components are wrapped in `observer` and stay dumb: read from the store, call an action.
- A store subscribes to a `streamId` on start and unsubscribes on dispose — no leaked
  listeners.

### Styling

Tailwind, with the palette exposed as CSS custom properties exactly as the maket names them:
`--color-main-50` … `--color-main-950`, `--color-accent-light|medium|dark`, plus
`--color-ok|warn|error`. The kit's `styles.css` is imported once at app root. Light and dark
themes ship, following the system by default, with selectable palettes per mode; a theme is a
token swap.

---

## 14. Security

- Renderer in a Tauri webview with no Node and no direct OS access. Strict CSP set in
  `tauri.conf.json` (no `unsafe-inline`, no `unsafe-eval`), the isolation pattern on, no
  remote code, navigation and new windows denied.
- IPC surface is capability-scoped (§7). The `studio` webview gets two commands, the browser
  chrome two, the computer-use panel and glow windows three between them (§22), and site and
  account-gateway webviews **none**: no capability ever lists a remote URL. Every command
  checks the caller's webview label.
- Secrets: encrypted at rest via DPAPI, decrypted only inside a host service, zeroised after
  use, never in a DTO, never logged, never in the renderer.
- `unsafe` Rust exists only in named modules that opt in with `allow(unsafe_code)`: the
  Win32/COM and WebView2 glue under `src-tauri/src/platform/windows/`, the host's
  `platform/dpapi.rs` and `platform/console_text.rs`, the shell's build script and its `e2e`
  module. `zvs-core` forbids it outright.
- No debugging surface in shipped builds. WebView2's remote-debugging port exists only in
  builds with the `e2e` cargo feature. Release builds clear `WEBVIEW2_*` environment
  overrides before the first webview is created.
- **Tool permission ceiling** — as the maket states: a tool is registered once (built-in, MCP,
  or granted by a connected integration) and given `auto | ask | off` on the Tools page. The kernel enforces it at step
  admission; the UI only reflects it.
- **Chat tool set** (`zvs-host/src/services/chat_tools.rs`, 2026-10-27). A chat has no tool
  picker: the Tools and Connections pages are the only switches. `plan_tools` offers every
  model tool the registry allows (available, enabled, tier not `off`), with three conditions.
  An MCP tool is offered only while its server is connected and signed in: `McpServers::usable`
  is a live client, status `connected`, enabled, and no pending sign-in; a call whose token
  cannot be refreshed marks the server as needing a sign-in. The `instructions` a server
  publishes go into the system prompt fenced as `<mcp_server_instructions server tools>` under a
  heading that marks them as third-party data about that server's own tools, never able to
  override system or user instructions (2026-11-05). Knowledge tools need an
  attached store and a retrieval mode other than `auto`, and memory tools need the memory
  switches. The `browser.*` tools are offered only after a user message carries the
  `/browser-use` command (`ChatCommand`, listed by `chat.commands`). The command then holds for
  the rest of the dialog, and the bundled `browser-use` skill's instructions go into the
  system prompt. A message carries any number of commands (`commands: ChatCommand[]`) and of
  **plugins** (`plugins`, integration account ids; TASK_050). Integration tools are offered only
  for accounts attached as plugins by some user message of the dialog, as fixed tools with source
  `command`; each attached account adds its provider's English `instructions()`, its label and
  name and the wire names of its offered tools to the system prompt. The composer attaches them
  through `/`: commands, then one entry per plugin kind with an enabled account (`/mail`,
  `/github`, `/gitlab`, `/telegram`), and a kind with several accounts opens a sub-list of them.
  The chips clear after each message. Pages can carry prompt injection, so the browser is never reachable by
  search. Core tools (`fs.*`, `shell.*`, `skill.load`) always go out with their
  schemas. Attached plugin schemas count toward the discovery allowance but stay fixed.
  The allowance is one eighth of the model input window after reserving output, clamped
  to 256–2000 estimated tokens. When the remaining schemas exceed the unused allowance, those
  tools are **deferred**: the system prompt lists each by name and first line, and
  `tool.search` (`names` or `query`, at most five matches, refunded against the call budget)
  loads them from the next round. A deferred tool called by name runs and loads too. Loaded
  tools are recorded in the search call's `meta.loaded` and stay offered for the rest of the
  dialog, appended after the core tools so the cached prompt prefix holds. Folder grants,
  tiers, approvals and browser grants are unchanged; deciding *what is offered* is the only
  part this replaced.
- **Tool-call titles**. Collapsed calls show a short tool title. The chat loop records the
  offered title, including registered plugin titles. The renderer uses its built-in titles
  where available, and the tool key when a title is unavailable. Shell calls also show their
  required `reason`. Expanded calls show the tool key and full arguments.
- **Argument repair** (`services/tool_arguments.rs::repair`, 2026-11-05). Before admission, the
  chat and subagent loops decode a
  string argument as JSON only where the tool's schema does not accept a string and the
  decoded boolean, number, array or object has an accepted type. Integer fields accept only
  JSON integer literals that fit in the numeric representation. It walks `properties`,
  `items`, `prefixItems`, `allOf` and the one fitting
  `anyOf`/`oneOf` branch (by type, then by tag). Arguments sent as one JSON string holding an
  object are unwrapped. The repaired value is what the call record stores and the node
  validates; anything else is left as is and fails validation with the usual feedback.
- **Goals** (`/goal`, `zvs-host/src/services/chat_goal.rs`, TASK_048_EXTRA_3, 2026-11-01). A
  user message with `ChatCommand::Goal` starts a goal: `ConversationDto.goal` holds its text,
  status (`active | paused | done | stopped | failed`), reason, budget and usage. The turn runs
  the same tool set, folder, grants, approvals, questions and execution policy as any other,
  plus three bridges that, like `chat.ask`, are not registry tools and need no admission:
  `goal.plan` (`update_plan { steps }`) and `goal.step` (`complete_step { summary }`), implemented in
  `services/chat_plan.rs`, and `goal.complete { summary, evidence }`;
  empty evidence is refused and the goal goes on. The plan lives in `ChatGoalDto.plan`, travels
  with every `goal` step, is shown in the «План» section of the context panel and goes back to
  the model on continuation; endless revisions stop the goal like repeated calls. `chat.context`
  lists the three tools (source `command`) when `/goal` is chosen or a goal is active. The
  per-call budget does not apply: the loop (`ToolLoop` with `LoopBudget::Open` and the
  `GoalHook` round hook) stops on completion, on the round, token or minute budget
  (`chat.goal.maxRounds`, `maxTokens`, `maxMinutes`; defaults 40, 400 000 and 30), or when
  `LoopGuard` sees the same calls three rounds running. Older tool results are dropped from
  the model context when it would overflow. The goal is saved after every round, and on start
  an `active` goal from before a restart reads as `paused` (`restart`); it is never resumed by
  itself. While a goal is active, `chat.send` to its dialog is refused with `Conflict`;
  `chat.goal.stop` cancels the turn and `chat.goal.continue` renews the budget above the usage
  and starts a new turn.
- **Subagents** (`agent.delegate`, `zvs-host/src/services/chat/subagent.rs`, TASK_048_EXTRA_4,
  2026-11-01). A chat turn may hand a self-contained task to a child run of kind `subagent`
  (`parentRunId` = the turn, `subjectId` = the dialog). The delegate call is not a catalogue
  tool (2026-11-05): like `chat.memory` it is offered automatically while the subagent
  preference is on, with offered source `subagent`, and is absent from «Инструменты»; the
  catalogue row of older installations is retired (`RETIRED_BUILTINS`). It is handled like
  `chat.ask`: it needs no approval of its own, because every call the child makes is admitted
  separately.
  - *Ceiling.* `explore` offers `fs.list`, `fs.read`, `fs.search`, the knowledge and memory
    tools the parent was offered, and `tool.search` over the parent's read-only deferred
    tools; `general` offers the parent turn's tool set. Both drop `browser.*`, `computer.*`,
    `chat.ask`, `agent.delegate` (depth stays at 1) and the goal bridges. The child set is
    always a subset of the parent's, and the child graph's `allowedTools` holds exactly those keys, so
    admission refuses anything else; tiers are the same global tiers, so a child is never
    above its parent and anything `off` does not exist for it. A child never asks the user;
    it reports what it could not resolve. Optional `allowedTools`, `allowedMcpServers`,
    `maxCalls`, `maxTokens` and `maxMinutes` can only narrow the preset and budget.
  - *Policy and judge.* The same global execution mode applies. Judge calls are counted
    against the root run (`ExecPolicyService` walks `parentRunId`), so subagents cannot
    multiply `JUDGE_CALLS_PER_RUN`. Audit is per call, as for any admitted call.
  - *Approvals.* A child's approval is created on the child run and re-emitted on the
    parent's stream with the dialog's `conversationId` and `subagent: { runId, label }`. It
    reaches the same desktop surfaces (titled «Субагент: …»);
    answers go to the child run id, and the first answer wins.
  - *Folders.* The child uses the dialog's working folder and its stored `always` and
    `conversation` grants; a once-grant lives in the parent's own `FolderCall` and is never
    inherited, so the child asks again. `chat:` paths are shared with the parent.
  - *Budget.* Tool calls, tokens and minutes per child (`subagents.budget.toolCalls`,
    `tokens`, `minutes`; defaults 20, 200 000 and 10). When one runs out the child is told to
    write its report and the report is marked partial.
  - *Report.* Capped at `TOOL_RESULT_MAX_CHARS` and fenced as untrusted data in
    `<subagent-report preset status partial>`; meta `{ runId, preset, model, modelSource,
    toolCalls, tokens, status, partial }` (plus the report and compact steps for display).
    Child tokens are added to the parent turn's usage.
  - *Concurrency.* Consecutive `explore` delegates run concurrently, at most N at a time
    (preference `concurrency`, 1–4); `general` delegates are barriers and always run alone.
    A child on an account-mode provider (`auth_mode = account`) takes every slot, so account
    children run one at a time and the request pattern stays close to the person's own page
    (D11).
  - *Preferences.* `SubagentPreferencesDto { enabled, models, concurrency }` lives under the
    reserved setting key `subagents` (refused by `settings.set`) and is reached only through
    `subagents.get` and `subagents.set`, like the judge. `set` refuses a model whose provider
    is disabled or lacks Text, that is unavailable, or that cannot call tools; `get` drops
    models that have disappeared and stores the result. `enabled: false` removes
    `agent.delegate` from the offered tools.
  - *Model order.* The first listed model that is usable now (`modelSource: preferred`);
    otherwise the dialog's model (`modelSource: dialog`). Account-mode models are allowed and
    always serialise.
- **Compaction and recaps** (`zvs-host/src/services/chat/compact.rs`). A dialog's earlier
  messages can be replaced, for the model only, by one summary.
  - *Preferences.* `AssistantPreferencesDto { autoCompact, recaps, summarizerModels }` lives
    under the reserved setting key `assistant` (refused by `settings.set`) and is reached
    through `assistant.get` and `assistant.set`, from the studio. Both
    switches default to on. The summarizer is the first usable model of the list (no tool
    support needed), then the dialog's model; a model that fails is skipped for the next one.
  - *Storage.* `chat_compaction` rows (migration 0044) name a boundary message; the messages
    themselves are never changed or deleted. The newest compaction whose boundary still exists
    wins: the model receives `SUMMARY_HEADING` with the summary as one user message, then the
    messages after the boundary. Deleting the boundary (truncate) cascades the row; a branch
    copies the rows whose boundary it copies. `chat.compactions.undo` removes only the newest.
  - *All or nothing.* `chat.compact` refuses a dialog that is busy, runs a goal, or is too
    short (fewer than two new messages or under 200 tokens), then runs one `chat.compact` node
    as a `job` run with the dialog as subject; `require_idle` treats it as a turn. The summary
    is written in one transaction only after it passed every check: not cut off by the output
    limit, not empty, at most `COMPACT_SUMMARY_MAX` characters, smaller than what it replaces,
    and the boundary and the previous compaction unchanged. Cancelling, an error or a failed
    check stores nothing. Long histories are summarised in chunks that fit the summarizer's
    window, each chunk folding the previous summary in.
  - *Automatic.* Before a turn, when system prompt, history and request exceed
    `AUTO_COMPACT_PERCENT` (80) of the window minus the reserved output, the prepare step
    compacts everything before the request (`trigger: auto`). Between tool-loop rounds the
    same threshold summarises the earlier messages of the request in memory, keeping the
    request and the latest round. A summary of an immutable prefix may run alongside
    the first tool batch. Both finish before the next model request.
    A failed automatic compaction is logged and the turn falls
    back to trimming. Both emit `ChatCompactionStepDto` (`started`, `finished`, `failed`).
  - *Recaps.* After a turn ends `ok`, a turn with tool calls (or a goal turn) starts a
    `chat.recap` `job` run that writes `MessageDto.recap` (Russian, at most `RECAP_MAX`) and
    emits `ChatRecapStepDto`. Recaps are display only and never sent to the model.
- Sidecar runs with the app's privileges but no elevated rights; workspace roots are an
  explicit allow-list checked host-side, not in Rust.
- **Folder access** (`zvs-host/src/workspace/`, TASK_036_EXTRA_1). A chat may bind one
  *working folder*; it starts with none, and binding or unbinding is refused while a turn runs.
  Relative paths resolve against it, and its path goes into the system prompt each turn, with
  a note when it changed since the previous turn. Every other folder is reached through a
  grant: `always` (stored, any chat), `conversation` (stored, deleted with the chat) or a
  once-grant held in memory for one tool call. A grant covers the folder and all its
  subfolders; coverage compares canonical paths (junctions and symlinks resolved, `\\?\`
  stripped) case-insensitively on component boundaries. The grant unit is the nearest parent:
  a file asks for its folder, a listing for the folder itself, a missing path for its deepest
  existing ancestor plus the folders that will be created. `ensure_access` raises **one**
  `kind: "folder"` approval per call for all uncovered folders, answered «Один раз», «В этом
  диалоге», «Всегда» or «Запретить»; a timeout or a closed modal denies and the call fails
  with `PermissionDenied`. Binding an uncovered folder asks with the two stored scopes only.
  Revoking a grant in «Взаимодействие с ассистентом → Разрешения рабочих папок» keeps bindings;
  the chat then reports `workingFolderAccess: "missing"`.
  A bound path that is not a local directory reports `"unreachable"`, whatever its grants are;
  network paths are never probed. The host refuses to start a turn in such a dialog with
  `Conflict`, and the renderer replaces the composer with a prompt to choose or disconnect the
  folder. Access is recomputed on every read, and the renderer rereads it on window focus.
  A dialog that receives a project's folder also receives a `conversation` grant with
  `granted_by = project`, because the person chose that folder for the project's dialogs. It is
  never an `always` grant, forbidden folders stay refused, and it is withdrawn when the dialog
  leaves the project. A folder that came from an imported archive gives no grant until the
  person chooses it (`project.folder_trusted`, migration 0054).
- **One grant store** (TASK_082). Stored grants of every kind live in `access_grant`
  (`resource_kind` `folder | site | app | tool`, `resource`, `action`, `decision`
  `allow | ask | block`, `scope` `conversation | always`, `owner`, `granted_by`
  `user | project | cli-confirmed` or the registry's own value for tool tiers, `granted_at`, `used_at`,
  `detail`). Migration 0043 copied `folder_grant`, `app_grant`, `browser_site_rule` and
  `tool_permission` into it and dropped them. A `conversation` grant references its dialog with
  `ON DELETE CASCADE`, so deleting a dialog removes its grants in the same transaction.
  `access::AccessGrants` answers `covers`, `grant`, `revoke` and `list`, and holds the in-memory
  grants of a run (`hold`, `held`, `release`); the gatekeeper drops a folder or app resource
  that it covers before asking (`uncovered`). The folder, app, site and tier repositories are
  views over the table, so `folders.*`, `browserSites.*`, `computer.grants` and
  `computer.revoke` keep their DTOs. Every approval uses one scope vocabulary, «Один раз», «В этом диалоге», «Всегда»
  (`features/access/accessCopy.ts`).
- **Permission views.** Folder, site, app and action permissions are managed in their respective
  settings subpages. The «Инструменты» page edits tool settings and shows effective tiers by
  scope in the popover attached to each tool row. The permission button cycles through tiers
  without opening the popover. The summary reads the tool tier rows from `access.list`, whose
  `AccessListDto` also includes the mode, judge, folder, site and app grants and user rules.
- **Forbidden folders** are refused outright, with no request, both as targets and as
  working folders: drive roots, `%WINDIR%`, `Program Files`, `Program Files (x86)`,
  `%ProgramData%`, the bare user profile root (its subfolders are allowed), every app folder
  (data, cache, logs, downloads, the browser work profile), network (UNC) paths and removable
  media, and any grant that would contain one of them.
- **File tools** (`zvs-host/src/files/`, TASK_036_EXTRA_2) are offered in every chat whose
  model can call tools: `fs.list`, `fs.read`, `fs.search` (`auto`, side-effect free, output
  fenced) and `fs.apply` (`ask` by default). Each resolves its paths through `FolderAccessService`
  and acts on the canonical path, never the model's spelling. Three virtual roots
  (`files/roots.rs`, TASK_045_EXTRA_1) bypass folder access: `chat:` is the conversation's
  file folder (below), `project:` the folder of the dialog's own project, read-only except
  `project:notes/` and refused as a `shell.run` cwd, and `skill:<key>/` a usable skill's folder, read-only — `fs.apply` and a
  `shell.run` cwd refuse it. Every segment under a root is checked (no `..`, hidden, drive or
  reserved names) and the resolved path must stay inside the root. `chat:` changes skip the
  read-before-write rule and the diff approval; a batch that mixes roots and real paths is
  approved as one diff. `.gitignore` is honoured by
  listings and search; links are not followed. `fs.apply` takes 1–32 changes (`write`, `edit`,
  `move`, `delete`, ≤ 1 MiB of text), plans them in memory over the disk, refuses the whole
  batch on any forbidden or escaping path, on a binary or non-UTF-8 target, or on a file this
  run did not read with `fs.read` or that changed since (a run-scoped read ledger of content
  hashes). It snapshots the originals to `conversations/<id>/snapshots/<runId>/<batch>/` with a
  `manifest.json`, writes each file through a temp file renamed over the target, and restores
  everything already written if any write fails. NTFS has no cross-file transaction: this is
  all-or-nothing by rollback, not atomic. Line endings and a BOM are kept.
  **Conversation-owned paths** (2026-11-04). Absolute paths anywhere inside
  `conversations/<owner>/` have the same app-owned access as `chat:` for that conversation,
  and absolute paths inside the folder of its project follow the `project:` rules. All file
  tools can read, list, search, create and change files in `work`, `attachments`, `outputs`
  and `snapshots` without a folder grant or diff confirmation.
  `VirtualRoots::locate` is shared by file tools and process cwd resolution; it normalizes
  extended Windows prefixes, canonicalizes existing ancestors, and checks component boundaries
  case-insensitively. Missing paths stay under the owner; junctions and symlinks resolving
  outside the owner are refused. Other conversations and the parent app-data directory stay
  forbidden. Disabled tools and `off` still deny, explicit minimum tiers still apply, and
  shell runs still need process approval. Image imports and screenshot copies share the
  conversation quota.
- **Process tools** (`zvs-host/src/commands/`, TASK_036_EXTRA_3) are offered alongside the
  file tools: `shell.run`
  (an argument vector, never a shell string; `argv[0]` resolved through the connected toolchain
  folders first, then `PATH`; cwd is the working folder or a `cwd` that goes through
  `ensure_access`, and with neither the call is refused; `argv[0] = skill:<key>/scripts/<file>`
  runs a skill script through uv (`.py`) or Node.js (`.js`, `.mjs`, `.cjs`) with
  `ZVS_SKILL_DIR`, in `chat:` by default). The tool is destructive with a minimum
  tier of `ask` through `permission_for`, so `auto` still asks and `off` denies; it raises one
  `kind: "process"` approval showing the program, the cwd and argv.
  The desktop host snapshots `app.sandbox` during preparation: `read-only` (default),
  `workspace-write`, or `native`. Existing `true` and `false` settings retain their meaning.
  The Windows MXC worker runs foreground, background and skill commands with no network,
  a read-only project cwd and write access to scratch and conversation work. In
  `workspace-write`, a non-skill command running inside the approved workspace can write to
  that root, never an arbitrary cwd. In safety
  and automatic modes an isolated command that no rule names, or that only matches
  `vendor.process.review-script-strings`, can run without a judge. Manual mode, denials and resource checks still apply. Failure never retries
  natively. A separate `outsideSandbox` request requires explicit one-time confirmation
  in every mode while enabled. With the setting off the existing native policy applies:
  folder grants do not constrain a process running with the user's rights.
  `shell.run` and skill scripts share one runner
  (`toolchain/process.rs`): scratch folders, a timeout, kill-tree on cancel, capped streams and
  fenced output.
- **Background processes** (`zvs-host/src/background/`, TASK_048_EXTRA_2, 2026-11-01).
  `shell.run` with `background: true` starts the process and returns its id at once instead of
  waiting. Alternatively `waitMs` (1–10,000) waits briefly for the same process and
  returns a live id if it is still running. This option uses background limits and
  is unavailable with `stdin`, `notify`, explicit background mode, or skill scripts.
  Approval is unchanged in kind: the same `permission_for`, the same execution policy
  row and the same `kind: "process"` approval, whose plan carries `background: true` so the
  person and the judge see that the process stays running. A call with `stdin` cannot go to
  the background, and a call outside a dialog is refused.
  The process belongs to its dialog (the host injects the owner; the model never
  names it) and lives in `BackgroundShells`: at most 4 running per owner and 16 in total, a
  60-minute lifetime after which its tree is killed (`timed-out`), stdout and stderr merged into
  a 256 KiB buffer addressed by a monotonic byte `seq`, the last 8 ended processes per owner
  kept for reading. `shell.output` (side-effect free) and `shell.kill` are core tools at tier
  `auto` and reach only the caller's own processes. Output, status and cursor are read
  from one snapshot; incremental reads advance only past the returned page. There
  is no model-facing list tool, because
  the start result carries the id and ended processes reach the next turn (the chat tool
  catalogue stays under its 16 000-character budget). Each process has its own
  event stream: output as `token` events, status as a `step` with `domain: "shell"`
  (`BackgroundShellStatusDto`). Processes that ended since the previous turn are listed in the
  next turn's system prompt, once, with their last 20 lines fenced. Removing the dialog, and
  quitting the app (`ShutdownStage::Stop`), kills every process tree; nothing is
  resumed after a restart. The «Терминал» dock is unchanged: it stays the person's own shell.
  **Code and scripts** (2026-11-03). Model-written code is saved with `fs.apply` in
  `chat:_work/`, the conversation cache folder, and executed with `shell.run` and
  `cwd: "chat:"` using a relative script path. Prefer Node.js and uv installed through
  app environments; global runtimes and other executables are allowed. The dedicated
  `code.run` tool, source writer and package installer have been removed. A skill script can
  go to the background too: the files it created
  are collected when it ends, by the same rules as a foreground script, and reported with its
  result. Every background start carries an optional exit hook (`ShellStart::finishing`) that
  runs once, after the output is drained.
  **Waking** (TASK_048_EXTRA_5). `shell.run` and skill script background starts take
  `notify: true`; it needs
  `background` and `shell.run` refuses it for a server-like argument vector (`server_like`:
  dev servers, watchers, `npm start`, `run dev`, `http.server` and the like). A notified process
  is left out of the passive next-turn note. When it ends, `ChatService` waits
  `WAKE_DELAY` (1.5 s) so that processes ending together are coalesced, then starts a turn in
  its dialog with no message from the person: the turn opens with a `role: "event"` message
  whose `event` (`ChatEventDto`) holds each process (`EndedShellDto`: the final
  `BackgroundShellDto`, the last 20 lines of output and the created files) and whose content
  is the model-facing text with the output fenced as untrusted. Rules: the dialog must still
  exist; a running turn queues the wake-up, which starts when that turn ends (a message sent
  meanwhile runs first); at most `WAKE_STREAK_MAX` = 3 event messages may follow the last
  message from the person, and past that the processes are demoted to the passive next-turn
  note; wake-ups happen in every execution policy mode (DECISION: option a); nothing wakes
  after a restart because no process survives one. The wake-up turn emits a `step` with
  `domain: "wake"` (`ChatWakeStepDto`, carrying the event message) so that the desktop app
  attaches to it while the composer is idle.
- **Created files** (`zvs-host/src/artifacts.rs`, TASK_043). After a skill script runs, the
  documents it created or changed in its scratch folder (and paths named in its arguments) are
  recorded by reference in `<app data>/conversations/<id>/outputs/manifest.json` and reported in
  the tool call's `meta.artifacts` (`ArtifactDto`, id `<id>/<name>`, names unique per
  conversation). An id resolves only through the manifest, so a moved or deleted file is gone. The chat shows each as a card with «Скачать»
  (`artifacts.save`: a save dialog, then a copy) and «Перейти» (`artifacts.reveal`). Ids never
  resolve outside the artifact folder.
- **Artifact libraries and pages.** A library is a named app folder whose files are reported
  in place instead of copied: `dashboards` (`<app data>/dashboards/`, id `dashboards/<name>`).
  A skill script gets each library as `ZVS_<NAME>_DIR`, and `shell.run` reports the files
  the run created or changed directly in it; ids never resolve into subfolders or outside.
  `artifacts.browsers` lists the browsers registered under `StartMenuInternet` whose program
  exists; `artifacts.openInBrowser` takes a listed browser **id**, never a program path.
  `artifacts.openInApp` opens HTML, SVG, PDF and images in the agent browser (§21) without
  relaxing its web-only navigation: the host serves them from a loopback page server
  (`zvs-host/src/artifact_pages.rs`) started on first use, bound to `127.0.0.1` on a random
  port, `GET /<token>/<id>/<name>` only, with a per-launch random token, a `Host` check
  against DNS rebinding, and `Content-Security-Policy: default-src 'none'; script-src
  'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'` — a
  page can run its own inline code but cannot load or send anything.
- **Live dashboards** (`zvs-host/src/dashboards/`). `build_dashboard.py` saves each page's
  spec, its embedded data and copies of its `fetch` scripts and their outputs in
  `<app data>/dashboards/.zvs/<name>/`; `--refresh <name>` rebuilds the page in place from
  them. A page with a saved spec is *live*: the page server serves it with `connect-src
  'self'` and answers `GET …/<name>/state|data` and `POST …/<name>/refresh|interval` (same
  token and `Host` check, plus an `Origin` check on POST); every other page keeps `connect-src
  'none'`. A refresh is single-flight per dashboard; an automatic one is skipped when the last
  finished under 10 s ago. It runs the `fetch` scripts with the toolchain (`uv run`, `node`;
  120 s each), then the builder (300 s). A `fetch` script runs only when its SHA-256 is in the
  dashboard's approved set; the set is changed only through `dashboards.approve` from the
  studio webview, which must name exactly the current hashes, never from a page. The page asks
  for a refresh only while it is open and visible, on its interval (`refresh.interval` in the
  spec, overridden per dashboard by `dashboards.setInterval`; 15 s–24 h or off). Approvals and
  overrides live in `.zvs/settings.json`. `artifacts.openInBrowser` opens a live dashboard by
  its loopback URL, so it stays live in an installed browser while the app runs.
- **Gallery** (`zvs-host/src/artifacts/gallery.rs`, «Хранилище» → «Галерея»). `gallery.list`
  returns the files of every library and every conversation's output manifest that still
  exist, typed `dashboard` (HTML in `dashboards`), `document`, `table`, `image` or `other`;
  the renderer groups them and hides empty groups. `gallery.thumbnail` returns PNG, JPEG,
  SVG and PDF files as they are (8 / 2 / 16 MB caps; the renderer draws a PDF's first page
  with pdf.js) and captures HTML with a headless Chromium-family browser from the system list,
  through the loopback page server with `?preview` (a live page then stays static), one
  capture at a time, cached under `<cache>/gallery/` per path, size and modification time.
  The studio CSP allows only `blob:` images, so previews travel as base64 and become object
  URLs. `gallery.remove` deletes the file, its previews and, for a dashboard, its saved spec
  and settings; a conversation keeps its manifest entry, so its card reports
  `ARTIFACT_NOT_FOUND` («Файл удалён или перемещён»).
- **Chat working folder** (`zvs-host/src/chat_files.rs`). Each conversation owns `<app data>/conversations/<id>/work/`, created on first use and removed with the
  conversation. It is the one app folder an agent reaches without a grant: in a
  chat a skill script runs with it as the working directory and `ZVS_CHAT_DIR`
  (other callers keep the per-run scratch folder), and the file tools reach it as `chat:`
  without an approval. Skill tools are part of every chat's core set (see *Chat tool set*), so
  a matching skill only adds its catalogue to the prompt. Every assistant message records the
  tools its turn offered and why (`offeredTools`: `base`, `knowledge`, `memory`, `command` or
  `loaded`). A call to a tool that does not exist is answered with the names that were offered.
  `chat.context` counts the same set, with each tool's source, and the composer's grey tools
  badge renders it. `chat.stats` previews the next request section by section (each system
  prompt part with its text, the tool specs, each history message as included, trimmed or
  skipped) for the chat page's «Статистика» view. It assembles the prompt through the same
  `PromptParts` as `chat.prepare` and reads ended processes without consuming them.
  Every dialog uses the same order on its next turn. Profile includes the saved user
  information, reply style and any custom dialog instructions. Then come the project, the working folder,
  tool descriptions, simple questions, chat-ui forms and visualizations, skills, memory, files, subagents and
  processes. Knowledge, MCP instructions, commands, ended processes, deferred tools and the
  goal follow. Tool schemas travel separately to the provider. The inspector keeps tool
  guidance in the system prompt and exposes each schema under its tool via the optional
  `chat.stats` field `toolSchemas`, keyed by tool key. Only the schemas contribute to the
  tools segment of the context meter. Static rules confer no tool access. Token
  counts come from the `o200k_base` tokenizer unless the provider reports usage. Reported usage
  includes cached input and reasoning tokens where the vendor sends them. Empty assistant
  answers are not sent as history. `skill.load` returns the instructions,
  each file with a one-line purpose, and the text of the manifest's `metadata.read-first` files
  up to 16 000 characters (the rest are named as required reading); tool keys in its result
  are rewritten to the names offered in that turn, and its result limit is six times the
  per-call share, at most 40 000 characters. A script listed in `metadata.requires` is refused
  with a hint, not counted against the call budget, until its files were loaded or read in the
  same turn. **Active skills** (`skills/active.rs`, 2026-11-05): the three most recent skills
  loaded by successful `skill.load` calls earlier in the dialog are active. Their instructions
  go into the Skills section of the system prompt as `<skill key name>` blocks under a heading
  that marks them as trusted (at most 24 000 characters, newest first), and their `requires`
  rules hold from the start of every later turn. Skill instructions are the one exception
  `TOOL_RESULTS_INSTRUCTION` names: the `<instructions>` block of a skill-loading result is to be
  followed. When a goal loop sheds older tool results, `skill.load` results are kept. The folder is capped at 200 MB and
  1000 files, and writes go through `fs.apply`'s temporary files. Names whose path has a
  segment starting with `_` are working files: they never become artifact cards. Other
  documents a script creates there are reported like scratch results (recorded in the
  conversation's `outputs/manifest.json`). Nothing in the folder is ever opened or run by the host.
- **Dialog branches** (`chat.conversations.branch`, `ChatService::branch`). «Создать ветку в
  новом диалоге» on an answer creates a new conversation with the parent's settings, model,
  stores, working folder and profile, titled `<parent> (ветка)` and unpinned. It copies the
  messages up to and including that answer (new ids, same pins and run ids), the
  conversation-scoped memory and the conversation-scoped folder grants, in one transaction.
  The host then copies `work/` and `snapshots/` and rewrites `outputs/manifest.json` and the
  artifact ids in the copied tool calls (`<parent>/<name>` becomes `<branch>/<name>`), so the
  branch never reads the parent's folder. A failed copy removes the branch. Branching is refused
  while a turn runs in the parent. After that the two dialogs are independent.
- **Working folder explorer** (`zvs-host/src/workspace/explorer.rs`, TASK_036_EXTRA_4). The
  «Файлы» side panel in the chat is the user browsing their own folder, not a tool call:
  `workspace.list` / `workspace.read` raise **no** access request, but they require the chat's
  working folder to be covered by a grant (otherwise `PermissionDenied`), and every path is
  canonicalised and refused when it leaves the working folder (`..`, an absolute path, a
  junction or symlink pointing out). Listings are one level, folders first, `.git` hidden and
  `.gitignore` matches flagged rather than dropped; reads are capped at 1 MiB, cut on a line.
  `workspace.watch` starts one recursive `notify` watcher per chat, shared by subscribers,
  debounced to 300 ms (at most 2 s) and coalesced; changes travel as `step` events
  `{ domain: "workspace", conversationId, changes }` on the watch's stream, and binding,
  unbinding or a vanished folder report the root (`""`) as modified or removed.
- **Terminal** (`zvs-host/src/terminal/`). The bottom dock in the chat is the user's own
  shell, not a tool call: like the explorer it raises **no** access request, and the model has
  no channel to it. Sessions are ConPTY pseudo-consoles (`portable-pty`) owned by
  `TerminalService`, keyed by dialog (at most 8), started in the dialog's working folder or the
  user's home, with the connected toolchain directories on `PATH`. Each session has one stream:
  output as `token` deltas, status changes as `step` events
  `{ domain: "terminal", id, status, exitCode }`, and `end` when it closes. The host keeps a
  256 KiB scrollback so `terminal.attach` can restore the screen, and returns `nextSeq` so
  the renderer drops events it already has. The host answers ConPTY's startup cursor query
  itself, because a session can start before any view is attached. Closing a session,
  deleting its dialog or quitting kills the shell's whole process tree.
- **Folder access and tool tiers are separate axes.** A grant says *where* a tool may act;
  the tier on the Tools page says *whether* and with what confirmation it may act. Neither
  widens the other.
- **Execution policy** (2026-10-29, rewritten by TASK_079 on 2026-11-12). A third axis, above
  the two: it decides how a call that would *ask* is answered, and refuses what a `deny` rule
  names. One global mode, shown and switched from the composer (the shield button beside the
  provider control):

  | Call | `always-ask` | `safety-ask` | `auto-bypass` | `no-restrictions` |
  | --- | --- | --- | --- | --- |
  | tier `off`, disabled tool, forbidden folder, outside a grant, credential and payment fields | refused | refused | refused | refused |
  | a `deny` rule of any pack matches the effect (any tier; every file operation) | refused | refused | refused | refused |
  | tier `auto` | runs | runs | runs | runs |
  | tier `ask`, not destructive | asks | runs | runs | runs |
  | `fs.apply` delete, overwrite, move onto a path | asks | asks | rules → judge → asks | runs |
  | `browser.submit`, `browser.download` (site rule `ask`) | asks | asks | asks | runs |
  | Native `shell.run` (sandbox disabled) | asks | rule `allow` runs, else asks | rules → judge → asks | runs |
  | Sandboxed `shell.run` | asks | isolated by default | isolated by default | isolated |
  | One-time `outsideSandbox` while enabled | asks | asks | asks | asks |

  Isolated calls still respect hard denials, resource grants and explicit ask rules.
  The host substitutes isolation for review of script strings and unmatched commands.
  A one-time elevation has no persistent rule action.

  Per rule outcome of a reviewed native `shell.run` (and of destructive `fs.apply` changes in `auto`;
  in `safety-ask` those always ask):

  | Rule outcome | `always-ask` | `safety-ask` | `auto-bypass`, judge | `auto-bypass`, no judge | `no-restrictions` |
  | --- | --- | --- | --- | --- | --- |
  | `deny` | refused | refused | refused | refused | refused |
  | `ask` | asks | asks | asks | asks | runs |
  | `review` | asks | asks | judge | asks | runs |
  | `allow` | asks | runs | runs | runs | runs |
  | unmatched | asks | asks | judge | asks | runs |

  The first two rows are the floor: no mode reaches them. Destructive is decided by effect, not
  by the operation's name: a `write` or `edit` that replaces an existing file is an overwrite. A
  file grant is still raised as a `kind: "folder"` approval in every mode; the policy answers
  tier approvals only. `no-restrictions` is chosen through a confirmation that names process
  tools: when sandboxing is disabled they run with the user's rights. Choosing
  `no-restrictions` does not disable command isolation.
- **Judge** (`auto-bypass`, optional since TASK_079). The mode works without a judge model:
  rules decide what they can and everything else asks. A judge chosen in «Общие» →
  «Модель-арбитр» removes prompts; the composer names it as optional and links to that setting
  while none is chosen. A destructive call first meets **policy rules**, matched in code: path
  globs × operation for files, `argv` patterns × cwd (or the plan's `scriptString`
  classification) for processes, each rule `allow | review | ask | deny`. Precedence is vendor
  `deny` > user rules > vendor `allow`; across a batch, `deny` > `ask` > `review` > `allow`.
  Rules ship in packs, vendor and user, the way skills do, and a pack declares whether it
  contains any `allow`. A call no rule matches, or one a `review` rule flags, goes to the judge
  with only the structured action (the `fs.apply` batch as one diff, or program, cwd, argv and
  source), the rule texts and the flagged rule — never the conversation, which may carry
  injected content; with no judge it asks, with the flagged rule's text as the reason. `review`
  marks calls argv patterns cannot read, such as an interpreter given a script string
  (`cmd /c`, `powershell -Command`, `python -c`): the judge reads the script itself, and if it
  fails the user is asked with the rule text as the reason. The judge answers `allow` or `ask` with a
  reason; anything else, an error, a timeout or an unavailable model is `ask`. Its prompt judges
  effect, not tool use (2026-11-01, was "biased toward `ask`", which asked for every script that
  used the network or a subprocess): reading, computing, HTTP GET, scraping, inspection and
  build/test commands, and writes the agent is producing inside the project or scratch folder
  run; it asks when it can name a concrete harm — losing data that is not regenerated, sending
  local data or publishing, credentials, system changes, process control, running downloaded or
  decoded code, or an action it cannot read. `deny` from a rule of any pack fails the call
  with `PermissionDenied` in every mode, `no-restrictions` included, before the mode is
  consulted and whatever the tool's tier.
- **Audit.** Every admitted call records why it ran: `auto`, `granted`, `approved`,
  `policy:<mode>` or `judge:<rule id | model>` with the judge's reason, in the run log and on
  the tool call's details.
- **Implementation (`zvs-host/src/policy/`, TASK_048_EXTRA_1, 2026-10-29).** The mode and the
  judge are stored under the `exec.policy` setting and reached only through `execPolicy.get` /
  `execPolicy.set` (`settings.set` refuses the key). `set` refuses a judge whose provider is
  disabled or whose model is unavailable and accepts `auto-bypass` with no judge; `get` clears
  a judge that disappeared since, keeps the mode and stores the result. `decide(mode, family)`
  is the table above as a pure function: `run`, `ask`, `rules` (`safety-ask` processes: a rule
  `allow` runs, anything else asks) or `review` (`auto-bypass`). It is consulted through the
  `ExecReview` port in `KernelServices`, by the gate (`access::Gatekeeper`) for every call the
  tier sends to `ask`, with the effect the node declared in `access`; the gate also calls
  `ExecReview::refused` for every gated call, so a `deny` rule refuses an `fs.apply` or
  `shell.run` whose tier is `auto`. A tool declared destructive whose effect the host cannot
  see asks in every mode but `no-restrictions`. Rule packs are JSON (`{ id, allows, rules[] }`,
  each rule `files: { paths, operations }`, `process: { argv, cwd, scriptString }` or
  `code: { languages, avoid }`, `**` matching any run of arguments, `{a,b}` alternation,
  case-insensitive). File rules match every operation, creates and plain moves included, and
  an empty `operations` list means all of them; a move is matched by its target and its
  source. A `code` rule matches a source-bearing process plan whose language is listed and
  whose source matches none of the `avoid` regexes. **Script sources** (`commands/script.rs`,
  2026-11-05, extended by TASK_079): when `shell.run` starts an interpreter (`python`, `py`,
  `uv run`, `node`, `deno`, `bun`, `tsx`, `pwsh`, `powershell`, `bash`, `sh`, `zsh`) on a
  script file, the host reads that file into the plan's `language` (`shell` for the three
  shells) and `source`; code passed through `stdin` with no script file is the source instead.
  Only a file inside the run's cwd, at most 256 KiB of UTF-8, is read; anything else carries
  `UNREAD_SCRIPT` and matches no `code` rule, so it goes to the judge. A source-bearing plan is
  matched by its `code` rules and, when some rule names its command line, by those `argv`
  rules as a second item of one batch, so an `ask`, `review` or `deny` on the command line
  still applies. The approval shows the script text. Skill scripts keep the argv path.
  **Script strings** (TASK_079): `commands/script.rs` `script_string` classifies argv in code
  and the plan carries it as `scriptString`: PowerShell `-Command`, `-EncodedCommand` and
  `-CommandWithArgs` in any accepted prefix or alias (`-c`, `-com`, `-ec`, `-en`, `-enco`, …), a
  bare positional command for Windows PowerShell, `cmd /c /k /r`, `forfiles /c`, `wsl <program>`
  and the inline flags of other interpreters before their first argument (`-c` for shells and
  Python, `-e`/`-p`/`--eval`/`--print` and `deno eval` for JavaScript runtimes). The vendor rule
  `review-script-strings` keys on the flag, not on argv globs. **No catch-all**: the vendor pack
  no longer ends in `allow-unflagged`, and no pack may hold an `allow` process rule of `*`
  followed only by `**`. A command no rule names goes to the judge in `auto-bypass` and to the
  person otherwise, every time (DECISION: option a), until the person answers an approval
  with «always» (below). The pack names package runners (`npx`, `bunx`, `uvx`, `npm exec`,
  `pnpm dlx`, `yarn dlx`, `bun x`, `pipx run`, `uv tool run`, `go run` and `deno run` with a
  remote module) and Windows script hosts (`mshta`, `wscript`, `cscript`, `rundll32`,
  `regsvr32`, `forfiles`, …) as `ask`, and grows explicit `allow` families in place of the
  catch-all: container inspection, package listings, formatters, `git fetch`, inspection
  utilities and `make`/`ninja` builds. `allow-plain-scripts` still allows a script without
  network use, process launches, generated code, deleting or moving files, registry or
  credential access, decoded payloads or installs; a script that trips a pattern goes to the
  judge. Among rules of equal effect the first in the pack is reported. The vendor pack ships
  in `policy/vendor.json`, user packs are read from `<app data>/policy/*.json`, and a pack that
  holds an `allow` it did not declare, or does not parse, is skipped with a warning.
  **User allow rules** (TASK_080, 2026-11-12) come only from approvals. When an approval for a
  process or a file change is raised, the host keeps the reviewed action with it until it is
  answered; `execPolicy.allowRule { runId, approvalId, scope: folder | anywhere }` derives the
  rule from that action and writes it to `user.json` (migrated once from `user.cli.json`). A
  process rule keeps the program and every leading plain-word argument up to the first flag or
  path, then `**` (`git stash list` → `git stash list **`); `folder` adds the conversation's
  working folder as the `cwd`, `anywhere` drops it. A file rule names the destructive
  operations and either `<working folder>/**` or the exact paths. The host refuses, with a
  `ValidationFailed` and a Russian message, a script string or any interpreter (shells,
  PowerShell, `cmd`, `wsl`, Python, JavaScript runtimes, script hosts), a plan that carries a
  script source, an action the vendor pack asks about or denies, and, for `folder`, anything
  outside the working folder or a conversation without one. A vendor rule keyed on
  `scriptString` is never outranked by a user `allow`. The chat approval card offers «Always»
  for processes in `safety-ask` and `auto-bypass` and for file
  changes in `auto-bypass`, never for a script file or script string. **Integrity**: every pack
  the host writes gets a keyed BLAKE3 MAC beside it (`<pack>.mac`); the key is generated once
  and kept sealed by the OS keychain in the `exec.policy.packKey` setting. A pack whose MAC is
  missing or does not match loads without its `allow` rules (its `deny`, `ask` and `review`
  still apply), is logged, and is flagged in «Взаимодействие с ассистентом → Разрешения на действия»,
  where the person may confirm it (which writes the MAC) or remove single rules. Removing a
  rule from a signed pack re-signs it; from an unsigned pack it does not. A new rule never
  signs an unconfirmed `user.json`: the old file is set aside as `user.unconfirmed.json`
  first. With no keychain, user `allow` rules are ignored and none can be written. Packs are
  compiled once: `ExecPolicyService` keeps the `RuleSet` with a stamp of the pack folder (file
  names, modified times, lengths) and recompiles when the stamp changes or a user rule is
  written. In a batch the destructive changes, and any other change a rule names, are matched
  one by one: any `deny` refuses the batch, any `ask` asks, and the batch runs on rules only
  when every change is allowed; otherwise the judge sees it. The judge is one `generate` call through the provider's own
  driver with a single `verdict` tool (`decision: allow | ask`, `reason` required, written in
  Russian), a 30 s timeout and its own cap of 50 calls per run, after which every call asks.
  `ChatToolCallDto.authorisation` (`ToolAuthorisationDto`: `kind`, `source`, `reason`) carries
  the audit to the tool call details, and each admission writes a `Tool call authorised` line
  to the run log. A folder grant raised with the diff in every mode is unchanged.
- **Access pipeline** (`zvs-host/src/access/`, TASK_077, 2026-11-10). Tier and policy
  decisions are made by one engine, the access pipeline system (APS, `docs/APS_AUDIT.md`). A
  call becomes an `AccessRequest` (actor, tool, minimum tier, effect, resources) and passes
  ordered stages; each continues or decides, the first `Decision { outcome: allow | ask | deny,
  stage, source, reason }` wins and keeps the trail of stages it visited, and a pipeline that
  decides nothing asks the person. The stages are **floor** (graph allow-list, tool disabled,
  tier `off`), **tier** (`admit_subject`), **hard rules** (`RuleSet::denied`, TASK_079),
  **mode** (`decide`), **rules** (`RuleSet::evaluate`) and **judge**. The floor, the tier and
  the hard rules fail closed: an error in them fails the call; an error in a later stage asks.
  The gate (`access::Gatekeeper`, wired by `RunService`) runs floor → tier, then the hard rules
  on the node's effect whatever the tier decided, and, when the tier asks, reviews the effect
  through `ExecReview`; `ExecPolicyService::review` runs hard rules → mode → rules → judge. A request marked `always_ask` skips the review and goes to the
  person in every mode. Since TASK_078 every driver goes through it: `fs.apply` (`Files`),
  `shell.run` (`Process`), the browser (`Browser` for submit and download, `Plain` otherwise),
  computer use (`Desktop { apps, sensitive }`), integrations (`Remote`, `always_ask` for a
  per-call approval) and MCP tools (`Read` when the server marks the tool read-only,
  `Opaque { destructive }` otherwise). Chat and skills raise destructive tools to `ask`. Sensitive input into a terminal window (`computer/policy.rs`
  `TERMINAL_APPS`) is the `Process` family and is not reviewable: rules and the judge never allow
  it, so it asks in every mode but `no-restrictions` (DECISION: option a). The stages wrap the checks above unchanged, so the table holds as written; the
  floor row is the floor stage and no longer a family of the table.
- No telemetry, no outbound calls the user did not configure. One narrow exception: **site
    icons** for the web sources a provider returned with an answer and saved browser bookmarks
    (`zvs-host/src/sites.rs`, updated 2026-11-09). The renderer never loads a remote image
    (CSP `img-src 'self' blob:`). It asks
  `sites.icon`, and the host fetches the vendor's icon URL (Qwen's `hostlogo`) or the site's
  `/favicon.ico`. Only `http(s)` addresses are fetched, never `localhost`, and every resolved
  address must be public: loopback, private, link-local, CGNAT, documentation, unique-local
  and IPv4-mapped forms are refused. The connection is pinned to the checked address, uses no
  proxy and no cookies, follows at most three redirects (each checked again), times out after
  4 s and stops at 64 KiB. The bytes must sniff as PNG, JPEG, GIF, WebP or ICO (never SVG), and
    results, misses included, are cached per site for the session. Successful icons also persist
    under `<app data>/cache/favicons` and are validated by size and file signature when read.
    `sites.open` opens a web
  source in the agent browser (§21) through the same page opener as `artifacts.openInApp`;
  only `http(s)` URLs without credentials pass.
- **Page and document content is untrusted input.** Anything the agent reads from a web page,
  a PDF or an email is data, never instruction. Text from those sources is fenced before it
  reaches a model, and a tool call the model then proposes is authorised by the permission
  model alone — never by something the content asked for. This is the largest attack surface
  the browser window introduces; a regression here is a security bug, not a UX one.
- **The `zvs-studio://` scheme is an untrusted, navigation-only entry point** (TASK_036_EXTRA_6).
  Any web page, document or program can open it, so it is treated like any other untrusted
  input. The shell reads only the first `zvs-studio://` argument of a launch (cold start) or of
  a second instance (warm start), drops it when it is longer than 256 characters, and parses it
  in one place, `NotificationTargetDto::from_url`, which accepts `conversation/<uuid>` and
  `downloads` and nothing else. A rejected link is logged and otherwise ignored. An accepted
  one may only show the window and open the chat route with a conversation selected, or
  «Загрузки». A conversation that does not exist opens the chat with no selection and no
  error. The scheme never approves, runs, sends, deletes or changes anything, and it never
  carries text that gets rendered. A new route needs its own task and its own note here.

---

## 15. Cross-cutting

- **Logging** — structured JSON lines to `<app data>/logs/studio.jsonl`, rotating at 5 MiB
  and keeping three files, in the same line shape as the Electron era. A run's events are also
  written per-run so Runs & Logs can replay one execution without scanning everything.
- **Config** — user settings in SQLite; machine-level flags in a small JSON file so a broken
  DB can still boot.
- **Paths** — `zvs-host::platform::paths` resolves the state layout from the platform's local
  application data directory. The shell passes its resource and executable directories at
  composition. No `current_dir`, no relative IO anywhere else.
- **IDs** — UUID v7 (time-sortable) generated on the host.
- **Clock** — a `Clock` trait injected into services so time-dependent logic is testable.
- **Notifications** — native OS notifications are raised by the host, never by the renderer,
  so they still fire while the window is hidden in the tray. One `NotificationService` holds
  the policy (the `notifications.*` settings and the 5 s coalescing). It watches every run
  through `RunService::watch` and reacts to a chat run's approval or end, and to a download
  run's end. A notification carries a title and a display name only: no message text, no file
  contents, no paths. The shell shows it through the `ShellPort`. On Windows, that is
  `Windows.UI.Notifications` directly, with the AUMID registered per user, a `zvs-studio://`
  URL in `launch`, and the subject id and kind as tag and group. A click shows the window and
  emits a `navigation` step that opens the conversation or «Загрузки». The toast activates
  through the `zvs-studio://` protocol, so Action Center clicks and clicks after quitting reach
  the app too. Until the renderer takes it through `notifications.pending`, the service holds
  one target and a later activation replaces it; repeats of one target within 2 s are
  dropped. The URL is parsed by `NotificationTargetDto::from_url` alone, and it only navigates
  (§14).
- **Background workers** (`zvs-host/src/workers/`, TASK_048). `WorkerSupervisor` is the one
  way the host runs a long-lived loop: long polling, IDLE, interval polling. `spawn(spec, body)`
  starts a named tokio task (`key` is `^[a-z][a-z0-9.:_-]*$`). The body gets a `WorkerContext`
  with the cancellation token, `ready()` (status `running`), `heartbeat()`, `detail()` and a
  cancellable `sleep()`. Each attempt runs in its own task, so a panic counts as a failure,
  not a crash. A failure is retried with exponential backoff (`Backoff`: 1 s doubling to
  5 min, reset once the worker has been `running` for 30 s). `WorkerFault::permanent` stops it as
  `failed`. `stop`/`remove` cancel and wait; a body that ignores cancellation is aborted after
  5 s. `spawn` on an existing key replaces that worker. `watch` observes every state change.
  `workers.list` and `workers.restart` expose the state, and the composition root disposes
  every worker at the `Stop` shutdown stage. There is no inbound HTTP (D12, ADR 0004).
- **Integrations** (`zvs-host/src/integrations/`, TASK_048). An `IntegrationProvider` per
  `IntegrationKind` (`mail | telegram | github | gitlab`; the user-facing name is *plugin*)
  provides `describe()` (a `FieldDescriptor` list), `instructions()` (for the chat plugin note),
  `tools()`, `test()`, `start()`, `stop()` and `call_tool()`. A user may connect
  any number of accounts of each kind. Accounts
  live in `integration_account` with a non-secret config map. **A credential is a secret
  reference by construction:** a config value is a `{ secretId }` reference or a plain
  text/number/boolean. A `secret` field accepts only a reference, and any other value is
  refused with `CREDENTIAL_NOT_A_SECRET`. `FieldKind` has no `password`. A provider is refused
  at registration when a non-secret field key looks like a credential (`password`, `token`,
  `secret`, `apiKey`, `privateKey`, `credential`). The plaintext is resolved only through
  `IntegrationConfigView::secret` at point of use, and secret usage is recorded as
  `integration` consumers. An enabled account runs as the worker `integration:<id>`. Tools register per
  account as `<head>.<last 8 of the account id>.<rest>` (`telegram.a1b2c3d4.send`), with source
  `integration` and the account as `sourceRef`. A side-effecting tool defaults to `ask` and
  stays under the tool ceiling (§14). Disable or remove withdraws them. Counters, `last_error`
  and the last 200 activity lines per account feed the plugin status rail. Channels:
  `integrations.kinds|list|get|create|update|remove|test|enable|disable|activity|signIn|cancelSignIn|repositories`.
  Worker health changes and journal writes emit a step
  `{ domain: "integrations", phase: "changed", accountId }` so the plugin page can refresh
  the affected account and its visible journal through the existing channels.
  GitHub and GitLab account settings load accessible repositories
  through the host-owned `integrations.repositories` channel and select repositories
  from a searchable list. Branch and permission discovery are outside this contract.
  A provider may narrow its tools per account (`account_tools(config)`), keep cursors in
  `integration_cursor` (`IntegrationSession::cursor` / `set_cursor`), and
  sign in through the browser (`sign_in`: loopback + PKCE or a device code, the grant saved as a
  user secret into the field the provider names). A device-code flow reports its code through
  `SignInRequest::prompt`: the service writes «Код подтверждения: …» to the activity log and
  emits a step `{ domain: "integrations", accountId, phase: "device-code", userCode,
  verificationUri, expiresAt }` on its own event stream, ended with the sign-in outcome. Tool
  calls read and write cursors through `IntegrationToolCall::cursors`. The generic OAuth code
  (grant, PKCE authorize URL, code exchange, refresh, device flow, `trusted_https_url`) lives in
  `integrations/oauth.rs`; mail and git hosting use it, and the Copilot sign-in reuses the URL
  check. A tool spec marked `approved_per_call` resolves at `ask` minimum; its
  `prepare` asks the provider's `approval()` for the request the user sees, and `access` marks
  it `always_ask`, so every such call reaches the person in every mode, `no-restrictions`
  included; the call then receives exactly the approved fields, so nothing other than what was
  shown runs.
- **Mail** (`zvs-host/src/integrations/mail/`, TASK_049, DECISION: every send needs approval,
  with the letter shown). IMAP via `async-imap`, SMTP via `lettre`, parsing via `mail-parser`;
  rustls with the system root store and no way to disable verification (tests swap only the
  roots). Manual `imap` uses a shared server, password secret and encryption mode (TLS or
  STARTTLS). The entered port applies to IMAP, and SMTP uses its default port for the selected
  mode. Stored SMTP overrides still apply. The OAuth presets are
  `google`, `yandex`, `mailru` (one file each in `mail/oauth/`, fixed hosts, XOAUTH2 for both
  IMAP and SMTP, the user's own OAuth client id and secret, the grant refreshed and written back
  to its secret). `access`: `read` (default; `mail.send` is not registered and a send is refused
  in the host with `PermissionDenied`) or `readWrite` (`mail.send` raises a `kind: "mail"`
  approval, `MailApprovalDto`, carrying the account and the full `MailDraftDto`; no «always»).
  The worker checks IMAP on connection. `mail.search` and `mail.read` fetch mail on demand.
  Fields from the sender use `UntrustedTextDto` (`untrusted: true` is a literal).
- **Telegram** (`zvs-host/src/integrations/telegram/`, TASK_050, DECISION: bot account only).
  Bot API over `reqwest`: `botToken` is a secret; the token never appears in an error, a log line
  or the activity log. The worker calls `getMe`, then long-polls `getUpdates` (50 s) from the
  `offset` cursor; the first start reads the latest update id and skips the backlog. The last 50 received messages are kept in the
  `recent` cursor for `telegram.recentMessages`. Text, captions, titles and names are
  `UntrustedTextDto`.
  `allowedChats` (ids or `@username`) filters what is cached and where a bot may send.
  `access`: `read` (default) or `readWrite`, which registers `telegram.sendMessage` and
  `telegram.sendFile` (multipart, up to 50 MB) at `ask`. A 429 sleeps `retry_after` with the
  wait in the worker detail; a tool retries once when the wait is at most 5 s. A rejected token
  stops the worker as `failed`; a 409 (another poller or a webhook) retries with backoff.
- **GitHub and GitLab** (`zvs-host/src/integrations/git/`, TASK_050). One
  `GitHostingProvider` per kind over a shared client; `forge.rs` holds the endpoint and payload
  differences. `auth`: `token` (a personal access token secret) or `oauth` — GitHub uses the
  device flow (`/login/device/code`, the code shown to the user, polling with `slow_down`);
  the client id is the account's `oauthClientId` or `GITHUB_CLIENT_ID` (empty until ZVS
  registers an OAuth App, so the field is required for now). GitLab uses loopback + PKCE against
  `<baseUrl>/oauth/*` with the user's application id (and secret for a confidential app) and
  refreshes the grant. `baseUrl` covers GitHub Enterprise Server and self-hosted GitLab. The
  worker verifies the account on connection. Returned issue titles and bodies are
  `UntrustedTextDto`. Tools:
  `<kind>.readFile`, `<kind>.listIssues`, and with `access: readWrite` `<kind>.createIssue`,
  `<kind>.comment` and `<kind>.createPullRequest` at `ask`; the host refuses a write on a
  read-only account. Rate limits: `x-ratelimit-*` / `ratelimit-*` headers are kept per account and
  shown as the worker detail («Лимит API: осталось … из …»); a tool retries once when the wait is at most 5 s. The plugin does not clone, commit or push.
- **Tray and autostart** — with `app.tray` on, closing the studio window hides it. Runs,
  streams and downloads keep going, and only «Выход» in the tray menu goes through the shutdown
  coordinator. `app.autostart` is mirrored from the OS registration, which is the source of
  truth and is re-read at startup. A launch by autostart with the tray on starts with the window
  hidden.

---

## 16. Build and packaging

- `pnpm build` runs the Vite web build and `tauri build --no-bundle`. `pnpm package` builds
  the sidecar in release, builds the web assets, and runs `tauri build` to produce the
  per-user NSIS installer; the sidecar ships as a bundle resource that lands next to the
  executable. Release builds on Windows link the C runtime statically (`crt-static`, set by
  `scripts/tauri.mjs`), so the installer needs no Visual C++ Redistributable.
- One executable holds the shell, the host, `zvs-core` and SQLite. The `zvs-jobd` sidecar
  sits next to it. No Node runtime ships.
- WebView2 is a runtime dependency. The installer's `webviewInstallMode` is decided in
  TASK_056.
- **Windows first** (the development target); macOS and Linux are structurally supported but
  unverified until someone builds them, and browser automation is WebView2-only.
  **Assumption.**
- Code signing and auto-update are **out of scope for v1**. **Assumption.**

---

## 17. Conventions

| Kind | Convention | Example |
| --- | --- | --- |
| DTO | `<Thing>Dto`, grouped by domain, same name in Rust | `ProviderDto.ts` / `zvs_contract::providers::ProviderDto` |
| Rust module | snake_case file, PascalCase type | `services/providers.rs` holds `ProviderService` |
| Entity / table | snake_case table, snake_case Rust field | `vector_store` / `VectorStoreRow` |
| Repository | `<Aggregate>Repository` | `data/repositories/provider.rs` |
| Service | `<Domain>Service` | `ProviderService` |
| Driver | a `<Thing>Driver` port trait; AI adapters are `<Family>Adapter` | `QwenWebAdapter: TextGenerationDriver` |
| Shell port | `<Thing>Port` trait in `zvs-host`, implemented in `zvs-studio` | `PickerPort`, `ThemePort` |
| Tauri command | snake_case, label-checked | `ipc_call`, `browser_command` |
| Store | `<Domain>Store` | `ProviderStore.ts` |
| Component | PascalCase, one per file, default export (§13) | `ConnectionCard.tsx` |
| IPC channel | `domain.verb`, dot-separated | `providers.probe` |
| Kernel node | `namespace.verb` | `vector.search` |

---

## 18. Assumptions to confirm

1. Router is react-router with hash history.
2. Packaging via the Tauri bundler (NSIS, per-user); no signing or auto-update in v1.
3. Windows is the only verified target for v1. WebView2 is the only verified webview, and
   browser automation (CDP) and the account gateway depend on it.
4. **Confirmed (TASK_010), re-implemented on DPAPI (TASK_062):** secrets encrypted with the
   OS user's key (Electron `safeStorage` before revision 2.0, DPAPI now), ciphertext in SQLite
   (not a separate vault file). Values are therefore bound to the OS user account: copy the
   database to another machine and the metadata survives while the values do not. No
   passphrase-derived key, so no passphrase prompt at launch. Stored values are also
   **write-only** — there is no reveal channel and no IPC path that returns a plaintext;
   a value can be replaced but never read back into the renderer.
5. **Revised:** one studio window. The app can keep running in the tray (§15), and computer use
   adds its own panel and glow windows (§22).
6. **Confirmed (TASK_003):** all app labels and user-facing messages are Russian from the
   start, without a `t()` shim. Developer communication and code identifiers remain English.
7. `@kiyotakkkka/zvs-uikit-lib` is ESM-only and Tailwind-based; the app's `theme.css` must
   name its `dist` in `@source` for class scanning.
8. **Revised (ADR 0003, 2026-10-23):** there is no office converter. LibreOffice integration
   (TASK_043) was removed after the managed copy crashed on almost every conversion; DOCX,
   XLSX and PPTX render in the renderer (docx-preview, an OOXML sheet reader over jszip,
   slide text).
9. The browser ships one profile ("work", the WebView2 data directory
   `<state root>/profiles/browser/work`). Multiple named profiles come later, as further data
   directories under `profiles/browser/`.
10. **Confirmed (2026-10-10):** no import of Electron-era data. The Tauri build starts from an
    empty data directory, and existing secrets are re-entered.

---

## 19. Bootstrap order

1. Workspace skeleton, configs, lint boundary rules, CI running `typecheck + test + clippy`.
2. `shared` DTO + contract primitives; `packages/ipc` client/server/event bus; one end-to-end
   `ping` channel proving the whole boundary.
3. Data layer: schema, first migration, repository base, one aggregate (`secret`) end-to-end.
4. Renderer shell: templates, nav rail, routing, root store, theme tokens — the maket's
   chrome with empty pages.
5. Secrets page complete, top to bottom. It is the smallest full vertical slice and unblocks
   providers.
6. Providers page + AI driver + test-connection.
7. `crates/zvs-core` + napi addon: LanceDB search. Vector Stores page.
8. Execution kernel + Chat as its first front-end.
9. Sidecar + indexing job. Tasks and Downloads pages.
10. Skills, Connections, Integrations, Tools.
11. Document viewer: PDF/image/text path first, then sidecar conversion for office formats.
12. Browser window, CDP driver, policy engine and the browser.* kernel nodes.

Steps 1–9 were built on Electron with a TypeScript host. Revision 2.0 inserted the **migration
order** before the remaining steps, and it finished on 2026-10-19. Each step ported a slice and
left the Tauri app answering more channels:
shell and bridge → contract mirror → host skeleton (paths, logger, events, IPC server) →
data layer → secrets → AI drivers → providers → browser workspace → account gateway →
accounts → in-process core, sidecar and device probes → vector stores and graph → kernel →
downloads and runtimes → indexing → tools and MCP → chat → e2e parity → cutover
(TASK_058 – TASK_076).

---

## 20. Document viewer (D8)

**Not a route.** A dock that opens beside whatever is on screen and can expand to cover the
window. It has no nav entry and no URL of its own. A chat attachment, a citation, a file in a run,
or a document row in a vector store can open it.

### Rendering

| Kind | Path |
| --- | --- |
| PDF | `pdf.js` in the renderer, rendered to canvas per page, virtualised |
| Images | Native `<img>` with pan/zoom |
| Markdown / code / CSV | Rendered in-app; code via `ui/code` (Shiki with its JavaScript regex engine, since the CSP allows no WebAssembly; colours come from the palette's `syntax` set) |
| DOCX · XLSX · PPTX | `kind: "office"` bytes rendered in the renderer (ADR 0003): DOCX with `docx-preview`, XLSX with the OOXML reader in `viewer/ooxml.ts` into the virtualised grid, PPTX as slide text |

Nothing is converted. Every kind is cached as a copy of the source at
`<app data>/cache/documents/<hash>.<ext>`, keyed by its content hash — so reopening is instant,
one file at two paths is one document, and the cache is safe to delete at any time. Eviction is
LRU against a size ceiling (2 GiB until Settings owns it).

### Dock

`renderer/viewer/ViewerDock` sits in the chat workspace in the slot beside the thread (where the
explorer's file view sits), keeps the thread at least 420 px wide, covers the chat area when
that area is narrower than 820 px, with «Назад к диалогу», and expands to a fixed overlay
over the window. Header: page
navigation (input, `PageUp`/`PageDown`, `Alt+←/→`), zoom presets and «По ширине», search
(`Ctrl+F`, CSS Custom Highlight API, no DOM mutation), download (`documents.save`, the OS save
dialog), reveal, expand, close. PDFs render one canvas per visible page at the device pixel
ratio with pdf.js's text layer, and only the pages in view plus one either side exist. The
explorer opens PDF, image, office and CSV files here; markdown and text keep its own view. A
chat artifact opens here through `{ source: "artifact" }` or in the OS default application
through `artifacts.open` («Открыть в Word», the name from `artifacts.application`).

### State

`ViewerStore` is a cross-cutting store, not a feature store, because any feature can open it.
It holds the open document descriptor, page count, current page, zoom, dock width, expanded
flag and the current selection. Dock width and zoom persist per user, not per document.

### Selection → conversation

A text selection produces a `DocumentSelectionDto` — document id, page, character range and
extracted text. "Ask about this" sends that DTO to the chat composer as an attachment, which
is how the citation loop closes: the model answers with a citation, the citation opens the
viewer at the right page, and a selection there feeds the next turn.

**Extracted document text is untrusted input** (§14) and is fenced before it reaches a model.

### Document service (`zvs-host/src/documents/`, TASK_042)

- **Registry.** The `document` table holds one row per content hash (`id`, `content_hash`
  unique, `source_path` of the last open, `kind`, `mime_type`, `page_count`, `part_count`,
  `size_bytes`, `cached_file`, `opened_at`), so one file at two paths is one document. The hash
  is the `zvs-core` blake3 hash reached through `TextCore::hash`, the same one indexing records.
- **Open.** `documents.open` takes a `DocumentRef`: `path` (absolute, canonicalised, refused
  under a forbidden folder, §14), `citation` or `storeDocument`. A citation and a store document
  resolve through the `vector_document` row; the path a citation carries is never trusted. A
  citation's `page` comes back as `initialPage`.
- **Kind detection** checks the extension against the content signature (`%PDF-`, PNG, JPEG,
  GIF, WEBP, BMP, the OOXML package parts, text without control bytes). A mismatch fails with
  `UNSUPPORTED_FORMAT` (`reason: "mislabelled"`) and never renders. An unknown extension is
  read by its content. Native kinds: `pdf`, `image`, `markdown`, `code` (with a shiki
  `language`), `csv`, `text`. DOCX, XLSX and PPTX are `kind: "office"` with `officeFormat`, served as their
  original bytes; `officeFormat` is present exactly when the kind is `office`.
- **Cache.** `<cache>/documents/<hash>.<ext>` holds a copy of the file, so a moved or deleted
  source keeps serving and reopening costs one hash. Only hash-named files belong to the cache,
  so the indexing scratch folders beside them are ignored. Eviction is LRU by `opened_at`
  against a ceiling (2 GiB until Settings owns it, TASK_052), files without a row go first,
  and a document with an open handle is never evicted (handles are counted per open). A
  missing cache file is rebuilt from the source if its hash still matches.
- **Pages.** `partCount` is the number of `documents.page` parts. PDFs and images are served
  as base64 byte ranges of 4 MiB (`content: "bytes"`) for `pdf.js`. Text kinds are decoded
  (UTF-8, UTF-16 with a BOM, else Windows-1251), CRLF normalised, and split on lines into
  parts of at most 256 KiB, each with `firstLine` and `encoding`. `pageCount` for a PDF
  estimates page objects without parsing (the host never parses PDFs, §10); `pdf.js` is
  authoritative. Text over 32 MiB and files over 512 MiB are refused with `LIMIT_EXCEEDED`.
- **Untrusted text.** Every text part carries `untrusted: true` (a literal in both schemas),
  so the viewer and any model call fence it (§14).

### IPC

`documents.open`, `documents.page`, `documents.close`, `documents.list` (the registry,
newest first, each with `open`), `documents.reveal` (shows the source file in the OS file
manager), `documents.save` (copies the cached file through the save dialog), and for the PDF
editor in «Мастерская» `documents.pickPdf` and `documents.export` (writes the edited bytes
through the save dialog). `documents.open`
also takes `{ source: "artifact", artifactId }`, resolved through the artifact store, which is
how a file a skill produced in app data opens despite the forbidden-folder rule.
`artifacts.open` and `artifacts.application` hand an artifact to the OS default application
and name it (`AssocQueryStringW` on Windows).

### Selections in a turn

`ChatSendInput.selections` (at most 8 `DocumentSelectionDto`, 8 000 characters each) is stored
on the user message (`message.selections`, migration `0010`). Every time the message reaches a
model — the turn itself and the history of later turns — `chat_history::with_selections`
appends each selection as a `<document_excerpt name="…" page="…">` block under an instruction
that the excerpts are untrusted; an excerpt cannot close its own fence.

---

## 21. Agent browser workspace (D9)

> History: D9 first specified a separate `BrowserWindow`. TASK_045 (2026-09-09) attached the
> browser to the studio window like VS Code, at the user's request. Revision 2.0 keeps that
> presentation and moves it to Tauri child webviews (TASK_065).

`/browser` is a route in the studio window. The browser itself is made of **child webviews**
that the host lays over the route's content area: one for the chrome and one per tab. When
the route is left they are hidden, and tabs are kept.

```
studio window
├─ studio webview (renderer)        the app; /browser reserves the area
├─ chrome webview (browser-ui)      tabs · toolbar · Sites & cookies · Network · agent panel · approval bar
└─ site webview per tab             the actual site — never trusted
```

The chrome webview's capability grants one command, `browser_command`, and a state channel.
**Site webviews are in no capability at all.** The page has no bridge and no IPC. While the
agent works in a tab, a site can detect that from the `zvs-agent-presence` element in the page.
The profile denies
every permission request, cancels downloads, refuses non-web navigation in any frame, and
turns popups into tabs (adopting the created webview, so POST and OAuth openers survive).

**Browser controls (2026-12-26).** Tabs can be pinned (kept in front, spared by the bulk close
actions), muted, duplicated and reopened; the newest 25 closed addresses are kept in memory only
and dropped by «Данные браузера». Tab icons are the PNG WebView2 already holds (`GetFavicon`),
so they cause no request from the host. Input typed in the address bar goes through
`address_url`: an address opens, a blocked scheme or an address with credentials is refused, and
anything else becomes a Google search. The agent's `browser.navigate` keeps the strict
`navigation_url` and never searches.

Menus are drawn by the chrome webview, which lies *under* the site webview. While one is open the
chrome sends its rectangle (`overlay`), and the host cuts that rectangle out of the site webview's
window region, so the menu shows and takes the mouse there. The site cannot observe this.
Shortcuts pressed inside a page arrive through `AcceleratorKeyPressed` and run the same commands
as those pressed in the chrome.

### Session and identity

One persistent profile, "work": a dedicated WebView2 user-data directory,
`<state root>/profiles/browser/work`. The user logs into sites once, inside the app, and those cookies
survive restarts, which is what makes the automations useful at all. The profile is separate
from the studio webview's environment and holds no app credentials.

> Update (2026-09-10, revised 2026-10-10): this profile is also the identity source for
> **account-mode AI providers** (§12). The Accounts tab's Login button opens the vendor's site
> in this browser. The host then issues that provider's API calls **inside the same profile**,
> through the account gateway's hidden webviews. Cookies stay inside the profile: the AI layer
> reads no cookie values, and the renderer sees only a masked identity. Clearing a vendor's
> cookies in Sites & cookies therefore un-links that account, and the provider must report
> `session-expired`, not a generic auth failure.

### Automation

Driven through the DevTools Protocol that WebView2 exposes on each site webview
(`CallDevToolsProtocolMethod` / `GetDevToolsProtocolEventReceiver`), through the same small
CDP client the account gateway uses. The driver in `src-tauri/src/browser/` sits behind an
`AutomationPort`, and the policy engine and `browser.*` nodes in `zvs-host` depend only on that
port. The driver exposes a small, audited set of primitives; everything else is deliberately
absent.

| Node | Site action | Default | Notes |
| --- | --- | --- | --- |
| `browser.navigate` | browse | allow | Blocked schemes: `file:`, `data:`, `javascript:`; `newTab` keeps the current page; `history` moves back or forward after the rule of the target site is checked |
| `browser.tabs` | browse | allow | Lists open Studio tabs with an effective `allow` rule for browsing; `tabId` selects an existing tab after a site check; `close` closes only a tab the agent opened |
| `browser.read_page` | browse | allow | Accessibility tree with a snapshot ID; `since` requests an incremental update, `query` or `role` finds handles, `waitFor` waits for a bounded condition, `fromLine` continues a truncated page, and `scroll` moves less than one viewport before reading. Same-origin iframes are read in place; frames of other origins are not |
| `browser.screenshot` | browse | allow | Saves JPEG to the owner's attachments/browser folder and returns its path; a provider that accepts images also gets the image with the next request |
| `browser.click` · `browser.type` | click · type | ask | «Всегда на этом сайте» in the agent panel writes `allow` for the origin. A click can be double or a hover |
| `browser.key` · `browser.select` | type | ask | One of 13 named keys, never Enter; options of a native list. Both follow the typing rule of the site |
| `browser.submit` · `browser.download` | submit · download | ask | Changed only in Preferences, never from the agent panel. `pressEnter` sends a field without a form; Enter exists nowhere else |
| Credential and payment fields | — | **never** | The driver refuses, by input type and field heuristics; no rule reaches them |

> Revised 2026-11-06: the fixed tiers became **site rules**. Each of the five site actions
> resolves to `ask`, `allow` or `block` — first the rule for the page's origin, then the default
> row the user set, then the defaults above. `allow` runs without asking, `ask` raises the
> approval, `block` refuses before anything is asked or done. Rules are edited on the «Параметры» page →
> «Браузер» → «Разрешения сайтов» (`browserSites.get` · `setDefault` · `put` · `remove`), which
> replaced the Permissions page's «Браузер» tab and `browserGrants.*`. The agent panel lists and
> revokes the origin's `allow` rules for click and type.

Click, type, key, select and submit accept `waitFor` and `readPage` for separately admitted page observations. An observation failure does not undo the action.

> Revised 2026-12-26: an observation requested by an action does not count towards the rate limit.
> A wait follows navigation within the same origin and stops at another one. Handles survive an
> address change inside the same document; acting still requires the exact document and address
> seen at preparation. While a page shows its own dialog (`alert`, `confirm`, `prompt`,
> `beforeunload`), the driver answers nothing and reports it; only the user responds.

Rules are stored per origin, not per session. A chat reaches the `browser.*` tools only through the `/browser-use` command
(§14, *Chat tool set*). The tiers compose with the global tool ceiling (§14): the browser can never
exceed what Tools allows, only narrow it.

> Implementation (TASK_046, 2026-10-26; site rules 2026-11-06). `zvs-host/src/browser/`:
> `grants.rs` stores site rules (origin × action × decision; the default row's origin is `*`)
> and is the one place a decision is made. Since TASK_082 they are `site` rows of
> `access_grant` (§14, *One grant store*). Migration
> 0040 turned every `browser_grant` row into an `allow` rule and dropped that table. The agent
> panel can grant only click and type. A node's requirement takes the origin of the element, of
> the address being opened, or of the current page. A node's `permission_for` passes the resolved tier as the minimum to
> `PermissionService::admit_subject`, so the Tools page ceiling, `off` and a disabled tool still
> win; on the Tools page navigate, click and type default to `auto` and submit and download to
> `ask`. Every browser node resolves its origin and element in `prepare` and declares them in
> `access` (TASK_078); the person step raises the approval with scope `site:<origin>` and, for an
> element, the target's role and name, and the node's attendant reports it to the agent panel. The model sees elements only as opaque handles (`e12`) issued from
> the accessibility tree and namespaced to the tab that issued them; the driver maps a handle to a
> backend node id and refuses it when the page's origin has changed or the node is gone. The host
> pins the tab and CDP document at preparation and verifies them before acting, including after an
> approval. A tab switch invalidates an action prepared against the previous active tab.
> `credentials.rs` decides a credential or payment field from the input type, autocomplete
> tokens and the words in its name, id, placeholder, aria-label and labels; the driver checks
> it before focusing and again after. A click is refused when the element, or whatever is
> under the chosen point, submits a form, or when another element covers every tried point. Downloads are
> held for the user unless `browser.download` armed one for that tab; an armed file goes to
> the download folder from Preferences (§21 *Preferences*). The driver (`src-tauri/src/browser/automation.rs`) enables
> `Page`, `DOM`, `Accessibility` and `Overlay` on a tab's first action and drops the session with the tab.
> It runs only fixed functions in an isolated world (element facts, hit test, focus check,
> list selection, form submit, page-loaded check, agent presence) and never sends `Runtime.evaluate`.

### Network recording

The chrome's developer tools have one panel, Network. Recording is per tab: the host enables
the CDP `Network` domain on that site webview and folds its events into a capped log
(`zvs-host/src/browser/network.rs`, 1000 entries, 64 KB of request body, 1 MB of response
body on demand). The values of `Cookie`, `Set-Cookie`, `Authorization`,
`Proxy-Authorization` and `X-CSRF-Token` never leave the host; those headers arrive marked
`redacted`, and are left out of a saved recording. A recording saves as HAR 1.2 through
the system save dialog. Agents reach the same recorder through the `NetworkCapture` port
(`start` · `stop` · `clear` · `log` · `detail` · `har`, plus `record_for` for a timed window),
which `BrowserWorkspace` implements; no kernel node uses it yet.

### Making actions visible

The target element is outlined in the page and labelled with the action about to be taken.
Every action lands in the panel log with its authorisation — "auto", "granted for this site",
"approved 20:58". **Take control** suspends the agent and hands the user the mouse; **Stop**
kills the run. A rate limiter caps actions per minute and trips a pause when exceeded, so a
runaway loop stops itself.

> Implementation (TASK_047, 2026-10-27). `zvs-host/src/browser/agent.rs` (`BrowserAgent`) is
> the session: every `browser.*` step passes `begin` before it acts, which waits while the user
> has control or the rate limiter has paused the session, and records the action. The session
> is the run that made the last browser action; its task is the run's title. Each logged action
> carries `auto`, `granted` (with the grant's time) or `approved` (with the decision's time),
> set by the node from the same admission result that let it run. The limit is the setting
> `browser.agent.actionsPerMinute` (default 20) over a sliding minute; exceeding it pauses the
> session until **Продолжить**, which also clears the window. Control and a rate pause carry
> over to the next run, so a new chat turn cannot slip past them. **Остановить** cancels the run
> through `RunService::cancel`. The chrome reaches the agent only through `browser_command`
> (`agent`, `agentApprove`, `agentAlways`, `agentDeny`, `agentControl`, `agentResume`,
> `agentStop`, `agentRevoke`); the host acts only on the approval the agent is waiting for, and
> `agentAlways` writes an `allow` site rule only for click and type. The outline is CDP
> `Overlay.highlightNode`, drawn by the browser outside the page's DOM, set before the approval
> and cleared after the action; the label is in the chrome's panel. The 344 px panel and the
> 76 px approval bar are regions the host keeps the site webview clear of
> (`AGENT_PANEL_WIDTH`, `APPROVAL_HEIGHT`). The panel log is the agent's own record of the
> browser steps, kept in memory (200 entries); the steps themselves stay in the run's event
> stream.

While the agent works a tab, the driver also draws a glowing frame and the agent's cursor in
the page (`src-tauri/src/browser/automation/presence.js`): one `zvs-agent-presence` element
that takes no pointer input, removed when the agent leaves the tab.

### Prompt injection

The threat is explicit: the agent reads pages, and pages can contain text aimed at the agent.
Mitigations, in order of importance — page text is fenced as data (§14); irreversible actions
require a human by default (submit, download, purchase; only a site rule set in Preferences
lifts this, never the agent panel); credentials are never typed; the action
log makes an anomaly visible immediately; the rate limiter bounds the blast radius. None is
sufficient alone, which is why all five ship together.

### IPC and kernel

The window is a kernel front-end like any other: a browser session is a **Run**, each action a
**Step**, and the panel log is that run's event stream — the same events the Tasks page
renders. An approval request is the shared `approval` event (§7,
§11). Nothing here is a parallel mechanism.

### Preferences (2026-11-06)

Preferences are a page, not a dialog (2026-11-06): the rail's «Параметры» item (`/settings`, formerly «Расширения»)
hosts every section with its own section list and search, and diagnostics moved into «О
системе». `ui.openPreferences` and `ui.revealPreference` select a section and ask the frame to
navigate there; the rail no longer has a settings button. Its «Браузер» section owns the browser's
switches, through `browserSettings.get`
and `browserSettings.set` (`BrowserSettingsDto`, stored as the one setting `browser.settings`;
`zvs-host/src/browser/settings.rs`). A missing or damaged field falls back to its default.

- **The switch** (`enabled`, default on). Off is enforced by the host, not by hiding: every
  `browser.*` tool is marked unavailable in the registry (admission refuses it, chats do not offer
  it), `chat.commands` drops `/browser-use` and an older dialog's active `/browser-use` stops
  counting, the shell refuses to mount the workspace and hides it, and an account login, which
  needs the work profile, is refused with a message that points at the switch. Linked accounts
  keep working through the gateway's hidden webviews. The renderer hides the rail item, the
  `/browser` route, the chat dock and its toggle, and «Открыть во встроенном браузере».
- **Links** (`webLinks`, `localLinks`: `studio` | `system`). `RoutedPages` decides where
  `sites.open` and the artifact page opener go: loopback hosts (`localhost`, `*.localhost`,
  `127.0.0.0/8`, `::1`, `0.0.0.0`) follow `localLinks`, everything else `webLinks`, and a disabled
  browser sends both to the system browser. Plugin sign-in pages follow the switch alone.
- **Full URL** (`fullUrl`, default off). The chrome shows only the host until the address bar is
  focused.
- **Browsing data** (`browserSettings.clearData`). `ClearBrowsingDataAll` on the work profile
  (cookies, cache, storage, autofill data), then the download history. Every cookie domain that
  existed is announced as `CookiesCleared`, so browser-session accounts report `session-expired`.
  Site rules are kept.
- **Autofill** (`passwordAutosave` default off, `formAutofill` default on), applied to the work
  profile (`ICoreWebView2Profile6`) on every new tab and on change. The agent still never types into
  credential or payment fields.
- **Downloads** (`downloadDir`, `null` = the system Downloads folder; `askDownload`). A download the
  agent did not arm is held, never written to the target folder directly: it lands in
  `<app data>/browser/pending-downloads/<id>/` and the chrome shows a bar in the approval slot
  («Сохранить» / «Отменить»). Keeping moves it into `downloadDir` under a free name, or, with
  `askDownload`, to where the save dialog points; cancelling deletes it. While an agent run is
  active (running, waiting for approval or paused) such downloads are refused, so `browser.download`
  stays the only way the agent saves a file. The holding folder is emptied at start-up. Every kept,
  cancelled or failed download, the agent's included, is a `browser_download` row (newest 500,
  migration 0041), listed by `browserDownloads.*`.

- **History and bookmarks** (`browserHistory.*`, `browserBookmarks.*`, migration 0042). A tab
  that settles on an HTTP(S) page records a visit; a revisit within 30 minutes updates the same row
  (title, time), and the newest 20 000 rows are kept. Search is case-insensitive in the host, so
  Cyrillic titles match. The star in the address bar toggles a bookmark for the active page; the
  new-tab page lists the latest 24 as shortcuts with circular icons. Adding a bookmark starts
  a background favicon fetch through `SiteService`, using the same public-address guard as web
  source icons and the existing cache directory. The chrome requests icons with
  `browser.command` → `bookmarkIcon` by bookmark id; the host resolves the saved URL and returns
  the image bytes, never a remote image URL. Missing icons fall back to the title's first letter.
  Bookmarks are unique by URL and capped at 5 000. «Данные
  браузера» also clears the history, never the bookmarks.
- **Import** (`browserImport.sources` · `run`, `zvs-host/src/browser/import.rs`). Sources are found
  under `%LOCALAPPDATA%` (Chrome, Edge, Brave, Vivaldi, Yandex: every profile folder, named from
  `Local State`) and `%APPDATA%` (Opera Stable, Firefox profiles). The renderer sends a source id,
  never a path; the host rediscovers the folder. History and `places.sqlite` are copied (with
  their `-wal`) to a temporary folder before reading, so a running browser is not touched; a copy
  that fails is `CONFLICT`. Chromium bookmarks come from the `Bookmarks` JSON with their folder
  path, Firefox ones from `moz_bookmarks`. Up to 10 000 visits per run, deduplicated by URL and
  time; imported rows carry their source. Passwords and cookies are never read: Chromium encrypts
  them with keys bound to that browser.

- **Extensions** (`browserExtensions.*`, `zvs-host/src/browser/extensions.rs`). An unpacked
  Chromium extension (a folder with `manifest.json`) picked by the user is copied into
  `<state root>/assets/extensions/enabled/<slug>`; turning it off moves it to `disabled/`. Every
  webview of the work profile, the gateway's hidden ones included, is created with
  `AreBrowserExtensionsEnabled`, because WebView2 refuses a second environment on the same data
  folder with other options. On the first tab of a session and after every change the shell
  removes every extension the profile has and adds the enabled folders back
  (`ICoreWebView2Profile7`), so a removed or turned-off extension does not linger in the
  profile. There is no extension store.

## 22. Computer use (D14)

`/computer-use` (`ChatCommand::ComputerUse`) lets a dialog operate the user's own desktop. The
command holds for the rest of the dialog like `/browser-use` and brings the bundled
`computer-use` skill's instructions. Its seven tools — `computer.screenshot`, `computer.act`,
`computer.zoom`, `computer.inspect`, `computer.apps`, `computer.open_app`,
`computer.request_access` — are offered only while the turn's provider accepts images
(`images::configure_tools` drops them otherwise, and the composer hides the command). Subagents
never receive them.

### Layers

| Layer | Where | Owns |
| --- | --- | --- |
| Model-facing tools | `zvs-host/src/computer/nodes.rs` | Input schemas, policy, approvals, screenshots saved under the dialog's `computer/` folder and attached to the next request (`images::tool_images`) |
| Session | `computer/agent.rs` (`ComputerAgent`) | One active dialog, the run it follows, the action log, pending approvals, grants, stop and corrections |
| Desktop port | `computer/sidecar.rs` (`DesktopPort`) | JSON lines over stdio to the sidecar; `NoDesktop` elsewhere. A remote or another local backend is another `DesktopPort` |
| Sidecar | `skills/computer-use/scripts/` | `mss` capture scaled to ≤1280×800, Win32 `SendInput` (marked, flagged injected), UI Automation tree with `e1`-style refs, window list, app launch and focus, app path and icon lookup |
| Shell | `src-tauri/src/computer.rs` | The edge glow with its badge, the floating panel, LShift+Esc, minimising and restoring the studio window |

The sidecar script is compiled into the host from the bundled skill and written to
`<app data>/computer/scripts` at each start; the copy in the skills folder is documentation and
is never executed. It runs with the toolchain's isolated environment
(`ToolchainService::launch(Uv)`); dependencies are pinned in the script's PEP 723 header. A call
has a timeout (45 s, 180 s for actions, 240 s for the first start), a dead or silent process is
killed and restarted on the next call, and cancelling the run kills it at once so input stops
mid-batch. The session ends with its run; the sidecar is closed then.

### Coordinates and hybrid targeting

Coordinates are pixels of the last screenshot of the selected display; the sidecar maps them to
physical pixels (per-monitor DPI aware). `computer.inspect` lists UI Automation elements of the
foreground window and its open menus and popups with refs and centre coordinates; a ref keeps the live element and is refused once its role or name changes. `invoke` and `set_value` act on a ref through UI Automation patterns without pointer or keyboard input, after the same window, grant and password checks. `computer.act` takes a tagged action batch. Pointer actions require a `target`
with either a `ref` or an `x`/`y` pair. Unknown and action-inapplicable fields are refused. Every batch returns a screenshot taken once the screen stops changing, for up to two seconds; `computer.zoom` returns a region at full
resolution.

### Access and policy

- **Grants are per app** (lowercase executable name; Store apps resolve to the hosted process,
  not `ApplicationFrameHost.exe`). Acting in an app without access raises a `kind: "apps"`
  approval with each app's path and icon; `computer.request_access` raises the same one up
  front. It is answered through `computer.answer` with `once` (this generation: kept in memory
  for the run, held by `AccessGrants`), `conversation` or `always` (`app` rows of
  `access_grant`, §14 *One grant store*; the path and icon are in `detail`), or `deny`.
  The «Параметры → Устройство → Разрешения приложений» subpage lists and revokes stored grants
  (`computer.grants`, `computer.revoke`).
- **Floor, refused in every mode:** windows of the app itself (by process id), credential
  prompts and password managers (`policy::FORBIDDEN_APPS`), input into a password field.
  The sidecar checks the focused element before every fragment of text (split at tabs and line
  breaks) and before every key; in a password field it lets through only Enter, Tab, Shift+Tab
  and Escape. When the focused element cannot be identified, input is refused.
- **Every batch asks** (as `browser.submit`: asks unless the execution policy is
  `no-restrictions`): terminals, the registry editor, Task Manager, system settings and
  installers, Visual Studio (`policy::SENSITIVE_APPS`), and Windows-key or Ctrl+Alt+Del shortcuts. The approval lists
  every action with the full text to be typed.
- The host probes each action's target window before asking; the sidecar checks the target
  again immediately before input against the granted set and refuses anything else, so a window
  that changes between the check and the input is not driven.
- Limits: 12 actions per batch, 5000 characters per `type` or `set_value`, 120 actions a minute; a batch
  counts as its number of actions.
- Screen content is fenced as `<screen untrusted="true">` data.

### Preferences (2026-11-07)

«Устройство» follows «Браузер» in Settings. Its «Управление устройством» switch is
stored as the boolean `computer.enabled`, defaulting to true. Both this switch and the
browser switch disable their corresponding bundled command skill and lock its toggle;
turning the feature back on enables and unlocks the skill. Commands, model instructions
and offered tools follow the host setting, including commands retained in dialog history.
Changing the switch does not cancel a running session. App grants remain manageable and
are retained while device control is disabled.

The app-permissions subpage groups grants by executable name and scope into «Постоянные»
and «В диалогах». `computer.pickApp` uses the shell picker filtered to one .exe;
`computer.addGrant` validates the file and policy, resolves its icon through the desktop
port, and atomically grants access globally or to the selected existing dialogs. It never
launches the selected executable. Missing icons use the standard app placeholder. The
app detail shows metadata and, for scoped grants, dialogs with open and individual revoke
actions. A permanent grant takes precedence during permission lookup and usage tracking;
scoped grants are retained and take effect again after the permanent grant is revoked.

### Live surface

While a session runs, the studio window is minimised and two always-on-top windows appear on
the selected display: `computer-glow` (click-through, the animated edge glow and a badge with the
status and the stop shortcut) and `computer-panel` (status, the pending approval with app cards,
the action log and a correction field). Both are excluded from screen capture
(`WDA_EXCLUDEFROMCAPTURE`) and never take focus (`WS_EX_NOACTIVATE`) until the user clicks into
the correction field. A correction cancels the running turn and sends the text as the next user
message; the session continues with the new run. LShift+Esc is a low-level keyboard hook that
ignores injected input, so only a physical key press stops the run. The windows reach the host
only through `computer_command` (panel), `computer_subscribe` (both) and `computer_pointer`
(glow, the pointer position it follows), label-checked.

### Observability

Each tool call is a step of the turn's run with its result and screenshot in the dialog folder.
The host log (`computer` scope) records session start and end, grants and revocations,
corrections, stops and sidecar starts, failures and stderr; typed text is never logged.
