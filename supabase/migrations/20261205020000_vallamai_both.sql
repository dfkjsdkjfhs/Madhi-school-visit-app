-- Allow selecting both BRTE Vallamai and Teachers Vallamai on a visit.
alter table public.visits drop constraint if exists visits_vallamai_option_check;
alter table public.visits
  add constraint visits_vallamai_option_check
  check (vallamai_option in ('brte', 'teachers', 'both'));
