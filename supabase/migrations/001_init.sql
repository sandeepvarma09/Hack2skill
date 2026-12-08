-- Lost & Found AI Detective: initial schema
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to re-run.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- items: public information about each lost or found report
-- ---------------------------------------------------------------------------
create table if not exists public.items (
  id            uuid primary key default gen_random_uuid(),
  -- Nullable for now: authentication is not built yet. Later this will
  -- reference auth.users(id).
  user_id       uuid null,
  item_type     text not null check (item_type in ('lost', 'found')),
  item_name     text not null check (char_length(item_name) between 2 and 80),
  category      text not null check (category in (
                  'electronics', 'bags', 'wallets_cards', 'keys', 'id_documents',
                  'clothing', 'books_stationery', 'accessories', 'other')),
  description   text not null check (char_length(description) between 10 and 1000),
  color         text not null,
  brand         text null,
  location      text not null,
  latitude      double precision null check (latitude between -90 and 90),
  longitude     double precision null check (longitude between -180 and 180),
  reported_at   timestamptz not null,
  image_url     text null,
  ai_analysis   jsonb not null default '{}'::jsonb,
  status        text not null default 'open'
                  check (status in ('open', 'matched', 'verifying', 'recovered', 'closed')),
  created_at    timestamptz not null default now()
);

create index if not exists items_type_status_created_idx
  on public.items (item_type, status, created_at desc);

-- ---------------------------------------------------------------------------
-- item_private_details: ownership secrets, kept in a SEPARATE table so that
-- no public query on items can ever include them.
-- ---------------------------------------------------------------------------
create table if not exists public.item_private_details (
  item_id         uuid primary key references public.items (id) on delete cascade,
  private_details jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- matches: candidate pairs produced by the Detective Agent
-- ---------------------------------------------------------------------------
create table if not exists public.matches (
  id                   uuid primary key default gen_random_uuid(),
  lost_item_id         uuid not null references public.items (id) on delete cascade,
  found_item_id        uuid not null references public.items (id) on delete cascade,
  matching_score       numeric(5, 2) not null check (matching_score between 0 and 100),
  matching_explanation text not null default '',
  verification_status  text not null default 'pending'
                         check (verification_status in ('pending', 'in_progress', 'verified', 'rejected')),
  recovery_status      text not null default 'not_started'
                         check (recovery_status in ('not_started', 'in_progress', 'recovered', 'cancelled')),
  created_at           timestamptz not null default now(),
  unique (lost_item_id, found_item_id),
  check (lost_item_id <> found_item_id)
);

create index if not exists matches_lost_item_idx on public.matches (lost_item_id);
create index if not exists matches_found_item_idx on public.matches (found_item_id);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- The service-role key (server only) bypasses RLS. All writes go through the
-- Next.js API routes, which use that key after validating input.
-- ---------------------------------------------------------------------------
alter table public.items enable row level security;
alter table public.item_private_details enable row level security;
alter table public.matches enable row level security;

-- items: anyone may READ public item fields. No insert/update/delete policy,
-- so the browser (anon/authenticated keys) cannot write.
drop policy if exists "items are publicly readable" on public.items;
create policy "items are publicly readable"
  on public.items for select
  to anon, authenticated
  using (true);

-- item_private_details: RLS on and NO policies = deny all to anon and
-- authenticated. Only the server (service role) can read or write.

-- matches: RLS on and NO policies for now = server-only access. Matches
-- are served through API routes that decide what each user may see.

-- ---------------------------------------------------------------------------
-- Storage: public-read bucket for item photos (5 MB, jpg/png/webp).
-- No storage.objects policies for anon: uploads happen only on the server.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-images', 'item-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
