-- Madi Foundation school visit app: schema, access policies, storage.
-- Timestamps are stored as timestamptz (UTC); the app displays them in Asia/Kolkata.

-- ---------------------------------------------------------------------------
-- Foundation membership (authorization is separate from Google sign-in)
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('admin', 'resource_person', 'viewer');

create table public.members (
  email        text primary key check (email = lower(btrim(email)) and email <> ''),
  role         public.member_role not null default 'viewer',
  display_name text,
  -- Account-scoped NSNOP portal link. It contains resource-person identifiers,
  -- so it lives here instead of in code or public env vars.
  nsnop_url    text check (nsnop_url is null or nsnop_url ~* '^https://'),
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

-- Role of the signed-in user, or null when they are not an active member.
-- Uses auth.users so only confirmed emails count.
create or replace function public.current_member_role()
returns public.member_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.members m
  join auth.users u on lower(u.email) = m.email
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
    and m.active
$$;

create or replace function public.current_user_email()
returns text language sql stable security definer set search_path = ''
as $$ select lower(u.email) from auth.users u where u.id = auth.uid() $$;

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = ''
as $$ select public.current_member_role() is not null $$;

create or replace function public.can_record_visits()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(public.current_member_role() in ('admin', 'resource_person'), false) $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(public.current_member_role() = 'admin', false) $$;

-- ---------------------------------------------------------------------------
-- School directory: District -> Block -> Cluster -> School
-- ---------------------------------------------------------------------------
create table public.districts (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table public.blocks (
  id          uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id) on delete restrict,
  name        text not null,
  unique (district_id, name)
);

create table public.clusters (
  id       text primary key,            -- workbook "Cluster ID"
  block_id uuid not null references public.blocks(id) on delete restrict,
  name     text not null
);

create table public.brtes (
  id    uuid primary key default gen_random_uuid(),
  name  text not null,
  phone text not null default '',
  unique (name, phone)
);

create table public.schools (
  udise          text primary key check (udise ~ '^[0-9]{11}$'),
  cluster_id     text not null references public.clusters(id) on delete restrict,
  serial_no      integer,
  name           text not null,
  category       text,
  location_label text,                  -- workbook "School Locations" cell text
  map_url        text,                  -- workbook "School Locations" hyperlink
  profile_url    text,                  -- workbook "School Location" hyperlink
  distance_text  text,                  -- workbook value, preserved as written
  distance_km    numeric,               -- parsed from distance_text for sorting
  brte_id        uuid references public.brtes(id) on delete set null,
  hm_name        text,
  hm_phone       text,
  updated_at     timestamptz not null default now()
);
create index schools_cluster_idx on public.schools(cluster_id);

create table public.school_teachers (
  id                uuid primary key default gen_random_uuid(),
  udise             text not null references public.schools(udise) on delete cascade,
  name              text not null,
  phone             text,
  teacher_ref       text,
  grade_type        text,
  grade_combination text,
  source_sheet      text not null,
  source_row        integer not null
);
create index school_teachers_udise_idx on public.school_teachers(udise);

create table public.import_runs (
  id         uuid primary key default gen_random_uuid(),
  source     text not null,
  created_at timestamptz not null default now(),
  summary    jsonb not null,
  issues     jsonb not null default '[]'::jsonb
);

-- ---------------------------------------------------------------------------
-- Visits
-- ---------------------------------------------------------------------------
create type public.visit_status as enum ('in_progress', 'submitted');

create table public.visits (
  id                    uuid primary key default gen_random_uuid(),
  udise                 text not null references public.schools(udise) on delete restrict,
  recorded_by           uuid not null references auth.users(id) on delete restrict,
  status                public.visit_status not null default 'in_progress',
  visit_ref             text not null unique,
  check_in_at           timestamptz not null default now(),
  check_out_at          timestamptz,
  submitted_at          timestamptz,
  current_step          smallint not null default 1 check (current_step between 1 and 5),
  vallamai_option       text check (vallamai_option in ('brte', 'teachers')),
  vallamai_item_ids     text[] not null default '{}',
  vallamai_list_version text,
  submission_snapshot   jsonb,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (check_out_at is null or check_out_at >= check_in_at),
  check (status <> 'submitted' or (check_out_at is not null and submitted_at is not null))
);
create index visits_udise_idx on public.visits(udise);
-- One open visit per person per school: a repeated check-in resumes it.
create unique index visits_one_open_per_user_school
  on public.visits(udise, recorded_by) where status = 'in_progress';

create type public.photo_status as enum ('pending', 'uploaded');

create table public.visit_photos (
  id            uuid primary key default gen_random_uuid(),
  visit_id      uuid not null references public.visits(id) on delete cascade,
  storage_path  text not null unique,
  original_name text not null,
  content_type  text not null,
  size_bytes    bigint not null check (size_bytes > 0),
  status        public.photo_status not null default 'pending',
  created_at    timestamptz not null default now(),
  uploaded_at   timestamptz,
  check (storage_path like visit_id::text || '/%')
);
create index visit_photos_visit_idx on public.visit_photos(visit_id);

create table public.kobo_submissions (
  id               uuid primary key default gen_random_uuid(),
  asset_uid        text not null,
  submission_id    text not null,
  visit_ref        text,
  visit_id         uuid references public.visits(id) on delete set null,
  visit_type       text,
  kobo_submitted_at timestamptz,
  payload          jsonb not null,
  received_at      timestamptz not null default now(),
  last_delivery_at timestamptz not null default now(),
  delivery_count   integer not null default 1,
  unique (asset_uid, submission_id)
);
create index kobo_submissions_visit_idx on public.kobo_submissions(visit_id);

-- Directory progress per school, used for the dashboard cards and tree badges.
create view public.school_progress with (security_invoker = true) as
select s.udise,
       coalesce(bool_or(v.status = 'submitted'), false) as has_submitted,
       count(v.id) > 0 as has_started
from public.schools s
left join public.visits v on v.udise = s.udise
group by s.udise;

-- ---------------------------------------------------------------------------
-- Visit lifecycle functions (server-recorded times, safe to retry)
-- ---------------------------------------------------------------------------

-- Check in: creates the visit (start time = server now()) or returns the
-- already-open visit for this person and school, keeping its original time.
create or replace function public.start_visit(p_udise text)
returns public.visits
language plpgsql security definer set search_path = ''
as $$
declare
  v public.visits;
begin
  if not public.can_record_visits() then
    raise exception 'Not authorized to record visits' using errcode = '42501';
  end if;
  if not exists (select 1 from public.schools where udise = p_udise) then
    raise exception 'Unknown school %', p_udise using errcode = 'P0002';
  end if;

  loop
    select * into v from public.visits
     where udise = p_udise and recorded_by = auth.uid() and status = 'in_progress';
    if found then
      return v;
    end if;
    begin
      insert into public.visits (udise, recorded_by, visit_ref)
      values (p_udise, auth.uid(),
              'MV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)))
      returning * into v;
      return v;
    exception when unique_violation then
      -- Concurrent check-in or reference collision: loop and re-read.
      null;
    end;
  end loop;
end;
$$;

create or replace function public.check_out_visit(p_visit uuid)
returns public.visits
language plpgsql security definer set search_path = ''
as $$
declare
  v public.visits;
begin
  if not public.can_record_visits() then
    raise exception 'Not authorized to record visits' using errcode = '42501';
  end if;
  update public.visits
     set check_out_at = coalesce(check_out_at, now()),
         updated_at = now()
   where id = p_visit and recorded_by = auth.uid() and status = 'in_progress'
  returning * into v;
  if not found then
    select * into v from public.visits where id = p_visit and recorded_by = auth.uid();
    if not found then
      raise exception 'Visit not found' using errcode = 'P0002';
    end if;
  end if;
  return v;
end;
$$;

-- Marks a photo uploaded once its object exists in private storage.
create or replace function public.complete_photo(p_photo uuid)
returns public.visit_photos
language plpgsql security definer set search_path = ''
as $$
declare
  p public.visit_photos;
begin
  select ph.* into p
    from public.visit_photos ph
    join public.visits v on v.id = ph.visit_id
   where ph.id = p_photo and v.recorded_by = auth.uid();
  if not found or not public.can_record_visits() then
    raise exception 'Photo not found' using errcode = 'P0002';
  end if;
  if p.status = 'uploaded' then
    return p;
  end if;
  if not exists (select 1 from storage.objects o
                  where o.bucket_id = 'visit-photos' and o.name = p.storage_path) then
    raise exception 'Upload not found in storage' using errcode = 'P0002';
  end if;
  update public.visit_photos
     set status = 'uploaded', uploaded_at = now()
   where id = p_photo
  returning * into p;
  return p;
end;
$$;

-- Final submission. Re-checks the rules the server already validated and is a
-- no-op when the visit is already submitted.
create or replace function public.submit_visit(p_visit uuid, p_snapshot jsonb)
returns public.visits
language plpgsql security definer set search_path = ''
as $$
declare
  v public.visits;
begin
  if not public.can_record_visits() then
    raise exception 'Not authorized to record visits' using errcode = '42501';
  end if;
  select * into v from public.visits
   where id = p_visit and recorded_by = auth.uid() for update;
  if not found then
    raise exception 'Visit not found' using errcode = 'P0002';
  end if;
  if v.status = 'submitted' then
    return v;
  end if;
  if v.check_out_at is null then
    raise exception 'step:5 Check out before submitting' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.visit_photos where visit_id = p_visit and status = 'pending') then
    raise exception 'step:2 Photo uploads are still pending' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.visit_photos where visit_id = p_visit and status = 'uploaded') then
    raise exception 'step:2 Add at least one photo' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.kobo_submissions where visit_id = p_visit) then
    raise exception 'step:3 Classroom visit responses not received yet' using errcode = 'P0001';
  end if;
  if v.vallamai_option is null then
    raise exception 'step:4 Choose a Vallamai option' using errcode = 'P0001';
  end if;

  update public.visits
     set status = 'submitted',
         submitted_at = now(),
         current_step = 5,
         submission_snapshot = p_snapshot,
         updated_at = now()
   where id = p_visit
  returning * into v;
  return v;
