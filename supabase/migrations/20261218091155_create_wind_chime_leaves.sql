create table public.wind_chime_leaves (
  id uuid primary key,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  leaf_id text not null check (leaf_id in ('bamboo', 'cherry', 'maple', 'ginkgo')),
  created_at timestamptz not null default now()
);

create index wind_chime_leaves_recent on public.wind_chime_leaves (created_at desc, id desc);
create index wind_chime_leaves_author on public.wind_chime_leaves (author_id);
alter table public.wind_chime_leaves enable row level security;
revoke all on public.wind_chime_leaves from public, anon, authenticated;
grant select (id, leaf_id, created_at) on public.wind_chime_leaves to anon, authenticated;
grant insert (id, leaf_id) on public.wind_chime_leaves to authenticated;

create policy read_decorations on public.wind_chime_leaves
  for select to anon, authenticated using (true);
create policy hang_own_leaf on public.wind_chime_leaves
  for insert to authenticated with check (author_id = (select auth.uid()));
