-- Private leases coordinate scoring without holding a transaction open across the AI call.
create schema shadowbox_scoring;
revoke all on schema shadowbox_scoring from public, anon;
grant usage on schema shadowbox_scoring to authenticated, service_role;

create table shadowbox_scoring.claims (
  round_id uuid primary key references public.rounds (id) on delete cascade,
  claim_id uuid not null,
  expires_at timestamptz not null
);
alter table shadowbox_scoring.claims enable row level security;
revoke all on shadowbox_scoring.claims from public, anon, authenticated, service_role;

-- Public invoker RPCs use the authenticated JWT and D77. Guest calls use the existing
-- service role and still have to prove ownership in each private operation.
create function shadowbox_scoring.authorize(p_digest bytea, p_proof text) returns boolean
language plpgsql volatile security invoker set search_path = '' as $$
begin
  if current_user = 'authenticated' and p_digest is null then
    perform private.authorize_write(p_proof);
    return true;
  end if;
  return current_user = 'service_role' and p_proof is null and coalesce(octet_length(p_digest) = 32, false);
end
$$;

-- Called only by the migration owner's private helpers. The caller still sits in the
-- Data API's request role, even while current_user is the definer.
create function shadowbox_scoring.lock_owned_round(p_round uuid, p_metric uuid, p_digest bytea, p_proof text)
returns public.rounds language plpgsql volatile set search_path = '' as $$
declare
  selected record;
  caller text := current_setting('role', true);
begin
  select r as round_row, c.delete_after into selected
  from public.rounds r join public.cases c on c.id = r.case_id
  where ((p_round is not null and r.id = p_round) or (p_metric is not null and r.metrics_id = p_metric))
    and c.delete_after > statement_timestamp()
    and ((caller = 'authenticated' and p_digest is null and c.user_id = (select auth.uid())
        and current_setting('shadowbox.via_api', true) = 'on' and private.proof_ok(p_proof))
      or (caller = 'service_role' and p_proof is null and c.user_id is null and c.guest_token_hash = p_digest))
  for no key update of r;
  if not found or selected.delete_after <= clock_timestamp() then return null; end if;
  return selected.round_row;
end
$$;

create function shadowbox_scoring.saved_score(p_round public.rounds) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('status', 'saved', 'score', jsonb_build_object(
    'clarity', p_round.clarity, 'checks', p_round.checks, 'highlights', p_round.highlights, 'metricsId', p_round.metrics_id))
$$;