end;
$$;

-- Webhook delivery (service role only). Duplicate deliveries of the same
-- Kobo submission are counted but never stored twice.
create or replace function public.record_kobo_submission(
  p_asset_uid text,
  p_submission_id text,
  p_visit_ref text,
  p_visit_type text,
  p_submitted_at timestamptz,
  p_payload jsonb
)
returns table (kobo_row_id uuid, matched_visit_id uuid, duplicate boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  v_visit uuid;
  v_row public.kobo_submissions;
begin
  select id into v_visit from public.visits where visit_ref = p_visit_ref;

  insert into public.kobo_submissions
    (asset_uid, submission_id, visit_ref, visit_id, visit_type, kobo_submitted_at, payload)
  values
    (p_asset_uid, p_submission_id, p_visit_ref, v_visit, p_visit_type, p_submitted_at, p_payload)
  on conflict (asset_uid, submission_id) do nothing
  returning * into v_row;

  if found then
    return query select v_row.id, v_row.visit_id, false;
    return;
  end if;

  update public.kobo_submissions k
     set delivery_count = k.delivery_count + 1,
         last_delivery_at = now(),
         -- attach later if the visit reference was fixed up after delivery
         visit_id = coalesce(k.visit_id, v_visit)
   where k.asset_uid = p_asset_uid and k.submission_id = p_submission_id
  returning * into v_row;
  return query select v_row.id, v_row.visit_id, true;
end;
$$;

-- Directory import (service role only): one transaction, safe to rerun.
-- payload: { source, districts:[{name, blocks:[{name, clusters:[{id,name}]}]}],
--            brtes:[{name,phone}], schools:[{...}], teachers:[{...}],
--            summary:{...}, issues:[...] }
create or replace function public.import_directory(p_payload jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  d jsonb; b jsonb; c jsonb; s jsonb; t jsonb;
  v_district uuid; v_block uuid; v_brte uuid;
  v_run uuid;
  v_udises text[];
begin
  for d in select * from jsonb_array_elements(p_payload->'districts') loop
    insert into public.districts(name) values (d->>'name')
      on conflict (name) do update set name = excluded.name
      returning id into v_district;
    for b in select * from jsonb_array_elements(d->'blocks') loop
      insert into public.blocks(district_id, name) values (v_district, b->>'name')
        on conflict (district_id, name) do update set name = excluded.name
        returning id into v_block;
      for c in select * from jsonb_array_elements(b->'clusters') loop
        insert into public.clusters(id, block_id, name) values (c->>'id', v_block, c->>'name')
          on conflict (id) do update set block_id = excluded.block_id, name = excluded.name;
      end loop;
    end loop;
  end loop;

  for t in select * from jsonb_array_elements(p_payload->'brtes') loop
    insert into public.brtes(name, phone) values (t->>'name', coalesce(t->>'phone', ''))
      on conflict (name, phone) do nothing;
  end loop;

  for s in select * from jsonb_array_elements(p_payload->'schools') loop
    v_brte := null;
    if s ? 'brte' and s->'brte' <> 'null'::jsonb then
      select id into v_brte from public.brtes
       where name = s->'brte'->>'name' and phone = coalesce(s->'brte'->>'phone', '');
    end if;
    insert into public.schools as sc
      (udise, cluster_id, serial_no, name, category, location_label, map_url, profile_url,
       distance_text, distance_km, brte_id, hm_name, hm_phone, updated_at)
    values
      (s->>'udise', s->>'clusterId', (s->>'serialNo')::int, s->>'name', s->>'category',
       s->>'locationLabel', s->>'mapUrl', s->>'profileUrl', s->>'distanceText',
       (s->>'distanceKm')::numeric, v_brte, s->>'hmName', s->>'hmPhone', now())
    on conflict (udise) do update set
      cluster_id = excluded.cluster_id, serial_no = excluded.serial_no, name = excluded.name,
      category = excluded.category, location_label = excluded.location_label,
      map_url = excluded.map_url, profile_url = excluded.profile_url,
      distance_text = excluded.distance_text, distance_km = excluded.distance_km,
      brte_id = excluded.brte_id, hm_name = excluded.hm_name, hm_phone = excluded.hm_phone,
      updated_at = now();
  end loop;

  -- Teachers are replaced per imported school so reruns never duplicate them.
  select coalesce(array_agg(x->>'udise'), '{}') into v_udises
    from jsonb_array_elements(p_payload->'schools') x;
  delete from public.school_teachers where udise = any(v_udises);
  for t in select * from jsonb_array_elements(p_payload->'teachers') loop
    insert into public.school_teachers
      (udise, name, phone, teacher_ref, grade_type, grade_combination, source_sheet, source_row)
    values
      (t->>'udise', t->>'name', t->>'phone', t->>'teacherRef', t->>'gradeType',
       t->>'gradeCombination', t->>'sourceSheet', (t->>'sourceRow')::int);
  end loop;

  insert into public.import_runs(source, summary, issues)
  values (coalesce(p_payload->>'source', 'workbook'),
          coalesce(p_payload->'summary', '{}'::jsonb),
          coalesce(p_payload->'issues', '[]'::jsonb))
  returning id into v_run;
  return v_run;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and Row Level Security
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.current_member_role(), public.current_user_email(), public.is_member(),
  public.can_record_visits(), public.is_admin(),
  public.start_visit(text), public.check_out_visit(uuid),
  public.complete_photo(uuid), public.submit_visit(uuid, jsonb)
  to authenticated;
grant execute on function public.record_kobo_submission(text, text, text, text, timestamptz, jsonb),
  public.import_directory(jsonb)
  to service_role;

grant select on public.members, public.districts, public.blocks, public.clusters,
  public.brtes, public.schools, public.school_teachers, public.visits,
  public.visit_photos, public.kobo_submissions, public.school_progress,
  public.import_runs
  to authenticated;
-- Only the draft fields a person edits directly; times and status go through
-- the functions above.
grant update (current_step, vallamai_option, vallamai_item_ids, vallamai_list_version, updated_at)
  on public.visits to authenticated;
grant insert (id, visit_id, storage_path, original_name, content_type, size_bytes)
  on public.visit_photos to authenticated;
grant delete on public.visit_photos to authenticated;

alter table public.members          enable row level security;
alter table public.districts        enable row level security;
alter table public.blocks           enable row level security;
alter table public.clusters         enable row level security;
alter table public.brtes            enable row level security;
alter table public.schools          enable row level security;
alter table public.school_teachers  enable row level security;
alter table public.import_runs      enable row level security;
alter table public.visits           enable row level security;
alter table public.visit_photos     enable row level security;
alter table public.kobo_submissions enable row level security;

create policy members_self_or_admin on public.members for select to authenticated
  using (public.is_admin()
         or email = public.current_user_email());

create policy directory_read on public.districts       for select to authenticated using (public.is_member());
create policy directory_read on public.blocks          for select to authenticated using (public.is_member());
create policy directory_read on public.clusters        for select to authenticated using (public.is_member());
create policy directory_read on public.brtes           for select to authenticated using (public.is_member());
create policy directory_read on public.schools         for select to authenticated using (public.is_member());
create policy directory_read on public.school_teachers for select to authenticated using (public.is_member());
create policy import_runs_admin on public.import_runs  for select to authenticated using (public.is_admin());

create policy visits_read on public.visits for select to authenticated
  using (public.is_member());
create policy visits_edit_own_open on public.visits for update to authenticated
  using (recorded_by = auth.uid() and status = 'in_progress' and public.can_record_visits())
  with check (recorded_by = auth.uid() and status = 'in_progress');

create policy photos_read on public.visit_photos for select to authenticated
  using (public.is_member());
create policy photos_insert_own_open on public.visit_photos for insert to authenticated
  with check (
    public.can_record_visits()
    and exists (select 1 from public.visits v
                 where v.id = visit_id and v.recorded_by = auth.uid() and v.status = 'in_progress'));
create policy photos_delete_own_open on public.visit_photos for delete to authenticated
  using (
    public.can_record_visits()
    and exists (select 1 from public.visits v
                 where v.id = visit_id and v.recorded_by = auth.uid() and v.status = 'in_progress'));

create policy kobo_read on public.kobo_submissions for select to authenticated
  using (public.is_member());

-- ---------------------------------------------------------------------------
-- Private storage: visit photos and generated report packages
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('visit-photos', 'visit-photos', false, 31457280,
   array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']),
  ('visit-reports', 'visit-reports', false, 524288000, array['application/zip'])
on conflict (id) do nothing;

create policy visit_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'visit-photos' and public.is_member());

-- Uploads must match a pending photo row on the uploader's own open visit.
create policy visit_photos_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'visit-photos'
    and public.can_record_visits()
    and exists (select 1 from public.visit_photos p
                  join public.visits v on v.id = p.visit_id
                 where p.storage_path = name and p.status = 'pending'
                   and v.recorded_by = auth.uid() and v.status = 'in_progress'));

create policy visit_photos_reupload on storage.objects for update to authenticated
  using (
    bucket_id = 'visit-photos'
    and public.can_record_visits()
    and exists (select 1 from public.visit_photos p
                  join public.visits v on v.id = p.visit_id
                 where p.storage_path = name and p.status = 'pending'
                   and v.recorded_by = auth.uid() and v.status = 'in_progress'));

create policy visit_photos_remove on storage.objects for delete to authenticated
  using (
    bucket_id = 'visit-photos'
    and public.can_record_visits()
    and exists (select 1 from public.visits v
                 where v.id::text = split_part(name, '/', 1)
                   and v.recorded_by = auth.uid() and v.status = 'in_progress'));

create policy visit_reports_read on storage.objects for select to authenticated
  using (bucket_id = 'visit-reports' and public.is_member());

-- Any member may build the package for a submitted visit (at <visit_id>/report.zip).
create policy visit_reports_create on storage.objects for insert to authenticated
  with check (
    bucket_id = 'visit-reports'
    and public.is_member()
    and exists (select 1 from public.visits v
                 where v.id::text = split_part(name, '/', 1)
                   and name = v.id::text || '/report.zip'
                   and v.status = 'submitted'));
