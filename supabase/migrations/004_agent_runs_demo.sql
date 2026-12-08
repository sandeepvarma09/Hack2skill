-- Lost & Found AI Detective: agent activity log + demo data flag
-- Run after 001, 002 and 003 in Supabase SQL Editor. Safe to re-run.

-- One row per real agent invocation, written by the orchestrator.
-- Summaries are sanitised on the server: no private details, expected
-- answers, claim codes, keys or image bytes are ever stored here.
create table if not exists public.agent_runs (
  id             uuid primary key default gen_random_uuid(),
  workflow_id    uuid not null,
  agent          text not null check (agent in ('orchestrator', 'vision', 'detective', 'verification', 'recovery')),
  operation      text not null,
  item_id        uuid null references public.items (id) on delete cascade,
  match_id       uuid null references public.matches (id) on delete cascade,
  status         text not null check (status in ('started', 'ok', 'failed', 'skipped')),
  input_summary  jsonb not null default '{}'::jsonb,
  output_summary jsonb not null default '{}'::jsonb,
  error          text null,
  model          text null,
  duration_ms    int null,
  created_at     timestamptz not null default now()
);
create index if not exists agent_runs_item_idx on public.agent_runs (item_id, created_at);
create index if not exists agent_runs_match_idx on public.agent_runs (match_id, created_at);
create index if not exists agent_runs_created_idx on public.agent_runs (created_at desc);

alter table public.agent_runs enable row level security;
-- No policies: server (service role) only.

-- Seeded demo records are flagged so they can be labelled and cleaned up.
alter table public.items
  add column if not exists is_demo  boolean not null default false,
  add column if not exists demo_key text null;
create unique index if not exists items_demo_key_idx on public.items (demo_key) where demo_key is not null;
