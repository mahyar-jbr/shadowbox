-- Runs after the SB-28 tables and SB-29's owns_sample_guest_case function.
do $$ begin
  perform 'public.owns_sample_guest_case(bytea,uuid)'::regprocedure;
end $$;

create function public.read_case_snapshot(case_id uuid, token_digest bytea default null)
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
      select jsonb_agg(jsonb_build_object('id', r.id, 'startedAt', r.started_at, 'clarity', r.clarity)
        order by r.started_at, r.id)
      from public.rounds r where r.case_id = c.id
    ), '[]'::jsonb)
  ))
  from public.cases c
  where c.id = read_case_snapshot.case_id);
end
$$;

create function public.replace_case_timeline(case_id uuid, events jsonb, token_digest bytea default null, p_proof text default null)
returns jsonb
language plpgsql volatile security invoker
set search_path = ''
as $$
declare
  deadline timestamptz;
  inserted_count integer;
  timeline jsonb;
begin
  -- Serialize replacements for the authorized case and recheck expiry after any wait.
  if current_user = 'authenticated' and token_digest is null then
    perform private.authorize_write(p_proof);
    select c.delete_after into deadline from public.cases c
      where c.id = replace_case_timeline.case_id and c.user_id = (select auth.uid())
        and c.delete_after > statement_timestamp()
      for no key update;
  elsif current_user = 'service_role' and p_proof is null then
    select c.delete_after into deadline from public.cases c
      where c.id = replace_case_timeline.case_id and c.user_id is null
        and c.guest_token_hash = token_digest and c.delete_after > statement_timestamp()
      for no key update;
  else
    return null;
  end if;
  if not found or deadline <= clock_timestamp() then return null; end if;

  if jsonb_typeof(events) is distinct from 'array' then
    raise invalid_parameter_value using message = 'Expected a timeline event array.';
  end if;
  if jsonb_array_length(events) > 200 or exists (
    select 1 from jsonb_array_elements(events) as event where char_length(event->>'what') > 2000
  ) then
    raise invalid_parameter_value using message = 'The timeline exceeds its size limits.';
  end if;

  delete from public.events e where e.case_id = replace_case_timeline.case_id;

  with inserted as (
    insert into public.events (case_id, event_date, what, exhibit_id, source, approved)
    select replace_case_timeline.case_id, e.date, e.what, x.id, e.source, e.approved
    from jsonb_to_recordset(events) as e(date date, what text, source text, approved boolean, "exhibitNumber" integer)
    left join public.exhibits x on x.case_id = replace_case_timeline.case_id and x.number = e."exhibitNumber"
    where e."exhibitNumber" is null or x.id is not null
    returning id, event_date, what, source, approved, exhibit_id
  )
  select count(*), coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id', e.id, 'date', e.event_date, 'what', e.what, 'source', e.source, 'approved', e.approved,
    'exhibitNumber', x.number)) order by e.event_date, e.id), '[]'::jsonb)
  into inserted_count, timeline
  from inserted e left join public.exhibits x on x.case_id = replace_case_timeline.case_id and x.id = e.exhibit_id;

  if inserted_count <> jsonb_array_length(events) then
    raise foreign_key_violation using message = 'A timeline event refers to an exhibit outside this case.';
  end if;
  return jsonb_build_object('timeline', timeline);
end
$$;

revoke execute on function public.read_case_snapshot(uuid, bytea) from public, anon;
grant execute on function public.read_case_snapshot(uuid, bytea) to authenticated, service_role;
revoke execute on function public.replace_case_timeline(uuid, jsonb, bytea, text) from public, anon;
grant execute on function public.replace_case_timeline(uuid, jsonb, bytea, text) to authenticated, service_role;
