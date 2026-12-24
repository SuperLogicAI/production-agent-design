/**
 * decision_log.v1 reference adapter — zero dependencies.
 *
 * Usage:
 *   const log = createDecisionLogger({ endpoint, secret, agent, promptVersion });
 *   const run = log.run("inbound_call");
 *
 *   const rec = await run.step({
 *     decision: "Book the 9:00 AM Thursday slot for the caller",
 *     inputs_cited: ["crm:person/123", "kb:hours.md#L4"],
 *     action: { tool: "create_event", args: { start: "..." } },
 *     reversible: false,
 *     gates: [{ rule: "business_hours", pass: true }],
 *   });
 *   const t0 = Date.now();
 *   const event = await createEvent(...);          // the real tool call
 *   await run.outcome(rec, {                       // read back real state, never ask the model
 *     verified: Boolean(event.id), state: { event_id: event.id },
 *   }, { latency_ms: Date.now() - t0 });
 *
 * Logging never throws and never waits past `timeoutMs`: an audit-log outage
 * must not take down the agent. It is still awaited, because serverless
 * runtimes drop un-awaited requests. Failures go to stderr, or to onError.
 */

// Known limit: this is a key-name denylist. It misses names, free text, and unlisted keys;
// switch to a per-tool allowlist if args carry more than IDs and settings.
const SENSITIVE_KEY =
  /pass(w|code|phrase|port|$)|secret|token(?!s)|keys?$|ssn|dob|birth|card|cvv|phone|mobile|email|address|^(to|from|cc|bcc)$/i;

/** Redact known-sensitive values at write time. Deletion is a backstop; not storing is the control. */
export function redact(value, depth = 0) {
  if (value == null) return value;
  if (depth > 6) return "[redacted:depth]"; // too deep to inspect, so don't store it
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value !== "object") return value;

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(k) && v != null && typeof v !== "boolean") {
      out[k] = "[redacted]"; // any type: numeric phones and nested address objects leak too
    } else {
      out[k] = redact(v, depth + 1);
    }
  }
  return out;
}

export function createDecisionLogger({
  endpoint,
  secret,
  agent,
  promptVersion,
  model,
  extra = {},          // host fields injected into every record, e.g. { client_id }
  onError = null,
  timeoutMs = 2000,
  fetchImpl = globalThis.fetch,
}) {
  if (!endpoint) throw new Error("createDecisionLogger: endpoint required");
  if (!agent) throw new Error("createDecisionLogger: agent required");

  async function send(record) {
    try {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(secret ? { "x-webhook-secret": secret } : {}),
        },
        body: JSON.stringify(record),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`decision log ${res.status}`);
    } catch (err) {
      // Never let audit logging break the agent.
      if (onError) onError(err, record);
      else console.error("[decision-log]", err?.message ?? err);
    }
  }

  return {
    run(trigger, runId = crypto.randomUUID()) {
      let step = 0;
      return {
        run_id: runId,
        // Call BEFORE the side effect. latency_ms and cost_usd come from the
        // caller: only it knows how long the real tool call took.
        async step(fields) {
          const record = {
            spec: "decision_log.v1",
            run_id: runId,
            step: step++,
            ts: new Date().toISOString(),
            agent,
            prompt_version: promptVersion,
            model,
            trigger,
            reversible: true,
            human: "auto",
            ...extra,
            ...fields,
            action: fields.action
              ? { ...fields.action, args: redact(fields.action.args) }
              : undefined,
          };
          await send(record);
          return record;
        },
        // Call AFTER it. Appends a second record with the same step; nothing is updated.
        async outcome(prior, outcome, fields = {}) {
          const record = {
            spec: prior.spec,
            run_id: prior.run_id,
            step: prior.step,
            ts: new Date().toISOString(),
            agent: prior.agent,
            prompt_version: prior.prompt_version,
            model: prior.model,
            trigger: prior.trigger,
            decision: prior.decision,
            reversible: prior.reversible,
            ...extra,
            ...fields,
            outcome: { ...outcome, state: redact(outcome.state) },
          };
          await send(record);
          return record;
        },
      };
    },
  };
}
