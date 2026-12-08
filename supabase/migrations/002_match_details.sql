-- Lost & Found AI Detective: match scoring details (Detective Agent)
-- Run after 001_init.sql in Supabase SQL Editor. Safe to re-run.

alter table public.matches
  add column if not exists score_breakdown    jsonb   not null default '{}'::jsonb,
  add column if not exists matching_reasons   jsonb   not null default '[]'::jsonb,
  add column if not exists scoring_version    text    not null default 'v1',
  add column if not exists confidence_label   text    not null default 'low'
    check (confidence_label in ('high', 'medium', 'low')),
  add column if not exists coverage           numeric(3, 2) not null default 1
    check (coverage between 0 and 1),
  -- 'ai' = explanation written by Gemini; 'template' = generated without AI.
  add column if not exists explanation_source text    not null default 'template'
    check (explanation_source in ('ai', 'template')),
  add column if not exists updated_at         timestamptz not null default now();

create index if not exists matches_score_idx on public.matches (matching_score desc);
