-- Lost & Found AI Detective: verification + recovery workflow
-- Run after 001 and 002 in Supabase SQL Editor. Safe to re-run.
-- Every table here has RLS enabled and NO policies: only the server
-- (service-role key) can read or write them.

-- Workflow state on matches. workflow_status is the single source of truth;
-- verification_status / recovery_status are mirrors kept in sync by the server.
alter table public.matches
  add column if not exists workflow_status text not null default 'potential_match'
    check (workflow_status in ('potential_match', 'verification_pending', 'verification_passed',
                               'manual_review', 'recovery_in_progress', 'recovered', 'rejected')),
  add column if not exists attempts_used int not null default 0 check (attempts_used >= 0),
  add column if not exists max_attempts  int not null default 3 check (max_attempts > 0),
  add column if not exists locked_until  timestamptz null,
  add column if not exists workflow_note text null,
  add column if not exists updated_at    timestamptz not null default now();

-- Claim code for the lost-item reporter (stand-in for user accounts).
-- Only a SHA-256 hash is stored, in the private table.
alter table public.item_private_details
  add column if not exists claim_code_hash text null;

-- Questions shown to the claimant. NO expected answers here.
create table if not exists public.verification_questions (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references public.matches (id) on delete cascade,
  question    text not null,
  answer_type text not null default 'free_text',
  position    int  not null default 0,
  generated_by text not null default 'ai' check (generated_by in ('ai', 'template')),
  created_at  timestamptz not null default now()
);
create index if not exists verification_questions_match_idx on public.verification_questions (match_id, position);

-- Expected answers. Server only; never sent to any browser.
create table if not exists public.verification_secrets (
  question_id       uuid primary key references public.verification_questions (id) on delete cascade,
  expected_answer   text  not null,
  accepted_variants jsonb not null default '[]'::jsonb,
  source_field      text  null,
  created_at        timestamptz not null default now()
);

-- Answer attempts. Stores the outcome only, never the expected answers.
create table if not exists public.verification_attempts (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references public.matches (id) on delete cascade,
  claimant_ref text not null,
  summary     jsonb not null default '{}'::jsonb,
  result      text not null check (result in ('passed', 'failed', 'uncertain')),
  score       numeric(4, 3) not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists verification_attempts_match_idx on public.verification_attempts (match_id, created_at desc);

-- Activity log for every workflow transition.
create table if not exists public.recovery_events (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches (id) on delete cascade,
  item_id    uuid null references public.items (id) on delete cascade,
  event_type text not null,
  actor      text not null check (actor in ('system', 'claimant', 'admin')),
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists recovery_events_match_idx on public.recovery_events (match_id, created_at);

-- In-app notifications (no email provider configured).
create table if not exists public.notifications (
  id            uuid primary key default gen_random_uuid(),
  match_id      uuid null references public.matches (id) on delete cascade,
  recipient_ref text not null,
  channel       text not null default 'in_app',
  title         text not null,
  body          text not null,
  read_at       timestamptz null,
  created_at    timestamptz not null default now()
);
create index if not exists notifications_recipient_idx on public.notifications (recipient_ref, created_at desc);

alter table public.verification_questions enable row level security;
alter table public.verification_secrets   enable row level security;
alter table public.verification_attempts  enable row level security;
alter table public.recovery_events        enable row level security;
alter table public.notifications          enable row level security;
-- Intentionally no policies on these five tables: deny all to anon/authenticated.
