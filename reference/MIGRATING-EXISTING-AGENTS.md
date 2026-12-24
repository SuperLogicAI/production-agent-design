# Retrofitting decision logs onto existing agents

For agents already in production that emit nothing, or emit only run-level "the job succeeded" events. Work agent by agent; do not attempt a fleet-wide rewrite.

Written to be platform-neutral — it applies equally to a code-based agent loop, an orchestration framework, or a visual workflow-automation tool. Platform-specific notes are at the bottom.

## The mental shift

An execution record says *the job ran*. A decision record says *why it did that specific thing, what stopped it from doing something else, and what actually changed*. One execution contains many decisions.

You are instrumenting **tool boundaries** — the steps with side effects and the steps that choose between them. Not every step. A 40-step workflow typically has 3–6 real decisions.

## Step 1 — Find the decision points

Mark every step that is:

- a **side effect** — send, create, update, delete, charge, post
- a **branch** — a conditional, switch, or filter where the agent or a rule picks a path
- an **LLM call** whose output selects a tool or route
- a **gate** — a consent check, hours check, budget check, dedupe check

Everything else (variable assignment, merges, formatting, pagination) is plumbing. Skip it.

## Step 2 — Add the run envelope

At the start of the run, create once:

```
run_id         = <stable unique id for this execution>
agent          = "booking-agent"      // hardcode per agent
prompt_version = "2026-07-02"         // bump when you edit any prompt
trigger        = "inbound_call"
```

Carry these through the run so every downstream step can read them. Most platforms already expose a unique execution id — reuse it rather than minting your own.

## Step 3 — Wrap each decision point

Two writes per decision point, both emitting the `decision_log.v1` envelope.

**Before the side effect** — captures what is *about to* happen. This is the record that matters; it exists whether or not the action succeeds.

```json
{
  "spec": "decision_log.v1",
  "run_id": "<run_id>",
  "step": 2,
  "ts": "<iso8601>",
  "agent": "<agent>",
  "prompt_version": "<prompt_version>",
  "trigger": "<trigger>",
  "decision": "<one-sentence decision from the model>",
  "inputs_cited": ["crm:person/123", "kb:hours.md#L4"],
  "action": { "tool": "create_calendar_event", "args": { "...": "..." } },
  "reversible": false,
  "gates": [{ "rule": "business_hours", "pass": true }]
}
```

**After it** — one more write carrying `outcome` from a *deterministic* read, not from the model:

```json
{
  "spec": "decision_log.v1",
  "run_id": "<run_id>",
  "step": 2,
  "ts": "<iso8601>",
  "agent": "<agent>",
  "decision": "<same sentence as the record above>",
  "outcome": { "verified": true, "state": { "event_id": "<id returned by the API>" } }
}
```

`ts`, `agent`, and `decision` are required on every record, outcome records included. `verified` must come from a check (an ID came back, a re-read shows the new status), never a hardcoded `true`.

If your ingest endpoint upserts on `(run_id, step)` you can merge these; if it is strictly append-only, emit the outcome as its own record with the same `step`. Append-only is the safer default.

**Make the log write failure-tolerant, with a short timeout.** An audit-log outage must never break or stall the agent. Cap the write at about 2 seconds and continue on error. Still await it: serverless runtimes drop requests that nobody is waiting on.

## Step 4 — Make the gates explicit

This is the retrofit that actually changes behavior. Most existing agents encode policy implicitly — a conditional that silently drops items down the false branch. Nothing is recorded, so the agent's restraint is invisible.

For every gate, both branches now emit:

| branch | record |
|---|---|
| pass | `gates: [{ rule: "sms_consent", pass: true }]`, action proceeds |
| fail | `gates: [{ rule: "sms_consent", pass: false, detail: "no opt-in on file" }]`, `not_done: "Did not send SMS — no opt-in on file"`, no action |

The false branch used to terminate silently. Now it terminates *loudly, in the log*. This is the highest-value hour of the whole migration.

## Step 5 — Make the agent write its own `decision` sentence

For LLM steps, add a structured-output field to the response schema:

```
decision: string   // One sentence, plain language, for a non-technical reader.
                   // State what you chose and the deciding factor.
                   // Do NOT explain your reasoning process.
```

Take that field verbatim into the log. Do **not** add a second LLM call to summarize afterward — that is post-hoc rationalization and it will drift from what actually happened.

## Step 6 — Redact before the wire

Argument payloads are the highest-PII surface you have. Strip or hash phone, email, address, DOB, and card fields where `action.args` is assembled, before the log write fires. Prefer citing an ID (`crm:person/123`) over embedding the value. See [`adapters/log.js`](./adapters/log.js) for a reference redactor.

## Step 7 — Verify

Run one execution end to end. You should see, for a single run: an ordered set of steps with no gaps, at least one `gates` entry, `outcome.verified === true` on every side effect, and — if you deliberately trip a gate — one row with `not_done` populated. If the declined path produces no row, Step 4 is not finished.

## Rollout order

1. The agent whose behavior someone has already questioned. Instrumenting it turns a support burden into a demo.
2. Anything that sends, charges, or posts publicly.
3. Read-only and internal agents, last.

## Common failure modes

- **Logging inside a loop** — produces hundreds of near-identical records. Log the loop's decision once, and the aggregate outcome once.
- **`step` collisions across branches** — two parallel branches both writing step 3. Give each branch its own range (1xx, 2xx), or use a counter scoped to the run, never one shared across runs.
- **Blocking on the log** — a slow ingest endpoint adds its latency to every agent action. Short timeout, continue on fail.
- **Losing the thread across retries** — check how your platform numbers them. A step retried inside the same execution usually keeps its id, so records append under the same `run_id`. Retrying a whole failed execution can start a new one with a new id (n8n does this and links them with `retryOf`). Group by `run_id`, expect more than one record per step, and make sure a retry can't repeat the side effect: check for the existing record before sending or charging again.

## Platform notes

**Visual workflow tools (n8n, Make, Zapier, and similar).** The run envelope is one variable-assignment node at the top of the workflow, sourced from the platform's execution id. Each decision point becomes two HTTP request nodes around the side-effect node, with the request body built from workflow expressions. Set those HTTP nodes to continue on error with a short timeout, so an ingest outage can't halt or stall the run. Have parallel branches read the envelope by referencing its node directly. Don't copy it into workflow-level storage: that belongs to the workflow, not the execution, so two overlapping runs would overwrite each other's `run_id`.

**Code-based agent loops.** Wrap your tool dispatcher: `run.step()` before invoking the tool, `run.outcome()` after reading back real state. One wrapper covers every tool at once — see [`adapters/log.js`](./adapters/log.js).
