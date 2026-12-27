# integrations

Plugins («Плагины») that connect an external account: Telegram bots, mail (IMAP/SMTP) and Git
forges (GitHub, GitLab). Each plugin exposes account tools through `IntegrationProvider`.
The service manages accounts, workers and the activity journal.

## Files

| Path         | Contents                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------ |
| `mod.rs`     | `IntegrationProvider`, `IntegrationToolSpec`, `IntegrationSession`, credential-field rules |
| `service.rs` | `IntegrationService`: accounts CRUD, enable/disable, test, sign-in, workers, journal       |
| `tools.rs`   | Kernel nodes for plugin tools, per-account tool keys, the `IntegrationGateway` port        |
| `oauth.rs`   | OAuth for plugins: loopback redirect with PKCE, device code, token refresh                 |
| `common.rs`  | Field descriptor helpers, `clip` for untrusted text                                        |
| `telegram/`  | Bot API client (`getUpdates` long polling, send message/file), chat allow-list             |
| `mail/`      | IMAP and SMTP clients, message parsing, TLS, OAuth presets, a local test server            |
| `git/`       | GitHub/GitLab REST client with rate-limit tracking, repository discovery                   |
| `stub.rs`    | Test-only HTTP stub server                                                                 |

## The provider contract

```
kind, label, describe() → form fields, instructions()
tools() / account_tools(config)
test(config)                           – check credentials without starting
start(session) / stop(account)         – long-running worker per enabled account
call_tool(call)                        – execute one tool call
approval(call)                         – per-call approval text
sign_in(request)                       – optional browser sign-in
```

Credentials are never plain fields: any field whose key looks like a credential (`password`,
`token`, `secret`, `apikey`, `privatekey`, `credential`, …) must be a reference to a secret
in the secret store (`CREDENTIAL_NOT_A_SECRET`). Required fields are validated with the
field's Russian label in the message (`required_field`).

## Workers

Each enabled account runs `provider.start(session)` under the shared `WorkerSupervisor`
(`../workers/README.md`), keyed by `worker_key(account_id)`. A permanent fault (bad config,
unknown kind) stops the worker; a transient one restarts it with backoff (1 s doubling up to
5 min, reset after 30 s of stable running). The session gives the worker its config, a
cursor store (`cursor` / `set_cursor`), and the activity journal.

## Plugins

**Telegram** — tools `telegram.sendMessage`, `telegram.sendFile`,
`telegram.recentMessages`. The worker long-polls `getUpdates` and keeps the update `offset` as
a cursor. `allowedChats` (IDs or usernames) limits which chats the worker caches and where
the bot can send. An empty list allows all chats.

**Mail** — tools `mail.send`, `mail.search`, `mail.read`. The worker verifies the IMAP
connection. Search and read fetch mail on demand and leave messages unread.

**Git (GitHub, GitLab)** — tools `readFile`, `listIssues`, `createIssue`, `comment`,
`createPullRequest`. An account without write access offers only the read tools. The worker
verifies the account.
The client keeps, per account, the remaining rate limit and the reset time (a call during a
limit fails fast with `RATE_LIMITED` and the wait). Its tools follow the tool tier like any other tool.

## Tool permissions

Each plugin tool is a kernel node keyed per account (`account_tool_key`). By default it is
gated by the tool's tier on the «Инструменты» page. A spec marked `approved_per_call`
(`mail.send`) always asks: the node raises the tier to `Ask`, its `prepare` asks the provider
for the approval plan, and its `access` marks the request `always_ask`, so the person step shows
the concrete recipient and text in every execution mode, `no-restrictions` included. `side_effect` marks tools that
must not be replayed on recovery.
