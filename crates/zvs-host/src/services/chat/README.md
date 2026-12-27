# services · chat

`ChatService` (`../chat.rs`) and its helpers: one user message becomes one kernel run whose
graph retrieves, prepares, generates (with the tool loop) and persists. This folder holds the
pieces split out of `chat.rs`: the message queue, ended-process wake-ups, and subagents.

## Files

| File (in `services/`)                                              | Contents                                                                                              |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `chat.rs`                                                          | `ChatService`: send, cancel, conversations, the `chat.prepare/generate/persist` nodes, goals          |
| `chat/queue.rs`                                                    | Messages queued while a turn runs: add, edit, remove, flush                                           |
| `chat/wake.rs`                                                     | Continuing the conversation when a `notify` background process ends                                   |
| `chat/subagent.rs`                                                 | Delegated runs (`agent.delegate`): presets, budgets, report back                                      |
| `chat/compact.rs`                                                  | Compaction (`/compact`, automatic), the summarizer, recaps, the `chat.compact/recap` nodes            |
| `chat/activity.rs`                                                 | Activity statistics: daily tokens, streaks, the longest turn                                          |
| `chat_prompt.rs`                                                   | `PromptParts`: the system prompt assembled from dialog, profile, project, memory, knowledge, tools, … |
| `chat_history.rs`                                                  | `window_chat_history`: fits sources and history into the context window                               |
| `chat_carry.rs`                                                    | Carrying earlier answers' tool results, sources and reasoning into later turns                        |
| `chat_tools.rs`                                                    | `OfferedTool`: which tools a turn offers, wire-safe names, tiers                                      |
| `tool_loop.rs`                                                     | The model ↔ tool rounds, budgets, shedding old results                                                |
| `tool_arguments.rs`                                                | Repairing and validating tool-call arguments against the schema                                       |
| `chat_reply.rs`                                                    | Buffering streamed text, reasoning and tool-call deltas into persisted rounds                         |
| `chat_ask.rs`, `chat_goal.rs`, `chat_memory.rs`, `chat_plugins.rs` | The ask-user tool, `/goal`, memory tools, plugin tools                                                |
| `chat_notes.rs`                                                    | The notes directory of the dialog and its project, the note rules and `NotesTurn` (note sources)      |
| `chat_project.rs`                                                  | The Project prompt section: instructions and the file listing                                         |
| `chat_plan.rs`                                                     | Plan step helpers used by `/goal`                                                                     |

## Pipeline: `send`

```
send ─► store user message + run row (one transaction)
          │
          ▼
   vector.search ×N ──► chat.prepare ──► chat.generate ──► chat.persist
   (one per attached      (merge hits,      (tool loop,       (final message,
    store, skipped in      neighbours,       streamed          title, usage,
    agentic retrieval)     graph, history)   deltas saved)     citations)
```

1. **Admission.** One turn per conversation at a time: `send` on a busy conversation fails
   with `CONFLICT` (`ACTIVE_TURN`); the renderer puts such messages in the
   conversation's queue instead (see "Queue" below). The system prompt plus the current message must fit the
   model's context minus its output budget, or the send is refused up front.
2. **Retrieval.** The query is `retrieval_query(text, previous user message)` (follow-ups
   are searched together with the previous question). Each attached store gets a
   `vector.search` node, unless the conversation uses agentic retrieval, where the model
   searches through tools instead.
3. **Prepare.** `merge_retrieval` combines the hits; ±1 neighbour chunks are fetched and
   joined; related documents are followed through the knowledge graph when enabled;
   `window_chat_history` fits everything (below); `PromptParts` builds the system prompt;
   the partial assistant message row is inserted.
4. **Generate.** The tool loop (below) streams the answer. Every delta is written as it
   arrives, so cancellation, a provider failure or shutdown keeps the partial answer;
   recovery marks the turn `interrupted` and never repeats it.
5. **Persist.** Final content, reasoning, tool calls, citations and usage; the conversation
   title is derived after the first answer.

## Compaction and recaps (`chat/compact.rs`)

- **View.** `compacted_view(messages, compactions)` replaces every message up to the newest
  compaction's boundary with one user message (`SUMMARY_HEADING` + the summary). The prepare
  step, the context meter and the stats page all read history through it; the stats page
  lists the covered messages as `compacted`.
- **Manual.** `ChatService::compact` checks the dialog (idle, no running goal, at least two new
  messages and 200 tokens), marks it compacting in memory (so `require_idle`, `attach` and
  `cancel` treat the job like a turn) and starts a `job` run with one `chat.compact` node.
