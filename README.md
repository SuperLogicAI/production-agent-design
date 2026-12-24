<p align="center">
  <img src="./ADS.png" alt="Agent Design — SKILL.md" width="240">
</p>

<h1 align="center">Production Agent Design</h1>

<p align="center">
  <em>Architect high-reliability, logic-driven AI agents for production.</em>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-green.svg" alt="License: MIT"></a>
  <a href="./SKILL.md"><img src="https://img.shields.io/badge/format-SKILL.md-8A2BE2.svg" alt="Format: Agent Skill"></a>
  <a href="https://superlogicai.com"><img src="https://img.shields.io/badge/built%20by-Super%20Logic%20AI-0A0A0A.svg" alt="Built by Super Logic AI"></a>
</p>

---

**A battle-tested design blueprint for building stable, effective AI agents and agentic systems.** Ten sections covering system design and orchestration, tool design, context and token management, memory architecture, pre-action verification, security hardening, observability, human-in-the-loop, evaluation, and decision logs — packaged as a portable [Agent Skill](https://docs.claude.com/en/docs/claude-code/skills) (`SKILL.md`) you can drop into Claude Code, Claude, or any agent runtime that supports the skill format.

Section 10 ships with working code: a JSON Schema, a Postgres schema, a zero-dependency logger, and a retrofit guide — see [`reference/`](./reference).

## Why this exists

Most AI agents fail in production for the same handful of reasons: no explicit plan, silent plan drift, no verifier before irreversible actions, unbounded autonomous loops, tool descriptions that read like afterthoughts, and no evaluation set to catch regressions. Errors compound geometrically — a 95%-reliable step run 10 times succeeds only ~60% of the time.

This skill encodes the design decisions that make LLM agents reliable enough to ship: **neurosymbolic architecture** (deterministic code for anything that must be reliable, the model only for genuine ambiguity), **explicit planning phases**, **plan-anchored checkpoints**, **schema-validated tools**, **hard cost/time/step budgets**, **critic/verifier gates on irreversible actions**, **eval-first golden tasks** that double as your regression suite, and an **append-only decision log** that makes agent behavior auditable by someone who doesn't trust you yet.

It is opinionated on purpose. Every principle earns its place — nothing here is optional polish.

## Who it's for

- **Engineers** building agents on off-the-shelf models (Claude, GPT, Gemini, open-weight) with prompting and tools rather than fine-tuning.
- **Teams** shipping MCP servers, multi-step or autonomous workflows, subagent orchestration, voice agents, or customer-facing agentic deliverables.
- **Anyone** debugging long-horizon agent failures: looping tool calls, drift, runaway cost, or agents that "forget."

## Quick start

```bash
git clone https://github.com/Superlogicai/production-agent-design ~/.claude/skills/production-agent-design
```

Then just work. Claude Code auto-discovers the skill and surfaces the relevant section when you're designing a tool, debugging a loop, or hardening an agent. Nothing else to configure.

Not using Claude Code? `SKILL.md` is plain Markdown with YAML frontmatter — drop the body into any system prompt. See [Installation](#installation).

## What's inside

### `SKILL.md` — the blueprint

| # | Section | What it covers |
|---|---|---|
| 1 | **System Design & Orchestration** | Neurosymbolic design, explicit planning phases, logged plan revision, fresh-context subtasks, subagent discipline, autonomous-step circuit breakers, autonomy vs. supervision as separate decisions, guardrails-in-code, multi-tenancy |
| 2 | **Tool Design** | One job per tool, descriptions as prompts, input/output schema validation, idempotency, recovery-teaching error messages, response-size caps |
| 3 | **Context & Token Management** | Tool budgets, compaction at logical breakpoints, externalized state, complexity-based model routing, thinking-token ceilings, prompt-caching layout |
| 4 | **Memory Architecture** | Short-term, working, long-term, and episodic memory — and which information belongs in each |
| 5 | **Verification & Pre-Action Checks** | Critic/verifier steps, confidence thresholds, dry-run mode, self-checks, plan-anchored checkpoints, deterministic state assertions |
| 6 | **Security & Defense** | Supply-chain defenses, runtime filters, lifecycle guardrail hooks, constitutional hardening, trust boundaries on retrieved content, model-router risk, guardrail parity across a model pool |
| 7 | **Observability & Failure-Mode Budgets** | Full tracing, fail-loud budgets, loop detection, prompt versioning, trajectory anomaly detection |
| 8 | **Human-in-the-Loop Design** | Escalation triggers, surfacing decisions over reasoning, cheap course-correction, reversible-by-default actions |
| 9 | **Evaluation & Continuous Improvement** | Eval-first golden tasks, trajectory-grounded LLM-as-Judge, safe live testing, pattern extraction, regression evals, scheduled raw-output sampling |
| 10 | **Decision Logs** | Stakeholder-readable audit layer — tool-boundary records, deterministic outcomes, append-only enforcement, recording declined actions, write-time PII minimization |
| — | **Field Notes** | Agentic RAG as a tool router, six-stage agent lifecycle, knowledge-graph gate, cost-as-trap-metric |
| — | **Pre-Ship Sanity Checklist** | 21-point go/no-go gate to run before any production deploy |

### `reference/` — implementation material for Sections 3 and 10

| File | What it is |
|---|---|
| [`prompt-caching.md`](./reference/prompt-caching.md) | Claude API caching prices, minimums, breakpoint placement, and what breaks a cache |
| [`decision-log.v1.schema.json`](./reference/decision-log.v1.schema.json) | JSON Schema for the decision-record envelope |
| [`adapters/log.js`](./reference/adapters/log.js) | Zero-dependency JS logger — before/after records, write-time redaction, 2-second timeout so it can't stall the agent |
| [`adapters/postgres.sql`](./reference/adapters/postgres.sql) | Reference Postgres schema, append-only enforced by `GRANT` |
| [`MIGRATING-EXISTING-AGENTS.md`](./reference/MIGRATING-EXISTING-AGENTS.md) | Retrofit guide for agents already running in production |

## The decision log in 30 seconds

Section 7 traces are for you: full, noisy, private. A **decision log** is the narrower second layer built for someone else to read — a customer, an auditor, a teammate three months from now. Most agent projects stall on trust, not capability.

```js
import { createDecisionLogger } from "./reference/adapters/log.js";

const log = createDecisionLogger({ endpoint, secret, agent: "booking-agent" });
const run = log.run("inbound_call");

await run.step({
  decision: "Did not text the customer; no SMS opt-in on file.",
  inputs_cited: ["crm:person/123", "kb:consent-policy.md#L12"],
  gates: [{ rule: "sms_consent", pass: false, detail: "no opt-in on file" }],
  not_done: "Did not send SMS — no opt-in on file",
});
```

Three rules carry the whole design:

1. **Log at tool boundaries, never chain-of-thought.** The tool call *is* the decision. Reasoning traces are unfaithful to actual behavior — publishing them creates a liability you cannot defend.
2. **Capture the action before execution; derive the outcome from a deterministic check.** Never ask the model to narrate what it did.
3. **Append-only, enforced at the database `GRANT` level.** A log your own service role can rewrite is not an audit trail.

And the field most builds skip: **`not_done`** — what the agent declined to do and which rule stopped it. A wall of successes reads as marketing; a documented refusal reads as control.

## Installation

### Claude Code

```bash
# User-scoped — available in every project
git clone https://github.com/Superlogicai/production-agent-design ~/.claude/skills/production-agent-design

# Or project-scoped
git clone https://github.com/Superlogicai/production-agent-design .claude/skills/production-agent-design
```

The skill activates on its own when your work matches the description — designing, building, hardening, auditing, or debugging an agent.

### Any other runtime

`SKILL.md` is a plain Markdown file with YAML frontmatter (`name`, `description`) followed by the blueprint body. Drop it wherever your agent framework loads skills or system-prompt fragments, or paste the body directly into a system prompt. The `reference/` files stand alone — the schema and adapters have no dependency on the skill format.

## Usage

The skill has two modes:

- **Passive reference (default).** While you're actively building, it surfaces only the sections relevant to what you're doing — writing a tool pulls in Section 2; debugging a loop pulls in Sections 5 and 7. It won't dump the whole blueprint on you.
- **Phased workflow.** Say *"walk me through agent design"* or *"phase this build"* and it runs an explicit **Design → Build → Harden → Ship** sequence, confirming decisions at each phase boundary.

Run the **Pre-Ship Sanity Checklist** before any production deploy.

## A note on the numbers

Prompt-caching prices and token minimums in Section 3 and `reference/prompt-caching.md` are Anthropic's, checked 2026-12-23, and the Klarna figures in Field Notes are as reported in 2025. Providers change pricing; verify current numbers against your provider's docs before budgeting against them. The structural rules — cache hierarchy order, breakpoint placement, what invalidates a cache — hold regardless of provider.

## Contributing

Issues and pull requests welcome — real production failure modes and the fixes that resolved them are especially valuable. Keep additions principle-first and earn-your-place: if it's optional polish, it doesn't belong.

## License

[MIT](./LICENSE) © 2026 Super Logic AI

---

Built by [Super Logic AI](https://superlogicai.com) — production AI automation.
