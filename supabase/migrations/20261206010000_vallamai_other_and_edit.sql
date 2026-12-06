-- Add vallamai_other (for "Other" reason text) and reopen_visit() to allow editing submitted visits.
alter table public.visits
  add column if not exists vallamai_other jsonb not null default '{}'::jsonb;

grant update (vallamai_other) on public.visits to authenticated;

create or replace function public.reopen_visit(p_visit uuid)
returns public.visits
language plpgsql security definer set search_path = ''
as $$
declare
  v public.visits;
begin
  if not public.can_record_visits() then
    raise exception 'Not authorized to edit visits' using errcode = '42501';
  end if;
  update public.visits
     set status = 'in_progress',
         submitted_at = null,
         updated_at = now()
   where id = p_visit and recorded_by = auth.uid() and status = 'submitted'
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

grant execute on function public.reopen_visit(uuid) to authenticated;
