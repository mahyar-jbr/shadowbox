-- Add case management alongside the existing guest, timeline and hearing RPCs.
-- A previous API revision can continue using every existing signature after this migration.
create function private.case_management_summary(p_case public.cases) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p_case.id, 'type', p_case.type, 'title', p_case.title, 'hearingDate', p_case.hearing_date,
    'details', jsonb_build_object(
      'fileNumber', p_case.details->>'fileNumber', 'unitAddress', p_case.details->>'unitAddress',
      'tenantName', p_case.details->>'tenantName', 'landlordName', p_case.details->>'landlordName'
    ),
    'notes', p_case.notes, 'deleteAfter', p_case.delete_after,
    'canExtendDelete', not p_case.retention_extended
      and coalesce(p_case.hearing_date > (p_case.delete_after at time zone 'America/Toronto')::date, false)
  ));
$$;
revoke all on function private.case_management_summary(public.cases) from public, anon, authenticated, service_role;
grant execute on function private.case_management_summary(public.cases) to authenticated;

create function public.list_owned_cases() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('cases', coalesce(jsonb_agg(
    private.case_management_summary(c) || jsonb_strip_nulls(jsonb_build_object(
      'roundCount', (select count(*) from public.rounds r where r.case_id = c.id),
      'lastClarity', (
        select r.clarity from public.rounds r
        where r.case_id = c.id and r.clarity is not null
        order by r.started_at desc, r.id desc limit 1
      )
    ))
    order by c.created_at desc, c.id desc
  ), '[]'::jsonb))
  from public.cases c
  where c.user_id = (select auth.uid()) and c.delete_after > statement_timestamp();
$$;
revoke all on function public.list_owned_cases() from public, anon, authenticated, service_role;
grant execute on function public.list_owned_cases() to authenticated;

create function public.create_owned_case(p_type text, p_title text, p_consent boolean,
  p_hearing_date date, p_details jsonb, p_proof text default null) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  saved public.cases;
begin
  perform private.authorize_write(p_proof);
  if p_consent is distinct from true then
    raise invalid_parameter_value using message = 'Case consent is required.';
  end if;
  -- The owner default uses auth.uid(). The retention trigger owns the 30-day deadline.
  insert into public.cases (type, title, hearing_date, details, consent_at)
    values (p_type, p_title, p_hearing_date, p_details, statement_timestamp())
    returning * into saved;
  return private.case_management_summary(saved);
end
$$;
revoke all on function public.create_owned_case(text, text, boolean, date, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_owned_case(text, text, boolean, date, jsonb, text) to authenticated;

create function public.edit_owned_case(p_case_id uuid, p_changes jsonb, p_proof text default null) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  saved public.cases;
begin
  perform private.authorize_write(p_proof);
  if jsonb_typeof(p_changes) is distinct from 'object'
    or p_changes - array['title', 'hearingDate', 'details', 'notes'] <> '{}'::jsonb then
    raise invalid_parameter_value using message = 'Invalid case changes.';
  end if;

  update public.cases c set
    title = case when p_changes ? 'title' then p_changes->>'title' else c.title end,
    hearing_date = case when p_changes ? 'hearingDate' then (p_changes->>'hearingDate')::date else c.hearing_date end,
    details = case when p_changes ? 'details' then p_changes->'details' else c.details end,
    notes = case when p_changes ? 'notes' then p_changes->>'notes' else c.notes end
    where c.id = p_case_id and c.user_id = (select auth.uid()) and c.delete_after > statement_timestamp()
    returning c.* into saved;

  if not found then return null; end if;
  return private.case_management_summary(saved);
end
$$;
revoke all on function public.edit_owned_case(uuid, jsonb, text) from public, anon, authenticated, service_role;
grant execute on function public.edit_owned_case(uuid, jsonb, text) to authenticated;
