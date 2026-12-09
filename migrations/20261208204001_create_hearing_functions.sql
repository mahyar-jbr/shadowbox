-- Keep the adjudicator's question ID separate from other-side bank items used during replay.
alter table public.turns add column bank_item_id text
  check (bank_item_id is null or (speaker = 'other_side' and btrim(bank_item_id) <> ''));
grant insert (bank_item_id) on public.turns to authenticated, service_role;

create function public.start_hearing_round(case_id uuid, mode text, step jsonb, token_digest bytea default null, p_proof text default null)
returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  deadline timestamptz;
  new_round_id uuid;
begin
  if current_user = 'authenticated' and token_digest is null then
    perform private.authorize_write(p_proof);
    select c.delete_after into deadline from public.cases c
      where c.id = start_hearing_round.case_id and c.user_id = (select auth.uid())
        and c.delete_after > statement_timestamp()
      for no key update;
  elsif current_user = 'service_role' and p_proof is null then
    select c.delete_after into deadline from public.cases c
      where c.id = start_hearing_round.case_id and c.user_id is null
        and c.guest_token_hash = token_digest and c.delete_after > statement_timestamp()
      for no key update;
  else
    return null;
  end if;
  if not found or deadline <= clock_timestamp() then return null; end if;

  if not exists (select 1 from public.events e where e.case_id = start_hearing_round.case_id and e.approved) then
    return jsonb_build_object('status', 'unapproved');
  end if;
  -- A guest token uniquely identifies one case. Its lock serializes counted round creation.
  if current_user = 'service_role' and (select count(*) from public.rounds r
    where r.case_id = start_hearing_round.case_id) >= 5 then
    return jsonb_build_object('status', 'guest_limit');
  end if;

  insert into public.rounds (case_id, mode, phase)
    values (start_hearing_round.case_id, start_hearing_round.mode, step->>'phase')
    returning id into new_round_id;
  insert into public.turns (round_id, seq, speaker, question_id, bank_item_id, text)
    select new_round_id, reply.seq, reply.speaker,
      case when reply.speaker = 'adjudicator' then reply."questionId" end,
      case when reply.speaker = 'other_side' then reply."questionId" end, reply.text
    from jsonb_to_recordset(step->'replies') as reply(seq integer, speaker text, "questionId" text, text text);
  if (step->>'roundDone')::boolean then
    update public.rounds set closed_at = statement_timestamp() where id = new_round_id;
  end if;
  return jsonb_build_object('status', 'saved', 'response', step || jsonb_build_object('roundId', new_round_id));
end
$$;

create function public.hearing_turn_context(round_id uuid, client_turn_id uuid, token_digest bytea default null)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  parent_case uuid;
  round_phase text;
  round_closed timestamptz;
  saved_step jsonb;
  transcript jsonb;
begin
  select r.case_id, r.phase, r.closed_at into parent_case, round_phase, round_closed
    from public.rounds r join public.cases c on c.id = r.case_id
    where r.id = hearing_turn_context.round_id and c.delete_after > statement_timestamp()
      and ((current_user = 'authenticated' and token_digest is null and c.user_id = (select auth.uid()))
        or (current_user = 'service_role' and c.user_id is null and c.guest_token_hash = token_digest));
  if not found then return null; end if;
  select t.step_result into saved_step from public.turns t
    where t.round_id = hearing_turn_context.round_id and t.client_turn_id = hearing_turn_context.client_turn_id;
  if saved_step is not null then return jsonb_build_object('status', 'saved', 'response', saved_step); end if;
  if round_closed is not null then return jsonb_build_object('status', 'closed'); end if;

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('seq', t.seq, 'speaker', t.speaker,
    'questionId', coalesce(t.question_id, t.bank_item_id), 'text', t.text, 'spokenMs', t.spoken_ms)) order by t.seq), '[]'::jsonb)
    into transcript from public.turns t where t.round_id = hearing_turn_context.round_id;
  return jsonb_build_object('status', 'ready', 'phase', round_phase, 'turns', transcript,
    'snapshot', public.read_case_snapshot(parent_case, token_digest));
