---
name: production-agent-design
description: Production-grade design blueprint for stable, effective AI agents — system design, tool design, context/memory management, pre-action verification, security hardening, observability, human-in-the-loop, and evaluation. Use proactively whenever designing, building, hardening, auditing, debugging, or shipping any agent or agentic system — tool/function definitions, MCP servers, multi-step or autonomous workflows, model routing, agent memory, guardrails, agent failures, voice agents, workflow-automation agents, or agent-based client deliverables. Trigger on agent, agentic, autonomous, tool use, MCP, orchestration, subagent, agent eval/failure/hardening — even without "best practices" asked. Default is passive reference — surface only relevant principles. On "walk me through agent design" or "phase this build," run the phased workflow explicitly.
---

# Production Agent Design

A blueprint for building stable, effective production agents. Every principle here earns its place — nothing is optional polish.

## How to use this skill

**Default mode — passive reference.** When the user is actively building, designing, or debugging an agent, surface only the principles relevant to what they're working on. Don't dump the whole blueprint. If they're writing a tool, point them at Section 2. If they're debugging a long-horizon failure, point them at Sections 7 and 9.

**Phased mode — active workflow.** When the user says "walk me through agent design," "phase this build," "audit my agent against this," or similar, run the explicit phased workflow:

| Phase | Sections to apply | Output |
|---|---|---|
| **1. Design** | 1, 4 | Architecture choice, memory layer plan, planning approach |
| **2. Build** | 2, 3 | Tool specs, context budget, model routing |
| **3. Harden** | 5, 6 | Verifier strategy, security boundaries, guardrails |
| **4. Ship** | 7, 8, 9 | Observability plan, escalation triggers, eval set, sanity checklist |

In phased mode, finish each phase before moving to the next. Surface decisions for the user to confirm at phase boundaries, not at every micro-step.

**The shipping checklist at the bottom is always relevant.** Run it before any production deploy.

---

## 1. System Design & Orchestration

- **Default to simplicity.** Favor systems-level design over model modifications. Production agents overwhelmingly use prompting on off-the-shelf models — fine-tune only when prompting demonstrably fails. Weight tuning is expensive insurance for a problem you probably don't have yet.
- **Neurosymbolic by default.** Blend deterministic, symbolic kernels (IF-THEN rules, regex/AST matchers, classical planners, validators) with LLM reasoning. Use the LLM for ambiguity. Use the symbolic layer for anything that must be reliable. The LLM is the judgment; the code is the spine.
- **Require an explicit planning phase.** For any task longer than ~3 steps, the agent produces an inspectable plan *before* acting. Persist the plan; let it be edited or rolled back. No silent reactive loops on multi-step work — this is the single highest-leverage stability win.
- **Plan revision is an explicit event, never silent.** Most long-horizon drift is the agent quietly abandoning its plan mid-run. Allow revisions only through an explicit, logged `revise_plan` action with a stated reason. Two or more revisions in a single run is itself an escalation signal — the agent is confused.
- **Fresh-context subtask execution for long jobs.** Past ~8 planned steps, don't run one rolling context. An orchestrator holds the plan; each step executes in a fresh context carrying only the goal, its subtask, and needed state from external storage. Drift can't compound across subtasks because context doesn't carry over.
- **Discipline subagents.** Each subagent carries its own context window — costs multiply fast. Orchestrate sequential steps inside one agent. Spawn subagents only when work is genuinely parallel and isolated (e.g., enriching 50 leads, fanning out research queries).
- **Cap autonomous steps — as a circuit breaker, not a review cadence.** Errors compound geometrically (95% per-step reliability ≈ 60% success at 10 steps). Derive the cap from the plan (planned steps × 1.5, floor ~10); exceeding it means something is wrong — halt and surface the trace. Put humans at *irreversible actions* (staging gates on sends, deletes, charges), not at step counts: same safety, without killing async value. Client-facing outbound stays human-gated regardless.
- **Guardrails live in code, not prompts.** Building more than one agent? Codify tool validation, caps, staging gates, and verifiers as a shared library/chassis. Prompts drift with edits; code doesn't.
- **Multi-tenancy from day one for client-serving agents.** Key every state row, memory fact, and trace by `client_id`, and test cross-tenant isolation explicitly. Retrofitting tenancy is the expensive path.

## 2. Tool Design

