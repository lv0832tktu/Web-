-- Same transaction and owner lock as the existing M3 budget reservation.
create or replace function public.studio_reserve_creative_generation(
  p_owner uuid, p_job uuid, p_job_cap integer, p_project_cap integer, p_daily_cap integer
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  target public.studio_image_jobs;
  attempts integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 0));
  select * into target from public.studio_image_jobs
    where owner_id = p_owner and id = p_job and status = 'quoted';
  if target.id is null or target.plan->>'sectionId' is null then return false; end if;

  select count(*) into attempts from public.studio_image_jobs
    where owner_id = p_owner and project_id = target.project_id and reserved_at is not null
      and plan->>'sectionId' = target.plan->>'sectionId';
  if attempts >= 12 then return false; end if;
  return public.studio_reserve_generation(p_owner, p_job, p_job_cap, p_project_cap, p_daily_cap);
end;
$$;

revoke all on function public.studio_reserve_creative_generation(uuid,uuid,integer,integer,integer) from public, anon, authenticated;
grant execute on function public.studio_reserve_creative_generation(uuid,uuid,integer,integer,integer) to service_role;
