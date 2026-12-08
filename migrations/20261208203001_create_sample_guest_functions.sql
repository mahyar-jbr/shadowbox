-- SB-29 builds on the SB-28 tables. These functions run with the caller's
-- existing table grants. Only the server's service role may execute them.
create function public.create_sample_guest(token_digest bytea, sample jsonb)
returns jsonb
language plpgsql volatile security invoker
set search_path = ''
as $$
declare
  new_case_id uuid;
  expires_at timestamptz;
  exhibit record;
  assigned_number integer;
  timeline_event record;
  related_exhibit_id uuid;
begin
  if sample->>'version' is distinct from '1'
    or jsonb_array_length(sample->'exhibits') is distinct from 6
    or jsonb_array_length(sample->'events') is distinct from 7 then
    raise check_violation using message = 'Invalid sample case seed.';
  end if;

  insert into public.cases (user_id, guest_token_hash, type, title, hearing_date, details, notes)
  values (null, token_digest, sample #>> '{case,type}', sample #>> '{case,title}',
    (sample #>> '{case,hearingDate}')::date, sample #> '{case,details}', sample #>> '{case,notes}')
  returning id, delete_after into new_case_id, expires_at;

  for exhibit in
    select * from jsonb_to_recordset(sample->'exhibits')
      as seed(number integer, title text, date date, "maskedText" text)
    order by number
  loop
    insert into public.exhibits (case_id, title, doc_date, masked_text, status)
    values (new_case_id, exhibit.title, exhibit.date, exhibit."maskedText", 'read')
    returning number into assigned_number;

    if assigned_number is distinct from exhibit.number then
      raise check_violation using message = 'Invalid sample exhibit number.';
    end if;
  end loop;

  for timeline_event in
    select * from jsonb_to_recordset(sample->'events') as seed(date date, what text, "exhibitNumber" integer)
  loop
    related_exhibit_id := null;
    if timeline_event."exhibitNumber" is not null then
      select id into related_exhibit_id from public.exhibits
        where case_id = new_case_id and number = timeline_event."exhibitNumber";
      if not found then
        raise check_violation using message = 'A sample event refers to an unknown exhibit.';
      end if;
    end if;

    insert into public.events (case_id, event_date, what, exhibit_id, source, approved)
    values (new_case_id, timeline_event.date, timeline_event.what, related_exhibit_id, 'ai', false);
  end loop;

  return jsonb_build_object('sampleCaseId', new_case_id, 'expiresAt', expires_at);
end
$$;

create function public.owns_sample_guest_case(token_digest bytea, case_id uuid)
returns boolean
language sql stable security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.cases
      where id = case_id and user_id is null and guest_token_hash = token_digest
        and delete_after > statement_timestamp()
  )
$$;

revoke execute on function public.create_sample_guest(bytea, jsonb) from public, anon, authenticated;
revoke execute on function public.owns_sample_guest_case(bytea, uuid) from public, anon, authenticated;
grant execute on function public.create_sample_guest(bytea, jsonb) to service_role;
grant execute on function public.owns_sample_guest_case(bytea, uuid) to service_role;
