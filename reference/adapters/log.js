/**
 * decision_log.v1 reference adapter — zero dependencies.
 *
 * Usage:
 *   const log = createDecisionLogger({ endpoint, secret, agent, promptVersion });
 *   const run = log.run("inbound_call");
 *
 *   await run.step({
 *     decision: "Book the 9:00 AM Thursday slot for the caller",
 *     inputs_cited: ["crm:person/123", "kb:hours.md#L4"],
 *     action: { tool: "create_event", args: { start: "..." } },
 *     reversible: false,
 *     gates: [{ rule: "business_hours", pass: true }],
 *     latency_ms: Date.now() - t0,   // time the tool call, not the log write
 *   });
 *
 * Logging is fire-and-forget on purpose: an audit-log outage must never take
 * down the agent. Failures go to stderr and to onError if supplied.
 */

const SENSITIVE_KEY = /pass|secret|token|key|ssn|dob|card|cvv|phone|email|address/i;

/** Redact known-sensitive values at write time. Deletion is a backstop; not storing is the control. */
export function redact(value, depth = 0) {
  if (depth > 6 || value == null) return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value !== "object") return value;

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(k) && typeof v === "string") {
      out[k] = `[redacted:${v.length}]`;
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
        // Pass latency_ms/cost_usd in `fields` — only the caller knows how long
        // the actual tool call took. Timing it here would measure the logger.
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
      };
    },
  };
}
