-- D77. Keep the hash and helpers outside the Data API's public schema.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table private.write_proof (
  hash bytea primary key check (octet_length(hash) = 32),
  created_at timestamptz not null default statement_timestamp()
);
alter table private.write_proof enable row level security;
revoke all on private.write_proof from public, anon, authenticated, service_role;

create function private.proof_ok(p_proof text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when pg_catalog.length(p_proof) = 64 and p_proof ~ '^[0-9A-Fa-f]{64}$' then exists (
    select 1 from private.write_proof
    where hash = pg_catalog.sha256(pg_catalog.convert_to(p_proof, 'UTF8'))
  ) else false end
$$;
revoke all on function private.proof_ok(text) from public, anon, authenticated, service_role;
grant execute on function private.proof_ok(text) to authenticated;

-- The first step of a future public SECURITY INVOKER mutation function.
-- Only the proof check is elevated. Writes still run under the JWT role.
create function private.authorize_write(p_proof text) returns void
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  if not private.proof_ok(p_proof) then
    raise insufficient_privilege using message = 'Write authorization failed.';
  end if;
  perform pg_catalog.set_config('shadowbox.via_api', 'on', true);
end
$$;
revoke all on function private.authorize_write(text) from public, anon, authenticated, service_role;
grant execute on function private.authorize_write(text) to authenticated;

-- Column grants omit IDs, ownership, expiry, counters and score internals.
-- Child predicates inherit both the owner and expiry checks through parent RLS.
grant insert (type, title, hearing_date, details, notes, consent_at),
  update (type, title, hearing_date, details, notes, retention_extended), delete on public.cases to authenticated;

create policy cases_insert_authorized on public.cases for insert to authenticated
  with check (user_id = (select auth.uid()) and delete_after > statement_timestamp()
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

create policy cases_update_authorized on public.cases for update to authenticated
  using (user_id = (select auth.uid()) and delete_after > statement_timestamp()
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on')
  with check (user_id = (select auth.uid()) and delete_after > statement_timestamp()
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

create policy cases_delete_authorized on public.cases for delete to authenticated
  using (user_id = (select auth.uid()) and delete_after > statement_timestamp()
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

grant insert (case_id, title, doc_date, s3_key, masked_text, status),
  update (title, doc_date, s3_key, masked_text, status) on public.exhibits to authenticated;

create policy exhibits_insert_authorized on public.exhibits for insert to authenticated
  with check (exists (select 1 from public.cases where cases.id = exhibits.case_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

create policy exhibits_update_authorized on public.exhibits for update to authenticated
  using (exists (select 1 from public.cases where cases.id = exhibits.case_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on')
  with check (exists (select 1 from public.cases where cases.id = exhibits.case_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

-- Timeline replacement inserts and deletes events in one transaction.
grant insert (case_id, event_date, what, exhibit_id, source, approved), delete on public.events to authenticated;

create policy events_insert_authorized on public.events for insert to authenticated
  with check (exists (select 1 from public.cases where cases.id = events.case_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

create policy events_delete_authorized on public.events for delete to authenticated
  using (exists (select 1 from public.cases where cases.id = events.case_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

-- Expose round history while keeping the anonymous metric link private.
revoke select on public.rounds from authenticated;
grant select (id, case_id, mode, phase, started_at, closed_at, clarity, checks, highlights),
  insert (case_id, mode, phase), update (phase, closed_at) on public.rounds to authenticated;

create policy rounds_insert_authorized on public.rounds for insert to authenticated
  with check (exists (select 1 from public.cases where cases.id = rounds.case_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

create policy rounds_update_authorized on public.rounds for update to authenticated
  using (exists (select 1 from public.cases where cases.id = rounds.case_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on')
  with check (exists (select 1 from public.cases where cases.id = rounds.case_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

grant insert (round_id, seq, speaker, question_id, text, spoken_ms, guard_flag, client_turn_id, step_result),
  update (step_result) on public.turns to authenticated;

create policy turns_insert_authorized on public.turns for insert to authenticated
  with check (exists (select 1 from public.rounds where rounds.id = turns.round_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');

create policy turns_update_authorized on public.turns for update to authenticated
  using (exists (select 1 from public.rounds where rounds.id = turns.round_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on')
  with check (exists (select 1 from public.rounds where rounds.id = turns.round_id)
    and (select pg_catalog.current_setting('shadowbox.via_api', true)) = 'on');