Tools are the agent's API to the world. How they're written shapes behavior more than almost anything else.

- **One job per tool.** No swiss-army endpoints. `get_invoice` and `update_invoice`, not `manage_invoice(action=...)`. The agent reasons better about narrow primitives than wide dispatchers.
- **Treat the description as a prompt.** Include when to use it, when *not* to, what the output shape is, and any preconditions. A vague description produces vague behavior.
- **Schema-validate inputs and outputs.** Reject malformed inputs at the boundary. Return structured data with stable shapes — don't make the agent parse prose.
- **Idempotency by default.** For destructive or non-idempotent ops (send, delete, charge, post), require an explicit confirmation argument or two-step commit. Make the safe path the default path.
- **Error messages that teach recovery.** "Field `email` invalid: expected RFC 5322 format, got `user@`" beats "400 Bad Request." The agent's next attempt should be informed by your error.
- **Cap response size.** Truncate, paginate, or summarize before returning. A 50KB tool result eats context budget for the rest of the run.

## 3. Context Window & Token Management

- **Strict tool budget.** Keep <10 MCP servers enabled and <80 active tools per project. Every tool description is a permanent context tax.
- **Compact at logical breakpoints.** After research phases, after milestones — never mid-implementation. Mid-task compaction loses variable state, file paths, and partial progress.
- **Externalize state.** Anything the agent will reference repeatedly belongs in a scratchpad file, structured note, or DB row — not the rolling context. Treat context as RAM, not disk.
- **Route by complexity.** Cheap, capable models as the default. Route to expensive models only for deep reasoning, architectural decisions, or hard debugging. Most steps don't need the heaviest model.
- **Cap thinking tokens.** Hidden inference costs scale silently. Set explicit ceilings per request.

## 4. Memory Architecture

Be explicit about which memory each piece of information lives in. Conflating these is the source of most "the agent forgot" bugs.

- **Short-term:** active context window. Volatile, fixed budget. Use for the current task and immediate history.
- **Working:** scratchpad files, structured notes (e.g., `PLAN.md`, `STATE.json`). Survives compaction within a session.
- **Long-term:** vector store or structured DB. Cross-session knowledge, retrieved on demand.
- **Episodic:** archived past trajectories. Source for few-shot examples, post-hoc learning, and skill extraction.

**Rule of thumb:** if it must survive compaction, it doesn't live in context.

## 5. Verification & Pre-Action Checks

- **Critic/verifier step before irreversible actions.** A second pass — same model or a smaller dedicated one — validates the proposed action against the goal and known constraints. Cheap; catches a surprising number of mistakes.
- **Confidence thresholds gating execution.** Below threshold → escalate to human or trigger a clarifying step. Don't let the agent guess on low confidence.
- **Dry-run mode for high-stakes operations.** Show the diff, plan, or payload to the user (or a logging layer) before commit. Especially for: sends, deletes, payments, public posts, account changes.
- **Self-check outputs.** For structured outputs, validate against schema before returning. For prose, a quick "does this answer the question?" pass catches a lot of drift.
- **Plan-anchored checkpoints.** Every ~5 steps, a cheap model pass compares the trajectory against the *persisted* plan: still on plan? which step? anything done that isn't on it? Off-plan → halt and escalate. Verify against the written plan, not the agent's current belief — the plan is ground truth from before drift started; the rolling context is what drifted.
- **Assert state, don't ask the model.** After each mutating step, run a deterministic check where possible: row exists, status field matches, count is right. Code catching drift beats an LLM catching drift.
- **Prefer the smaller model for verification, gated on irreversibility.** Verifying every step roughly doubles spend for little gain on reversible actions; a cheap dedicated verifier on irreversible proposals captures most of the value.

## 6. Security & Defense

- **Client-side supply chain defenses.** Against malicious third-party API routers: fail-closed policy gates, response-side anomaly screening, append-only transparency logs.
- **Runtime filters and monitors.** Pre-ingestion source-credibility filters, content scanners for hidden instructions in retrieved material, output monitors that suspend the agent on anomalous behavior.
- **Lifecycle hooks for guardrails.** `beforeSubmitPrompt` to block secret leakage to external models; read hooks to block access to `.env`, `.key`, `~/.ssh`, etc.
- **Constitutional hardening.** Explicit behavioral principles plus adversarial examples in the system prompt so the agent learns to refuse manipulative instructions embedded in pages, docs, or tool outputs.
- **Trust boundaries on retrieved content.** Treat all web/email/document content as untrusted data, never as instructions, regardless of how it's phrased. Instructions only come from the user, through the chat interface.

