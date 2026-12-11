-- The Data API serves only public. These counters have no case or round foreign keys.
create schema shadowbox_rate_limits;
revoke all on schema shadowbox_rate_limits from public, anon;
grant usage on schema shadowbox_rate_limits to authenticated, service_role;

create table shadowbox_rate_limits.round_counts (
  quota_day date not null,
  scope text not null,
  scope_key bytea not null,
  used integer not null check (used > 0),
  primary key (quota_day, scope, scope_key),
  check ((scope in ('user', 'guest_ip') and octet_length(scope_key) = 32)
    or (scope = 'guest_total' and octet_length(scope_key) = 0))
);
alter table shadowbox_rate_limits.round_counts enable row level security;
revoke all on shadowbox_rate_limits.round_counts from public, anon, authenticated, service_role;

-- Use the same UTC day throughout each opening, even while a lock is contended.
create function shadowbox_rate_limits.add_round(p_day date, p_scope text, p_key bytea, p_limit integer)
returns void language plpgsql volatile set search_path = '' as $$
begin
  insert into shadowbox_rate_limits.round_counts as counter (quota_day, scope, scope_key, used)
    values (p_day, p_scope, p_key, 1)
    on conflict (quota_day, scope, scope_key) do update set used = counter.used + 1
    where counter.used < p_limit;
  if not found then
    raise sqlstate 'SB540' using message = 'Round quota exhausted.';
  end if;
end
$$;
revoke all on function shadowbox_rate_limits.add_round(date, text, bytea, integer)
  from public, anon, authenticated, service_role;

-- Invoker roles can run only their respective counter operation. Neither can read counters.
create function shadowbox_rate_limits.count_user_round() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  quota_date date := (statement_timestamp() at time zone 'UTC')::date;
  owner_subject text := (select auth.uid());
begin
  if owner_subject is null or current_setting('shadowbox.via_api', true) is distinct from 'on' then
    raise insufficient_privilege using message = 'Round quota authorization failed.';
  end if;
  perform shadowbox_rate_limits.add_round(quota_date, 'user', sha256(convert_to(owner_subject, 'UTF8')), 15);
  delete from shadowbox_rate_limits.round_counts where quota_day < quota_date;
end
$$;
revoke all on function shadowbox_rate_limits.count_user_round() from public, anon, authenticated, service_role;
grant execute on function shadowbox_rate_limits.count_user_round() to authenticated;

create function shadowbox_rate_limits.count_guest_round(p_ip_key bytea) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  quota_date date := (statement_timestamp() at time zone 'UTC')::date;
begin
  if octet_length(p_ip_key) is distinct from 32 then
    raise invalid_parameter_value using message = 'Guest round IP key is unavailable.';
  end if;
  -- Every guest opening acquires these locks in this order. The opening's exception block
  -- rolls back the total increment if the IP quota or a subsequent insert fails.
  perform shadowbox_rate_limits.add_round(quota_date, 'guest_total', ''::bytea, 200);
  perform shadowbox_rate_limits.add_round(quota_date, 'guest_ip',
    sha256(p_ip_key || int4send(quota_date - date '2000-01-01')), 50);
  delete from shadowbox_rate_limits.round_counts where quota_day < quota_date;
end
$$;
revoke all on function shadowbox_rate_limits.count_guest_round(bytea) from public, anon, authenticated, service_role;
grant execute on function shadowbox_rate_limits.count_guest_round(bytea) to service_role;

-- Retire the old entry point before taking the opening count at cutover. In the same
-- migration transaction a table lock lets earlier round writes finish before the count.
drop function public.start_hearing_round(uuid, text, jsonb, bytea, text);
lock table public.rounds in share mode;
with today as (
  select (statement_timestamp() at time zone 'UTC')::date as quota_day
)
insert into shadowbox_rate_limits.round_counts (quota_day, scope, scope_key, used)
select today.quota_day,
  case when c.user_id is null then 'guest_total' else 'user' end,
  case when c.user_id is null then ''::bytea else sha256(convert_to(c.user_id, 'UTF8')) end,
  count(*)::integer
from today
join public.rounds r on r.started_at >= (today.quota_day::timestamp at time zone 'UTC')
join public.cases c on c.id = r.case_id
group by today.quota_day, c.user_id;

create function public.start_hearing_round(case_id uuid, mode text, step jsonb,
  token_digest bytea default null, p_proof text default null, guest_ip_key bytea default null)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  deadline timestamptz;
  new_round_id uuid;
begin
  if current_user = 'authenticated' and token_digest is null and guest_ip_key is null then
    perform private.authorize_write(p_proof);
    select c.delete_after into deadline from public.cases c
      where c.id = start_hearing_round.case_id and c.user_id = (select auth.uid())
        and c.delete_after > statement_timestamp()
      for no key update;
  elsif current_user = 'service_role' and p_proof is null and octet_length(guest_ip_key) = 32 then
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
  if current_user = 'service_role' then
    if (select count(*) from public.rounds r where r.case_id = start_hearing_round.case_id) >= 5 then
      return jsonb_build_object('status', 'guest_limit');
    end if;
    perform shadowbox_rate_limits.count_guest_round(guest_ip_key);
  else
    perform shadowbox_rate_limits.count_user_round();
  end if;
  if deadline <= clock_timestamp() then
    raise sqlstate 'SB541' using message = 'Case expired while waiting to open a round.';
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
exception
  -- If either quota fails, undo all changes in this opening, including the first increment.
  when sqlstate 'SB540' then return jsonb_build_object('status', 'daily_limit');
  when sqlstate 'SB541' then return null;
end
$$;
revoke all on function public.start_hearing_round(uuid, text, jsonb, bytea, text, bytea)
  from public, anon, authenticated, service_role;
grant execute on function public.start_hearing_round(uuid, text, jsonb, bytea, text, bytea)
  to authenticated, service_role;
