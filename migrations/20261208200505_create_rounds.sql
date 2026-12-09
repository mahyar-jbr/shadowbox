create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  mode text not null check (mode in ('voice', 'typed')),
  phase text not null default 'roll_call' check (phase in (
    'roll_call', 'procedure', 'applicant_case', 'respondent_case', 'questions', 'closing'
  )),
  started_at timestamptz not null default statement_timestamp() check (isfinite(started_at)),
  closed_at timestamptz check (isfinite(closed_at) and closed_at >= started_at),
  clarity integer check (clarity between 0 and 100),
  checks jsonb check (jsonb_typeof(checks) = 'object' and checks ?& array['dates', 'exhibits', 'answers', 'time']),
  highlights jsonb check (case
    when jsonb_typeof(highlights) = 'array' then jsonb_array_length(highlights) <= 3
    else highlights is null
  end),
  -- Private direction only: deleting the round drops the link, not the metric.
  metrics_id uuid unique references public.metrics (id) on delete restrict,
  constraint rounds_complete_score check (
    (clarity is null and checks is null and highlights is null and metrics_id is null)
    or (clarity is not null and checks is not null and highlights is not null
      and metrics_id is not null and closed_at is not null)
  )
);

create index rounds_case_started_idx on public.rounds (case_id, started_at, id);

-- The score endpoint must be able to return the first completed score on retry.
create function shadowbox_private.keep_saved_score() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.metrics_id is not null and
    (new.metrics_id, new.clarity, new.checks, new.highlights, new.closed_at)
      is distinct from (old.metrics_id, old.clarity, old.checks, old.highlights, old.closed_at) then
    raise check_violation using message = 'A completed round score cannot be replaced.';
  end if;
  return new;
end
$$;

revoke execute on function shadowbox_private.keep_saved_score() from public, anon, authenticated, service_role;
create trigger keep_saved_score before update on public.rounds
  for each row execute function shadowbox_private.keep_saved_score();

alter table public.rounds enable row level security;
revoke all on public.rounds from public, anon, authenticated, service_role;
grant select, delete on public.rounds to authenticated, service_role;
grant insert (case_id, mode, phase) on public.rounds to authenticated, service_role;
grant update (phase, closed_at) on public.rounds to authenticated, service_role;
grant update (clarity, checks, highlights, metrics_id) on public.rounds to service_role;

create policy rounds_select_own on public.rounds for select to authenticated
  using (exists (select 1 from public.cases where cases.id = rounds.case_id));
create policy rounds_insert_own on public.rounds for insert to authenticated
  with check (exists (select 1 from public.cases where cases.id = rounds.case_id));
create policy rounds_update_own on public.rounds for update to authenticated
  using (exists (select 1 from public.cases where cases.id = rounds.case_id))
  with check (exists (select 1 from public.cases where cases.id = rounds.case_id));
create policy rounds_delete_own on public.rounds for delete to authenticated
  using (exists (select 1 from public.cases where cases.id = rounds.case_id));