end
$$;

create function public.save_hearing_turn(round_id uuid, client_turn_id uuid, expected_seq integer,
  user_text text, step jsonb, spoken_ms integer default null, token_digest bytea default null, p_proof text default null)
returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  deadline timestamptz;
  round_closed timestamptz;
  saved_step jsonb;
  last_seq integer;
  user_turns integer;
begin
  if current_user = 'authenticated' and token_digest is null then
    perform private.authorize_write(p_proof);
  elsif current_user <> 'service_role' or p_proof is not null then
    return null;
  end if;

  -- Only persistence holds a lock. The API ran the AI against expected_seq in a separate request.
  select c.delete_after, r.closed_at into deadline, round_closed
    from public.rounds r join public.cases c on c.id = r.case_id
    where r.id = save_hearing_turn.round_id and c.delete_after > statement_timestamp()
      and ((current_user = 'authenticated' and c.user_id = (select auth.uid()))
        or (current_user = 'service_role' and c.user_id is null and c.guest_token_hash = token_digest))
    for no key update of r;
  if not found or deadline <= clock_timestamp() then return null; end if;

  select t.step_result into saved_step from public.turns t
    where t.round_id = save_hearing_turn.round_id and t.client_turn_id = save_hearing_turn.client_turn_id;
  if saved_step is not null then return jsonb_build_object('status', 'saved', 'response', saved_step); end if;
  if round_closed is not null then return jsonb_build_object('status', 'closed'); end if;
  select coalesce(max(t.seq), 0), count(*) filter (where t.speaker = 'user') into last_seq, user_turns
    from public.turns t where t.round_id = save_hearing_turn.round_id;
  if user_turns >= 20 then return jsonb_build_object('status', 'closed'); end if;
  if last_seq is distinct from expected_seq then return jsonb_build_object('status', 'changed'); end if;
  if char_length(user_text) > 4000 or spoken_ms < 0 or spoken_ms > 900000 then
    raise invalid_parameter_value using message = 'Invalid turn size.';
  end if;

  saved_step := step || jsonb_build_object('roundId', save_hearing_turn.round_id);
  if user_turns + 1 = 20 then
    saved_step := saved_step || jsonb_build_object('roundDone', true, 'next', null);
  end if;

  insert into public.turns (round_id, seq, speaker, text, spoken_ms, guard_flag, client_turn_id, step_result)
    values (save_hearing_turn.round_id, last_seq + 1, 'user', user_text, save_hearing_turn.spoken_ms,
      step->>'guard', save_hearing_turn.client_turn_id, saved_step);
  insert into public.turns (round_id, seq, speaker, question_id, bank_item_id, text)
    select save_hearing_turn.round_id, reply.seq, reply.speaker,
      case when reply.speaker = 'adjudicator' then reply."questionId" end,
      case when reply.speaker = 'other_side' then reply."questionId" end, reply.text
    from jsonb_to_recordset(step->'replies') as reply(seq integer, speaker text, "questionId" text, text text);
  update public.rounds set phase = step->>'phase',
    closed_at = case when (saved_step->>'roundDone')::boolean then statement_timestamp() else null end
    where id = save_hearing_turn.round_id;

  return jsonb_build_object('status', 'saved', 'response', saved_step);
end
$$;

revoke execute on function public.start_hearing_round(uuid, text, jsonb, bytea, text) from public, anon;
grant execute on function public.start_hearing_round(uuid, text, jsonb, bytea, text) to authenticated, service_role;
revoke execute on function public.hearing_turn_context(uuid, uuid, bytea) from public, anon;
grant execute on function public.hearing_turn_context(uuid, uuid, bytea) to authenticated, service_role;
revoke execute on function public.save_hearing_turn(uuid, uuid, integer, text, jsonb, integer, bytea, text) from public, anon;
grant execute on function public.save_hearing_turn(uuid, uuid, integer, text, jsonb, integer, bytea, text) to authenticated, service_role;
