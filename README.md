# Production Agent Design

> Architect high-reliability, logic-driven AI agents for production.

**A battle-tested design blueprint for building stable, effective AI agents and agentic systems.** Covers system design and orchestration, tool/function design, context and memory management, pre-action verification, security hardening, observability, human-in-the-loop, and evaluation — packaged as a portable [Agent Skill](https://docs.claude.com/en/docs/claude-code/skills) (`SKILL.md`) you can drop into Claude Code, Claude, or any agent runtime that supports the skill format.

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Format: Agent Skill](https://img.shields.io/badge/format-SKILL.md-8A2BE2.svg)](./SKILL.md)
[![Built by Super Logic AI](https://img.shields.io/badge/built%20by-Super%20Logic%20AI-0A0A0A.svg)](https://superlogicai.com)

---

## Why this exists

Most AI agents fail in production for the same handful of reasons: no explicit plan, silent plan drift, no verifier before irreversible actions, unbounded autonomous loops, tool descriptions that read like afterthoughts, and no evaluation set to catch regressions. Errors compound geometrically — a 95%-reliable step run 10 times succeeds only ~60% of the time.

This skill encodes the design decisions that make LLM agents reliable enough to ship: **neurosymbolic architecture** (deterministic code for anything that must be reliable, the model only for genuine ambiguity), **explicit planning phases**, **plan-anchored checkpoints**, **schema-validated tools**, **hard cost/time/step budgets**, **critic/verifier gates on irreversible actions**, and **eval-first golden tasks** that double as your regression suite.

It is opinionated on purpose. Every principle earns its place — nothing here is optional polish.

## Who it's for

- **Engineers** building agents on off-the-shelf models (Claude, GPT, Gemini, open-weight) with prompting and tools rather than fine-tuning.
- **Teams** shipping MCP servers, multi-step or autonomous workflows, subagent orchestration, voice agents, or client-facing agentic deliverables.
- **Anyone** debugging long-horizon agent failures: looping tool calls, drift, runaway cost, or agents that "forget."

## What's inside

The skill is organized into nine sections plus a pre-ship checklist:

| # | Section | What it covers |
|---|---|---|
| 1 | **System Design & Orchestration** | Neurosymbolic design, explicit planning phases, logged plan revision, fresh-context subtasks, subagent discipline, autonomous-step circuit breakers, guardrails-in-code, multi-tenancy |
| 2 | **Tool Design** | One job per tool, descriptions as prompts, input/output schema validation, idempotency, recovery-teaching error messages, response-size caps |
| 3 | **Context & Token Management** | Tool budgets, compaction at logical breakpoints, externalized state, complexity-based model routing, thinking-token ceilings |
| 4 | **Memory Architecture** | Short-term, working, long-term, and episodic memory — and which information belongs in each |
| 5 | **Verification & Pre-Action Checks** | Critic/verifier steps, confidence thresholds, dry-run mode, self-checks, plan-anchored checkpoints, deterministic state assertions |
| 6 | **Security & Defense** | Supply-chain defenses, runtime filters, lifecycle guardrail hooks, constitutional hardening, trust boundaries on retrieved content |
| 7 | **Observability & Failure-Mode Budgets** | Full tracing, fail-loud budgets, loop detection, prompt versioning, trajectory anomaly detection |
| 8 | **Human-in-the-Loop Design** | Escalation triggers, surfacing decisions over reasoning, cheap course-correction, reversible-by-default actions |
| 9 | **Evaluation & Continuous Improvement** | Eval-first golden tasks, trajectory-grounded LLM-as-Judge, safe live testing, pattern extraction, regression evals |
| — | **Pre-Ship Sanity Checklist** | 15-point go/no-go gate to run before any production deploy |

## Installation

### Claude Code

Clone into your project or personal skills directory:

```bash
# Project-scoped
git clone https://github.com/Superlogicai/production-agent-design .claude/skills/production-agent-design

# Or user-scoped (available in every project)
git clone https://github.com/Superlogicai/production-agent-design ~/.claude/skills/production-agent-design
```

Claude Code auto-discovers the skill and invokes it when your work matches the description (designing, building, hardening, auditing, or debugging an agent).

### Any other runtime

`SKILL.md` is a plain Markdown file with YAML frontmatter (`name`, `description`) followed by the blueprint body. Drop it wherever your agent framework loads skills or system-prompt fragments, or paste the body directly into a system prompt.

## Usage

The skill has two modes:

- **Passive reference (default).** While you're actively building, it surfaces only the sections relevant to what you're doing — writing a tool pulls in Section 2; debugging a loop pulls in Sections 5 and 7. It won't dump the whole blueprint on you.
- **Phased workflow.** Say *"walk me through agent design"* or *"phase this build"* and it runs an explicit **Design → Build → Harden → Ship** sequence, confirming decisions at each phase boundary.

Run the **Pre-Ship Sanity Checklist** before any production deploy.

## Contributing

Issues and pull requests welcome — real production failure modes and the fixes that resolved them are especially valuable. Keep additions principle-first and earn-your-place: if it's optional polish, it doesn't belong.

## License

[MIT](./LICENSE) © 2026 Super Logic AI

---

Built by [Super Logic AI](https://superlogicai.com) — production AI automation.
