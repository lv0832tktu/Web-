create table public.studio_projects (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  document jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, id)
);

alter table public.studio_projects enable row level security;

revoke all on public.studio_projects from anon, authenticated;
grant select, insert, update, delete on public.studio_projects to authenticated;

create policy "Users manage their own studio projects"
on public.studio_projects
for all to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