create function shadowbox_scoring.reserve(p_round uuid, p_claim uuid, p_digest bytea, p_proof text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  round_row public.rounds;
begin
  round_row := shadowbox_scoring.lock_owned_round(p_round, null, p_digest, p_proof);
  if round_row.id is null then return null; end if;
  if round_row.metrics_id is not null then return shadowbox_scoring.saved_score(round_row); end if;

  -- The 60-second lease outlasts the API Lambda's 30-second invocation limit.
  insert into shadowbox_scoring.claims as lease (round_id, claim_id, expires_at)
    values (p_round, p_claim, clock_timestamp() + interval '60 seconds')
    on conflict (round_id) do update set claim_id = excluded.claim_id, expires_at = excluded.expires_at
      where lease.expires_at <= clock_timestamp();
  if not found then return jsonb_build_object('status', 'pending'); end if;
  return jsonb_build_object('status', 'ready');
end
$$;

create function shadowbox_scoring.finish(p_round uuid, p_claim uuid, p_result jsonb, p_digest bytea, p_proof text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  round_row public.rounds;
  new_metric uuid;
  total integer;
  saved_checks jsonb := p_result->'checks';
  saved_highlights jsonb := p_result->'highlights';
begin
  round_row := shadowbox_scoring.lock_owned_round(p_round, null, p_digest, p_proof);
  if round_row.id is null then return null; end if;
  if round_row.metrics_id is not null then return shadowbox_scoring.saved_score(round_row); end if;
  if not exists (select 1 from shadowbox_scoring.claims
    where round_id = p_round and claim_id = p_claim and expires_at > clock_timestamp())
  then return jsonb_build_object('status', 'pending'); end if;

  if p_result is null then
    delete from shadowbox_scoring.claims where round_id = p_round;
    return jsonb_build_object('status', 'released');
  end if;

  if jsonb_typeof(saved_checks) is distinct from 'object' or jsonb_typeof(saved_highlights) is distinct from 'array' then
    raise invalid_parameter_value using message = 'Invalid score.';
  end if;
  if not (saved_checks ?& array['dates', 'exhibits', 'answers', 'time'])
    or saved_checks - array['dates', 'exhibits', 'answers', 'time'] <> '{}'::jsonb
    or jsonb_array_length(saved_highlights) > 3
    or exists (select 1 from jsonb_each(saved_checks) as item(name, value)
      where case when jsonb_typeof(value) = 'number' then
        (value::numeric not between 0 and 25 or value::numeric <> trunc(value::numeric)) else true end)
    or exists (select 1 from jsonb_array_elements(saved_highlights) as h
      where case when jsonb_typeof(h) = 'object' then
        jsonb_typeof(h->'quote') is distinct from 'string' or jsonb_typeof(h->'note') is distinct from 'string'
        or h - array['quote', 'note'] <> '{}'::jsonb
        or char_length(h->>'quote') > 500 or char_length(h->>'note') > 500 else true end)
  then raise invalid_parameter_value using message = 'Invalid score.'; end if;
  select sum(value::numeric)::integer into total from jsonb_each(saved_checks);

  insert into public.metrics (case_type, round_index, clarity)
    select c.type, (select count(*) from public.rounds r
      where r.case_id = c.id and (r.started_at, r.id) <= (round_row.started_at, round_row.id)), total
    from public.cases c where c.id = round_row.case_id
    returning id into new_metric;
  update public.rounds as r set clarity = total, checks = saved_checks,
    highlights = saved_highlights, metrics_id = new_metric
    where r.id = p_round returning r.* into round_row;
  delete from shadowbox_scoring.claims where round_id = p_round;
  return shadowbox_scoring.saved_score(round_row);
end
$$;

create function shadowbox_scoring.feedback(p_metric uuid, p_prepared integer, p_advice boolean, p_digest bytea, p_proof text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  round_row public.rounds;
begin
  if p_prepared is null or p_prepared not between 1 and 5 or p_advice is null then
    raise invalid_parameter_value using message = 'Invalid feedback.';
  end if;
  round_row := shadowbox_scoring.lock_owned_round(null, p_metric, p_digest, p_proof);
  if round_row.id is null then return null; end if;
  update public.metrics set more_prepared = p_prepared, felt_like_advice = p_advice where id = p_metric;
  return jsonb_build_object('saved', true);
end
$$;

revoke all on all functions in schema shadowbox_scoring from public, anon, authenticated, service_role;
grant execute on function shadowbox_scoring.authorize(bytea, text),
  shadowbox_scoring.reserve(uuid, uuid, bytea, text), shadowbox_scoring.finish(uuid, uuid, jsonb, bytea, text),
  shadowbox_scoring.feedback(uuid, integer, boolean, bytea, text) to authenticated, service_role;

create function public.claim_round_score(round_id uuid, claim_id uuid,
  token_digest bytea default null, p_proof text default null)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  claim jsonb;
begin
  if not shadowbox_scoring.authorize(token_digest, p_proof) then return null; end if;
  claim := shadowbox_scoring.reserve(round_id, claim_id, token_digest, p_proof);
  if claim->>'status' is distinct from 'ready' then return claim; end if;

  -- reserve holds the same lock as save_hearing_turn. Once closed, the transcript
  -- is stable and future turns can only replay an already saved clientTurnId.
  update public.rounds r set closed_at = clock_timestamp() where r.id = round_id and r.closed_at is null;
  return claim || jsonb_build_object('input', (
    select jsonb_build_object('caseType', c.type, 'transcript', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('seq', t.seq, 'speaker', t.speaker,
        'questionId', coalesce(t.question_id, t.bank_item_id), 'text', t.text, 'spokenMs', t.spoken_ms)) order by t.seq)
      from public.turns t where t.round_id = claim_round_score.round_id
    ), '[]'::jsonb), 'exhibits', coalesce((
      select jsonb_agg(jsonb_build_object('number', x.number, 'title', x.title) order by x.number)
      from public.exhibits x where x.case_id = c.id
    ), '[]'::jsonb))
    from public.rounds r join public.cases c on c.id = r.case_id where r.id = round_id
  ));
