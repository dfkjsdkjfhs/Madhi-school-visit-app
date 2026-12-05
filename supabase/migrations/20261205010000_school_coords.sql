-- Store resolved latitude/longitude on schools for GPS-based nearby school suggestions.
alter table public.schools
  add column if not exists lat double precision,
  add column if not exists lng double precision;
