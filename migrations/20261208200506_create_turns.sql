create table public.turns (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds (id) on delete cascade,
  seq integer not null check (seq > 0),
  speaker text not null check (speaker in ('user', 'adjudicator', 'other_side')),
  question_id text check (question_id is null or (speaker = 'adjudicator' and btrim(question_id) <> '')),
  text text not null check (btrim(text) <> ''),
  spoken_ms integer check (spoken_ms is null or (speaker = 'user' and spoken_ms >= 0)),
  guard_flag text check (guard_flag in ('advice_request', 'outcome_request', 'distress', 'injection', 'off_topic')),
  client_turn_id uuid,
  -- Save the original API reply with the user turn in the same transaction.
  step_result jsonb check (step_result is null or (speaker = 'user' and jsonb_typeof(step_result) = 'object')),
  check ((speaker = 'user') = (client_turn_id is not null)),
  unique (round_id, seq),
  unique (round_id, client_turn_id)
);

alter table public.turns enable row level security;
revoke all on public.turns from public, anon, authenticated, service_role;
grant select, delete on public.turns to authenticated, service_role;
grant insert (round_id, seq, speaker, question_id, text, spoken_ms, guard_flag, client_turn_id, step_result)
  on public.turns to authenticated, service_role;
grant update (text, spoken_ms, guard_flag, step_result) on public.turns to authenticated, service_role;

-- The rounds lookup inherits both the round and case ownership policies.
create policy turns_select_own on public.turns for select to authenticated
  using (exists (select 1 from public.rounds where rounds.id = turns.round_id));
create policy turns_insert_own on public.turns for insert to authenticated
  with check (exists (select 1 from public.rounds where rounds.id = turns.round_id));
create policy turns_update_own on public.turns for update to authenticated
  using (exists (select 1 from public.rounds where rounds.id = turns.round_id))
  with check (exists (select 1 from public.rounds where rounds.id = turns.round_id));
create policy turns_delete_own on public.turns for delete to authenticated
  using (exists (select 1 from public.rounds where rounds.id = turns.round_id));
