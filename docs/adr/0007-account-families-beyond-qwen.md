# ADR 0007 — Account families beyond Qwen

- **Status:** accepted, 2026-12-27; records families that already ship
- **Supersedes:** decisions 1 and 5 of [ADR 0001](0001-account-provider-limitations.md) for the
  families listed here

## Context

ADR 0001 made `qwen-web` the only account-mode family and excluded every vendor whose web API
demands a proof of work, a CAPTCHA or another anti-automation challenge.
[ADR 0002](0002-chat-ai-web-browser-client-emulation.md) lifted that for Qwen only, and
[ADR 0005](0005-openai-chatgpt-plan-oauth.md) added `openai` over OAuth. The app has since
gained `zai-web` and `copilot`. Z.ai conflicts with ADR 0001: every completion needs a token
from Alibaba Cloud's captcha.

## Decision

1. There are four account families:

   | Family     | How a request is credentialed                                                      |
   | ---------- | ---------------------------------------------------------------------------------- |
   | `qwen-web` | The signed-in page in the work profile, through the account gateway (ADR 0002)     |
   | `zai-web`  | The signed-in page in the work profile, through the account gateway                |
   | `openai`   | ChatGPT-plan OAuth, direct or through an installed Codex app-server (ADR 0005)     |
   | `copilot`  | The OAuth identity of an installed GitHub Copilot CLI, which keeps its credentials |

2. Z.ai's captcha is accepted because the vendor's own SDK, running in the vendor's page, issues
   the token. The host neither solves nor forges it. If the SDK shows a puzzle, the gateway page
   is revealed and the person solves it. If no token comes, the request goes out without one and
   the vendor's refusal is reported as a browser verification.
3. Computing a vendor's challenge ourselves stays excluded. DeepSeek's proof of work is still out,
   and DeepSeek is offered through its official API or OpenRouter.
4. A new account family needs its own decision record.

## Consequences

- Z.ai generation depends on the vendor's SDK and captcha parameters, which can change without
  notice. They are described in `crates/zvs-zai-web/README.md` and in
  `apps/studio/src-tauri/src/browser/gateway/README.md`.
- Using a consumer web client programmatically may conflict with the vendor's terms; the account
  owner accepts that risk when linking the account.
