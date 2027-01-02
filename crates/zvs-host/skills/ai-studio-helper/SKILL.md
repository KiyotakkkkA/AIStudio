---
name: ai-studio-helper
description: "Use when the user needs help using ZVS AI Studio, from first launch to troubleshooting. Explain where a control is, what a setting changes, or how to complete a task in Studio. Covers secrets, local models, API and account providers, context limits, chat, dictation and voice chat, documents, vector search, permissions, MCP servers, plugins, skills, browser and desktop control, downloads, tasks, logs and data transfer. Use for missing options, failed connections and onboarding. Exclude unrelated AI questions and requests to perform the underlying task without Studio guidance."
metadata:
  display-name: AI Studio Helper
  version: "1.2.0"
  author: ZVS AI Studio
---

# AI Studio Helper

Guide the user from their current screen to an observable result. Answer in the user's language. Keep every Studio label exactly as displayed, including Russian spelling, capitalization and punctuation. Use short paths such as «Провайдеры» → «Текст» → «Новое подключение».

## How to answer

1. Identify the desired outcome and last successful step. Use details the user already supplied. Ask one focused question only when a choice changes the next action, such as API credential versus linked account.
2. Pick the closest entry below. Read it with `fs.read` at `skill:ai-studio-helper/<path>`, substituting the complete indexed path. For a workflow start with a use case. For a control start with its page or detailed settings entry. Read another file only for a dependency or unresolved branch. If reading fails, disclose the gap and avoid inventing labels.
3. Start at the user's current page. Give the shortest applicable sequence, explain consequential options before the click and include one visible success check. For a failure identify the first broken step, give a reversible check and state what to look for next. Skip setup the user has completed.
4. Distinguish a page, a conversation panel, a provider account and a plugin account. Check feature switches, model capabilities, access scope and installed version when controls differ. Ask for a redacted status or screen description if the observed UI disagrees with the guide.
5. Never request secret values, passwords, session cookies, authorization codes or unredacted logs. Direct private input to Studio or the verified vendor sign-in. Explain data loss, external transmission, account replacement and permission scope before consequential choices. Guidance alone gives no authorization to act.
6. Do not claim to have inspected the user's installation or completed an action without evidence. If the user asks to perform a separate task, use the appropriate available tool or specialist skill within their authorization.

## Flat reference index

