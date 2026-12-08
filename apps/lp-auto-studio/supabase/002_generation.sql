create table public.studio_image_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null,
  plan jsonb not null,
  prompt text not null,
  model text not null,
  provider text not null check (provider in ('openai', 'replicate')),
  estimate integer not null check (estimate > 0),
  status text not null default 'quoted'
    check (status in ('quoted', 'running', 'succeeded', 'failed', 'cancelled')),
  created_at timestamptz not null default now(),
  reserved_at timestamptz,
  provider_job_id text,
  report jsonb,
  failure text
);

create index studio_jobs_owner_project_idx on public.studio_image_jobs(owner_id, project_id, created_at desc);
alter table public.studio_image_jobs enable row level security;
revoke all on public.studio_image_jobs from anon, authenticated;
grant select, insert, update, delete on public.studio_image_jobs to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-image-results', 'studio-image-results', false, 24000000, array['image/webp']);

create or replace function public.studio_reserve_generation(
  p_owner uuid, p_job uuid, p_job_cap integer, p_project_cap integer, p_daily_cap integer
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  job public.studio_image_jobs;
  project_total bigint;
  daily_total bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 0));
  select * into job from public.studio_image_jobs
    where owner_id = p_owner and id = p_job and status = 'quoted'
      and created_at > now() - interval '10 minutes';
  if job.id is null or job.estimate > p_job_cap then return false; end if;

  update public.studio_image_jobs set status = 'failed', failure = 'ジョブの実行期限を超えました。'
    where owner_id = p_owner and status = 'running' and reserved_at < now() - interval '6 minutes';

  if exists (select 1 from public.studio_image_jobs where owner_id = p_owner and status = 'running')
    then return false;
  end if;

  select coalesce(sum(estimate) filter (where project_id = job.project_id), 0),
         coalesce(sum(estimate) filter (where reserved_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'), 0)
    into project_total, daily_total
  from public.studio_image_jobs where owner_id = p_owner and reserved_at is not null;
  if project_total + job.estimate > p_project_cap or daily_total + job.estimate > p_daily_cap
    then return false;
  end if;

  update public.studio_image_jobs set status = 'running', reserved_at = now()
    where id = p_job and owner_id = p_owner and status = 'quoted';
  return found;
end;
$$;

revoke all on function public.studio_reserve_generation(uuid, uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.studio_reserve_generation(uuid, uuid, integer, integer, integer) to service_role;