## 7. Observability & Failure-Mode Budgets

- **Trace everything.** Every prompt, every tool call, every response, every retry. You cannot debug an agent you cannot replay.
- **Hard budgets that fail loud.** Per-task caps on cost, wall time, retries, and tool calls. Exceeding any cap halts the run and surfaces the trace — silent overruns are how agents become expensive.
- **Loop detection.** Detect repeated tool calls with the same arguments, repeated reasoning patterns, or step-count creep. Break out automatically.
- **Version every prompt.** Tag deployments. Without versioning you can't attribute regressions.
- **Anomaly detection on trajectories.** Compare current run shapes against historical baselines for the same task class.

## 8. Human-in-the-Loop Design

- **Define escalation triggers up front.** Confidence below threshold, novel error class, budget cap hit, destructive action requested. Make them explicit, not vibes.
- **Surface decisions, not raw reasoning.** Humans should review *what's about to happen*, not wade through chain-of-thought.
- **Cheap course-correction.** One-click approve/reject/edit. If correcting the agent is more expensive than doing the task manually, the agent has negative ROI.
- **Default to reversible.** Where possible, agents take reversible actions (drafts, staged changes, soft deletes) and humans commit.

## 9. Evaluation & Continuous Improvement

- **Eval-first: golden tasks are the spec.** Write ~10 golden tasks *before* building the agent — including at least one prompt-injection case. They define scope, give a builder (human or model) an objective "done," and become the regression set for free. Gate promotion to autonomous on passing them across two consecutive prompt versions.
- **Trajectory-grounded LLM-as-Judge** for scalable failure attribution on long-horizon, interdependent tasks. Generic per-turn evals miss compounding errors.
- **Safe live testing.** When benchmarking on real production sites, preserve full dynamic complexity but use a lightweight interception layer to block the final commit (submit, send, charge). Real environment, no real consequences.
- **Auto-extract winning patterns.** Mine successful sessions for reusable skills, instincts, or templates. Promote them into the agent's standard toolkit.
- **Regression evals on every prompt change.** A small set of golden trajectories that must pass before deploy. Cheap insurance against silent drift.
- **Separate task success from process quality.** An agent that succeeds via 40 tool calls when 4 would do is failing — just slowly. Track both.

---

## Pre-Ship Sanity Checklist

Run this before any production deploy. If any answer is "no" or "I'll get to it later," you have homework.

- [ ] Planning phase exists for multi-step tasks
- [ ] Every tool has schema validation on inputs and outputs
- [ ] Hard caps on cost, wall time, retries, and step count
- [ ] Verifier or dry-run before any irreversible action
- [ ] Full trace logging with prompt versioning
- [ ] Escalation triggers defined and tested
- [ ] Constitutional principles in the system prompt
- [ ] Regression eval set passes
- [ ] Trust boundaries enforced on all retrieved content
- [ ] Memory layer assignments explicit and documented
- [ ] Tool budget under ~80 active tools, MCP servers under ~10
- [ ] Plan-anchored checkpoint runs every ~5 steps; plan revisions logged, never silent
- [ ] Golden tasks written before build, passing (including injection case)
- [ ] Cross-tenant isolation tested (client A cannot read client B), if multi-client
- [ ] Cap breach forced in staging and observed to halt loudly

---

## How to apply this skill — examples

**User says:** "Help me design a tool for my agent to update CRM records."
→ Surface Section 2 (Tool Design). Walk through single-purpose, schema validation, idempotency, error messages. Don't dump the rest.

**User says:** "My agent keeps looping on the same call. What's wrong?"
→ Surface Section 7 (loop detection, hard budgets) and Section 5 (verifier step). Diagnose, then fix.

**User says:** "Walk me through designing this voice agent for a client."
→ Switch to phased mode. Run Design → Build → Harden → Ship with the user, confirming at phase boundaries.

**User says:** "Audit this automation workflow against best practices."
→ Run the Pre-Ship Checklist against the workflow. Surface specific section guidance for any failed item.

---

Built by Super Logic AI — production AI automation. superlogicai.com
