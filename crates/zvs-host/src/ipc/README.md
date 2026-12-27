# ipc

The host's request surface. Every contract channel (`zvs_contract::CHANNELS`, mirrored by
`packages/shared/src/ipc/contract.ts`) has exactly one handler here. The renderer reaches it
through the Tauri `ipc_call` command, which calls
`IpcServer::dispatch(Caller::Studio, channel, payload)`.

## Layout

- `server.rs` — `IpcServer`: registration, dispatch, validation, panic isolation, coverage.
- `caller.rs` — `Caller { Studio, BrowserUi, Panel }`.
- `policy.rs` — `POLICY`: one row per contract channel with the callers allowed, the
  `effect` (`read`, `act`, or `loosen`). `policy/tests.rs` pins that every
  channel has exactly one row.
- `mod.rs` — `register(server)`, which calls each domain's `register`, and the test that pins
  the exact channel list.
- One file (or folder, for large domains such as `chat/`, `runs/`, `mcp/`, `vector_stores/`)
  per channel prefix: `access`, `accounts`, `artifacts`, `browser_*`, `chat`, `computer`,
  `data_transfer`, `documents`, `downloads`, `exec_policy`, `folders`, `graph_relations`,
  `integrations`, `mcp`, `memory`, `notes`, `notifications`, `profile`, `projects`,
  `providers`, `runs`, `runtimes`, `secrets`, `settings`, `shells`, `sites`, `skills`,
  `storage`, `system`, `terminal`, `toolchain`, `tools`, `vector_stores`, `voice`,
  `workspace`.

Handlers are thin: parse, call one service method, return its DTO. Business rules live in
`services` and the domain modules (PASSPORT §5).

## Registration

```rust
server.handle("runs.get", |services: Arc<Services>, input: GetRunInput| async move {
    services.runs.get(&input.id)
});
```

`handle::<I, O, _, _>` takes a channel name and an `async fn(Arc<Services>, I) ->
Result<O, AppError>`.

## Dispatch pipeline

1. Look up the handler; none → `NOT_IMPLEMENTED` naming the channel. Then look up the
   policy row. A caller it does not admit gets `PERMISSION_DENIED` (`CALLER_REFUSED`).
2. Deserialize the payload into `I` and run its `Validate` impl. Failure →
   `VALIDATION_FAILED` «Некорректные данные запроса» without details (input is never echoed),
   logged at `warn`.
3. Run the handler inside `catch_unwind`. An `AppError` is returned as-is with its details; a
   panic becomes `UNKNOWN` «Внутренняя ошибка», logged with the panic message, and the server
   keeps serving.
4. In debug builds the output is validated against the contract too; a mismatch is a bug and
   answers `UNKNOWN`.
5. Wrap as `{ ok: true, data }` or `{ ok: false, error }`. The renderer maps
   `AppErrorCode` to copy and never parses messages (PASSPORT §7).

Adding a channel touches the Rust DTO, the Zod schema, a golden fixture
(`packages/shared/fixtures/`), the channel list in both contracts, a handler here, a row in
`policy.rs` and the pinned list in `mod.rs`; `node scripts/contract-channels.mjs --check` verifies the two
channel lists agree.
