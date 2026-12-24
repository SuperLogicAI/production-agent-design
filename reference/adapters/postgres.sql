-- decision_log.v1 — reference Postgres schema.
-- Tenancy columns (client_id / org_id) are host-system concerns; add your own.
-- The append-only guarantee is enforced by GRANT, not by convention.

create table if not exists agent_decisions (
  id             uuid primary key default gen_random_uuid(),

  -- host tenancy — replace with your own foreign key
  -- Use RESTRICT, never CASCADE: a cascading delete runs with the table owner's
  -- rights, so deleting one client would erase their audit log despite the grants.
  -- client_id   uuid not null references clients(id) on delete restrict,

  run_id         text not null,
  step           int  not null,
  ts             timestamptz not null default now(),

  agent          text not null,
  prompt_version text,
  model          text,
  trigger        text,

  inputs_cited   text[],
  decision       text not null,
  action         jsonb,
  reversible     boolean not null default true,
  gates          jsonb,
  not_done       text,
  confidence     numeric(4,3),
  outcome        jsonb,
  human          text not null default 'auto',

  cost_usd       numeric(10,4),
  latency_ms     int,

  supersedes     uuid references agent_decisions(id),
  created_at     timestamptz not null default now()
);

create index if not exists agent_decisions_run_idx      on agent_decisions (run_id, step);
create index if not exists agent_decisions_ts_idx       on agent_decisions (ts desc);
create index if not exists agent_decisions_escalated_ix on agent_decisions (ts desc) where human <> 'auto';
create index if not exists agent_decisions_declined_ix  on agent_decisions (ts desc) where not_done is not null;

-- ---------------------------------------------------------------
-- Append-only. Row-level security alone is not enough: privileged
-- roles bypass RLS but are still bound by table grants.
--
-- Revoke TRUNCATE explicitly. It is not covered by DELETE, it is not
-- gated by RLS, and it empties the entire audit log in one statement.
-- Revoking UPDATE and DELETE while leaving TRUNCATE granted is the
-- most common way this control is silently defeated.
--
-- Revoke TRIGGER too: a trigger on the table can mutate rows on write.
-- ---------------------------------------------------------------
revoke update, delete, truncate, trigger, references on agent_decisions from public;
-- Repeat explicitly for every role your app connects as. Platform roles
-- (Supabase anon/authenticated/service_role, Hasura, PostgREST) are often
-- granted ALL by default privileges and are NOT covered by `from public`:
-- revoke update, delete, truncate, trigger, references on agent_decisions
--   from anon, authenticated, service_role;

-- Then grant back only what the app needs. Readers get SELECT (RLS narrows
-- it further); exactly one writer role gets INSERT. Nothing gets UPDATE.
-- grant select on agent_decisions to authenticated;
-- grant select, insert on agent_decisions to service_role;

-- Verify — this must return zero rows for every non-owner role:
--   select grantee, privilege_type from information_schema.role_table_grants
--   where table_name = 'agent_decisions'
--     and privilege_type in ('UPDATE','DELETE','TRUNCATE');
--
-- Then prove it, as the app's role rather than the table owner (owners are
-- never bound by grants, so testing as owner always falsely succeeds):
--   set role service_role;
--   update agent_decisions set decision = 'tampered' where id = '<canary>';
--   -- must raise: permission denied for table agent_decisions
--   reset role;

-- ---------------------------------------------------------------
-- Retention: minimize at write time; this is only a backstop.
-- Keeps the audit value (decision, gates, not_done, cost) forever,
-- drops the high-PII payloads on a schedule.
-- ---------------------------------------------------------------
-- SECURITY INVOKER (the default) plus a pinned search_path: a mutable
-- search_path on a function lets a caller shadow `agent_decisions` with their
-- own table and redirect the write.
create or replace function redact_old_decisions(retain_days int default 90)
returns int
language sql
security invoker
set search_path = pg_catalog, public
as $$
  with victims as (
    select id from agent_decisions
    where ts < now() - make_interval(days => retain_days)
      and (action is not null or outcome is not null or inputs_cited is not null)
  ),
  -- UPDATE is revoked above for app roles; run this as the table owner.
  redacted as (
    update agent_decisions d
       set action = null, outcome = null, inputs_cited = null
      from victims v where d.id = v.id
    returning 1
  )
  select count(*)::int from redacted;
$$;

-- Schedule nightly (pg_cron):
-- select cron.schedule('redact-decisions','0 3 * * *', $$select redact_old_decisions(90)$$);