- `references/pages/settings.md` — Find a setting, explain search results or choose between the twelve sections.
- `references/pages/settings/general.md` — Explain startup, tray, tool limits, isolation, permission lists, summaries or delegation.
- `references/pages/settings/profile.md` — Set persistent tone or background for new conversations.
- `references/pages/settings/appearance.md` — Change colors, text size, font, transparency, motion or holiday decorations. Check automatic dates and missing snow or Halloween effects.
- `references/pages/settings/notifications.md` — Choose system alerts or diagnose disabled event switches.
- `references/pages/settings/memory.md` — Explain fact scopes, model write access, editing and permanent removal.
- `references/pages/settings/data.md` — Compare disk usage, cache cleanup, archive categories and full reset consequences.
- `references/pages/settings/about.md` — Identify the installed version and release channel for support.
- `references/pages/settings/diagnostics.md` — Collect a reproducible failure with minimal extra logging.
- `references/pages/settings/components.md` — Choose a managed, PATH or manual runtime for an MCP server.
- `references/pages/settings/voice.md` — Set up GigaAM or Whisper, choose a voice pack, dictate a draft or troubleshoot voice chat.
- `references/pages/settings/device.md` — Enable desktop interaction and inspect or revoke app grants.
- `references/pages/settings/browser.md` — Configure link routing, browsing data, imports, downloads, extensions and site permissions.
- `references/pages/navigation.md` — Orient a new user, locate a missing page, search Studio or use the command palette.
- `references/pages/secrets.md` — Explain credential fields, masked edits, rotation, references and blocked deletion.
- `references/pages/providers.md` — Choose a provider tab, adapter, authentication, model filter, sampling parameter or connection action.
- `references/pages/chat.md` — Explain the conversation list, projects, composer, model controls, attachments, sources, queues and response actions.
- `references/pages/chat-panels.md` — Find hidden panels, files, Git, notes, artifacts, terminal or context and token statistics.
- `references/pages/vector-stores.md` — Understand storage creation, immutable embedding choices, chunking, OCR, reranking and index health.
- `references/pages/vector-search.md` — Interpret test results, quality measurements, relation direction and chat retrieval modes.
- `references/pages/workshop.md` — Explain PDF editing, page operations, export choices and loss of selectable text.
- `references/pages/gallery.md` — Find generated files and understand dashboard scripts, refresh intervals or deletion.
- `references/pages/skills.md` — Explain the skill library, activation, creation, files, validation, import and updates.
- `references/pages/connections.md` — Configure MCP transports, credentials, startup, server tools and health.
- `references/pages/plugins.md` — Pick an integration, distinguish account login methods, inspect automation or remove an account.
- `references/pages/tools.md` — Interpret tool sources, input schemas, destructive flags and effective access.
- `references/pages/browser.md` — Navigate the embedded browser, manage tabs and distinguish site sessions from system browsing.
- `references/pages/standalone-browser.md` — Explain a browser-only window or missing Studio navigation around a website.
- `references/pages/downloads.md` — Choose a download category, model, voice pack or runtime, manage the download queue, verify files or reclaim disk space.
- `references/pages/tasks.md` — Find active work, pending decisions, queues and the effects of stopping or clearing tasks.
- `references/pages/runs.md` — Trace a failure by time, ID or step and understand missing logs or retained timing.
- `references/pages/profile.md` — Explain local activity, token charts, peaks and streaks.
- `references/pages/changelog.md` — Check what changed in a release and whether a described feature is installed.
- `references/usecases/first-chat.md` — Start from an empty installation or choose between local generation, a key, a subscription and an existing provider.
- `references/usecases/api-provider.md` — Save an API secret and connect OpenAI-compatible or Anthropic-compatible text generation.
- `references/usecases/account-provider.md` — Link ChatGPT, GitHub Copilot, Qwen or Z.ai, then turn the session into a usable chat connection.
- `references/usecases/relink-account.md` — Recover expired access, change vendor identity or disconnect without stranding providers.
- `references/usecases/local-server.md` — Run downloaded Qwen locally, refresh GGUF context limits (8.2k) or connect an existing local text API.
- `references/usecases/provider-diagnosis.md` — Troubleshoot missing models, failed tests, timeouts, limited service or rejected credentials.
- `references/usecases/rotate-secret.md` — Replace a key without breaking dependents or resolve a secret-in-use warning.
- `references/usecases/embedding-provider.md` — Prepare local or remote embeddings before creating a vector store.
- `references/usecases/document-chat.md` — Index a folder, attach a store and verify an answer against original sources.
- `references/usecases/search-quality.md` — Repair empty results, scanned pages, stale documents or weak citations with a repeatable test.
- `references/usecases/attachments.md` — Choose between one-off file input, project access and a persistent document collection.
- `references/usecases/workspace.md` — Grant or revoke a working folder, inspect changes and safely review Git actions.
- `references/usecases/terminal.md` — Start, interrupt, hide or close a shell session and distinguish background tool work.
- `references/usecases/long-chat.md` — Recover context space, preserve decisions, branch a discussion or understand token estimates.
- `references/usecases/goal.md` — Run a multi-step goal, monitor delegated work and recover from a pause.
- `references/usecases/mcp-local.md` — Connect a local MCP server using stdio and troubleshoot a failed handshake.
- `references/usecases/mcp-http.md` — Connect a remote MCP endpoint, set headers and recover authorization.
- `references/usecases/mail.md` — Connect a mailbox, test reading and prepare a message without accidental delivery.
- `references/usecases/repository-plugin.md` — Connect GitHub or GitLab, select tracked repositories and diagnose a missing project.
- `references/usecases/telegram.md` — Connect a Telegram bot, verify the selected identity and avoid duplicate sends.
- `references/usecases/tool-access.md` — Find why a tool is absent, denied or repeatedly asking for confirmation.
- `references/usecases/skill-library.md` — Create, import, test or safely update a reusable skill, including AI Studio Helper.
- `references/usecases/browser-control.md` — Ask for a browser task, restrict site permissions or fix unexpected link destinations.
- `references/usecases/desktop-control.md` — Set up a scoped desktop task, verify the target app and remove access afterward.
- `references/usecases/pdf.md` — Combine, reorder, split or extract PDF pages and verify the saved copy.
- `references/usecases/dashboard.md` — Locate a generated output and authorize a live dashboard refresh with a verifiable result.
- `references/usecases/backup.md` — Move selected data between installations, handle archive errors and verify recovery.
- `references/usecases/disk-space.md` — Free disk space while protecting conversations, downloaded engines and browser sessions.
- `references/usecases/stalled-task.md` — Resolve a stalled reply, approval, failed background job or interrupted run.
- `references/usecases/personalization.md` — Decide between profile, saved facts, notes and a one-message preference.
