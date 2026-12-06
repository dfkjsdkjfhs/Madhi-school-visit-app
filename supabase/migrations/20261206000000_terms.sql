-- Add Term 1, Term 2, Term 3 support for visits (one visit per school per term).
alter table public.visits
  add column if not exists term smallint not null default 1 check (term in (1, 2, 3));

drop index if exists public.visits_one_open_per_user_school;
create unique index if not exists visits_one_open_per_user_school_term
  on public.visits(udise, recorded_by, term) where status = 'in_progress';

drop function if exists public.start_visit(text);
create or replace function public.start_visit(p_udise text, p_term smallint default 1)
returns public.visits
language plpgsql security definer set search_path = ''
as $$
declare
  v public.visits;
begin
  if not public.can_record_visits() then
    raise exception 'Not authorized to record visits' using errcode = '42501';
  end if;
  if p_term not in (1, 2, 3) then
    raise exception 'Invalid term %', p_term using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.schools where udise = p_udise) then
    raise exception 'Unknown school %', p_udise using errcode = 'P0002';
  end if;

  loop
    select * into v from public.visits
     where udise = p_udise and recorded_by = auth.uid() and term = p_term and status = 'in_progress';
    if found then
      return v;
    end if;
    begin
      insert into public.visits (udise, recorded_by, term, visit_ref)
      values (p_udise, auth.uid(), p_term,
              'MV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)))
      returning * into v;
      return v;
    exception when unique_violation then
      null;
    end;
  end loop;
end;
$$;

grant execute on function public.start_visit(text, smallint) to authenticated;

create or replace view public.school_term_progress with (security_invoker = true) as
select s.udise,
       t.term,
       coalesce(bool_or(v.status = 'submitted'), false) as has_submitted,
       count(v.id) > 0 as has_started
from public.schools s
cross join (values (1::smallint), (2::smallint), (3::smallint)) as t(term)
left join public.visits v on v.udise = s.udise and v.term = t.term
group by s.udise, t.term;

grant select on public.school_term_progress to authenticated;