end
$$;

create function public.finish_round_score(round_id uuid, claim_id uuid, result jsonb,
  token_digest bytea default null, p_proof text default null)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
begin
  if not shadowbox_scoring.authorize(token_digest, p_proof) then return null; end if;
  return shadowbox_scoring.finish(round_id, claim_id, result, token_digest, p_proof);
end
$$;

create function public.save_round_feedback(metrics_id uuid, more_prepared integer, felt_like_advice boolean,
  token_digest bytea default null, p_proof text default null)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
begin
  if not shadowbox_scoring.authorize(token_digest, p_proof) then return null; end if;
  return shadowbox_scoring.feedback(metrics_id, more_prepared, felt_like_advice, token_digest, p_proof);
end
$$;

revoke execute on function public.claim_round_score(uuid, uuid, bytea, text),
  public.finish_round_score(uuid, uuid, jsonb, bytea, text),
  public.save_round_feedback(uuid, integer, boolean, bytea, text) from public, anon;
grant execute on function public.claim_round_score(uuid, uuid, bytea, text),
  public.finish_round_score(uuid, uuid, jsonb, bytea, text),
  public.save_round_feedback(uuid, integer, boolean, bytea, text) to authenticated, service_role;

-- Preserve the existing read and add the persisted checks to scored rounds.
create or replace function public.read_case_snapshot(case_id uuid, token_digest bytea default null)
returns jsonb
language plpgsql stable security invoker
set search_path = ''
as $$
begin
  if current_user = 'service_role' then
    if not public.owns_sample_guest_case(token_digest, case_id) then return null; end if;
  elsif current_user <> 'authenticated' or token_digest is not null then
    return null;
  end if;

  -- The stable function uses one snapshot for authorization and the read.
  -- For authenticated callers, both the parent and the child reads run under RLS.
  return (select jsonb_strip_nulls(jsonb_build_object(
    'id', c.id, 'type', c.type, 'title', c.title, 'hearingDate', c.hearing_date,
    'details', jsonb_build_object('fileNumber', c.details->>'fileNumber', 'unitAddress', c.details->>'unitAddress',
      'tenantName', c.details->>'tenantName', 'landlordName', c.details->>'landlordName'),
    'notes', c.notes, 'deleteAfter', c.delete_after,
    'canExtendDelete', c.user_id is not null and not c.retention_extended
      and coalesce(c.hearing_date > (c.delete_after at time zone 'America/Toronto')::date, false),
    'exhibits', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'number', x.number, 'title', x.title,
        'date', x.doc_date, 'status', x.status) order by x.number)
      from public.exhibits x where x.case_id = c.id
    ), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'date', e.event_date, 'what', e.what,
        'source', e.source, 'approved', e.approved, 'exhibitNumber', x.number) order by e.event_date, e.id)
      from public.events e left join public.exhibits x on (x.case_id, x.id) = (e.case_id, e.exhibit_id)
      where e.case_id = c.id
    ), '[]'::jsonb),
    'rounds', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'startedAt', r.started_at, 'clarity', r.clarity, 'checks', r.checks)
        order by r.started_at, r.id)
      from public.rounds r where r.case_id = c.id
    ), '[]'::jsonb)
  ))
  from public.cases c
  where c.id = read_case_snapshot.case_id);
end
$$;
