-- Anonymous measurements survive case deletion. No user, case or round ID.
create table public.metrics (
  id uuid primary key default gen_random_uuid(),
  case_type text not null check (case_type in ('LTB_T6', 'SMALL_CLAIMS')),
  round_index integer not null check (round_index > 0),
  clarity integer not null check (clarity between 0 and 100),
  more_prepared integer check (more_prepared between 1 and 5),
  felt_like_advice boolean,
  comment text
);

alter table public.metrics enable row level security;
revoke all on public.metrics from public, anon, authenticated, service_role;
grant select on public.metrics to service_role;
grant insert (case_type, round_index, clarity) on public.metrics to service_role;
grant update (more_prepared, felt_like_advice, comment) on public.metrics to service_role;
-- No browser-facing policies or grants. See the score/feedback design in README.md.
