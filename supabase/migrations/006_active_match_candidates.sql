-- The Detective Agent searches only active reports of the opposite type within a date range.
create index if not exists items_active_type_reported_idx
  on public.items (item_type, reported_at)
  where status in ('open', 'matched');