- **Summarizer.** `Inner::summarizers` lists the usable models of the preference, then the
  dialog's model. `with_summarizer` tries them in order and stops on cancellation. Input is
  rendered as `User:`/`Assistant:` entries with tool calls clipped; history longer than the
  summarizer's window is folded chunk by chunk into a rolling summary. A reply cut off by the
  output limit, an empty one, an oversized one or one that does not shrink the history is a
  failure.
- **Commit.** `compact_conversation` writes the `chat_compaction` row in one transaction after
  re-checking that the boundary message exists and the newest compaction did not change; the
  cancellation token is checked right before it. Nothing else is written, so a stopped or
  failed compaction leaves the dialog as it was.
- **Automatic.** `PrepareNode::auto_compact` compacts everything before the request when the
  estimate passes 80 % of the budget; failures are logged and trimming takes over.
  `ChatCompactor` (a `LoopCompactor`) does the same inside the tool loop, in memory only, and
  keeps the request and the latest assistant round with its tool results.
- **Recaps.** The turn observer calls `Waker::recap` on an `ok` end; `schedule_recap` starts a
  `chat.recap` `job` run for an assistant message with tool calls (or a goal turn) when the
  preference is on. The node writes `message.recap` once and emits `ChatRecapStepDto`.

## Context window (`window_chat_history`)

Budget = context window − max output tokens; tokens are counted with `o200k_base`.

1. System prompt + current message are mandatory (otherwise `BUDGET_EXCEEDED`).
2. Sources in merged order: each chunk is costed as its fenced form; chunks that do not fit
   are counted as dropped. Selected chunks of the same document are grouped, consecutive
   chunk indices are joined into one passage, and passages are ordered by their best rank,
   each with a numbered citation.
3. Related (graph) documents not already present are added while they fit.
4. History is taken newest-first while it fits, then restored to chronological order; the
   number of trimmed messages is reported in the context stats.

`chat_carry::fit` then shrinks carried context from earlier answers in stages — shorten,
drop tool calls, drop sources — only as far as needed.

## Tool loop (`tool_loop.rs`)

The native tool catalogue retains schema constraints and removes redundant titles and
comments. The default injected dialect uses signatures for simple primitive arguments
and keeps JSON Schema for nested or constrained inputs. Discovery replies contain names
and fresh server guidance. The next request carries the loaded schemas.

The host refuses a third identical failed call within a turn. Identity uses the wire
name and raw arguments. Successful calls clear the corresponding counter.

Set `ZVS_TOOL_METRICS=1` in a development host to emit tool round and outcome events
in the run log. Compare the same task, model and attached accounts across runs. Sum
round token usage for task cost and inspect schema estimates, result estimates,
discovery calls, failures and durations separately. Schema estimates describe the
shared catalogue before provider-specific serialization. These events omit argument
values, tool results and account identifiers. Unset the variable to disable them.

- Offered tools: the conversation's picked tools that are enabled, available and not `off`,
  under wire-safe names (`chat_tools.rs`).
- Each round: generate; if the reply has tool calls, run them as kernel steps through
  `StepContext::invoke_tool` (admitted as model calls, so the ceiling, the execution policy and
  approvals apply), fence every result as untrusted data, append, repeat.
- Budget: `LoopBudget::Calls(n)` from the profile (1–200) ends the loop when rounds or executed
  calls reach `n`, then asks for an answer; `/goal` turns and "unlimited" use `Open`.
- When the transcript outgrows the context, tool results are replaced by a short placeholder
  (`SHED_RESULT`) oldest first until it fits, never touching results of the tool named as
  kept; the model is told it may call the tool again.
- Arguments are mended against the tool's schema (`repair`: JSON passed as a string is
  decoded, `anyOf` / `oneOf` / `allOf` branches are followed, up to 24 levels deep). Remaining
  violations go back to the model as a Russian problem list (at most 8) with the expected shape
  (`arguments_failure`), so it can retry.

## Queue (`chat/queue.rs`)

Messages typed during a turn are kept per conversation in the host (`queue_add`, `edit`,
`remove`). When the turn's run ends, the queued messages are sent together as the next turn.
`queue_flush` marks the queue _urgent_: the running tool loop checks `yields()` between rounds
and stops early so the queued messages are answered without waiting for the whole loop.

## Wake-ups (`chat/wake.rs`)

When a background process started with `notify` ends, the conversation continues on its own
with an event message holding the process tail and artifacts. At most `WAKE_STREAK_MAX` (3)
automatic continuations in a row without a user message, so two processes cannot keep a
conversation talking to itself.
