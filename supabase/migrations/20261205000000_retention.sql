-- Track report download time and support 7-day post-download file cleanup
-- while preserving the visit completion record.

alter table public.visits
  add column if not exists report_downloaded_at timestamptz,
  add column if not exists files_cleaned_at timestamptz;

create or replace function public.mark_report_downloaded(p_visit uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.visits
     set report_downloaded_at = coalesce(report_downloaded_at, now())
   where id = p_visit and status = 'submitted';
$$;

-- Returns photo storage paths and visit IDs eligible for 7-day cleanup,
-- marks files_cleaned_at, and deletes visit_photos rows while keeping the
-- visits completion record intact.
create or replace function public.cleanup_expired_visit_files(p_days integer default 7)
returns table (visit_id uuid, photo_paths text[])
language plpgsql security definer set search_path = ''
as $$
declare
  v record;
  v_paths text[];
begin
  for v in
    select id
      from public.visits
     where status = 'submitted'
       and report_downloaded_at is not null
       and files_cleaned_at is null
       and report_downloaded_at <= now() - make_interval(days => greatest(p_days, 1))
  loop
    select coalesce(array_agg(storage_path), '{}') into v_paths
      from public.visit_photos
     where visit_photos.visit_id = v.id;

    delete from public.visit_photos where visit_photos.visit_id = v.id;
    update public.visits set files_cleaned_at = now() where id = v.id;

    visit_id := v.id;
    photo_paths := v_paths;
    return next;
  end loop;
end;
$$;

revoke execute on function public.mark_report_downloaded(uuid), public.cleanup_expired_visit_files(integer)
  from public, anon, authenticated;
grant execute on function public.mark_report_downloaded(uuid), public.cleanup_expired_visit_files(integer)
  to service_role;
