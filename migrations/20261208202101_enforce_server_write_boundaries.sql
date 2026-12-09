-- The browser and Hono share the authenticated role when using a user JWT.
-- Keep owner reads. Leave signed-in mutations closed pending an agreed trust path.
revoke insert, update, delete on public.cases, public.exhibits, public.events, public.rounds, public.turns from authenticated;

-- Table-level REVOKE does not clear the existing column-level grants.
revoke insert (type, title, hearing_date, details, notes, consent_at),
  update (type, title, hearing_date, details, notes, retention_extended) on public.cases from authenticated;
revoke insert (case_id, title, doc_date, s3_key, masked_text, status),
  update (title, doc_date, s3_key, masked_text, status) on public.exhibits from authenticated;
revoke insert (case_id, event_date, what, exhibit_id, source, approved),
  update (event_date, what, exhibit_id, source, approved) on public.events from authenticated;
revoke insert (case_id, mode, phase), update (phase, closed_at) on public.rounds from authenticated;
revoke insert (round_id, seq, speaker, question_id, text, spoken_ms, guard_flag, client_turn_id, step_result),
  update (text, spoken_ms, guard_flag, step_result) on public.turns from authenticated;

drop policy cases_insert_own on public.cases;
drop policy cases_update_own on public.cases;
drop policy cases_delete_own on public.cases;
drop policy exhibits_insert_own on public.exhibits;
drop policy exhibits_update_own on public.exhibits;
drop policy exhibits_delete_own on public.exhibits;
drop policy events_insert_own on public.events;
drop policy events_update_own on public.events;
drop policy events_delete_own on public.events;
drop policy rounds_insert_own on public.rounds;
drop policy rounds_update_own on public.rounds;
drop policy rounds_delete_own on public.rounds;
drop policy turns_insert_own on public.turns;
drop policy turns_update_own on public.turns;
drop policy turns_delete_own on public.turns;

-- Service-role grants are unchanged except for removing survey free-text writes.
revoke update (comment) on public.metrics from service_role;
alter table public.metrics add constraint metrics_no_retained_comment check (comment is null);

-- Validate existing keys without rewriting any records or deleting objects.
do $$
begin
  if exists (
    select 1
    from public.exhibits e
    join public.cases c on c.id = e.case_id
    cross join lateral (
      select 'cases/' || c.user_id || '/' || e.case_id::text || '/exhibits/' || e.id::text as stem
    ) key_path
    where e.s3_key is not null and (
      c.user_id is null or c.user_id = '' or c.user_id ~ '[^A-Za-z0-9_-]'
      or e.s3_key not in (stem || '.jpg', stem || '.jpeg', stem || '.png', stem || '.webp', stem || '.pdf')
    )
  ) then
    raise check_violation using message = 'Existing exhibits have noncanonical storage keys.';
  end if;
end
$$;

-- The trigger runs as the existing caller and needs no elevated grants.
create function shadowbox_private.check_exhibit_storage_key() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  case_owner text;
  stem text;
begin
  if tg_op = 'UPDATE' then
    if old.s3_key is not null and new.s3_key is distinct from old.s3_key then
      raise check_violation using message = 'An exhibit storage key cannot be replaced.';
    end if;
  end if;

  if new.s3_key is null then
    return new;
  end if;

  select user_id into case_owner from public.cases where id = new.case_id;
  if case_owner is null or case_owner = '' or case_owner ~ '[^A-Za-z0-9_-]' then
    raise check_violation using message = 'An exhibit storage key requires a valid signed-in case owner.';
  end if;

  stem := 'cases/' || case_owner || '/' || new.case_id::text || '/exhibits/' || new.id::text;
  if new.s3_key not in (stem || '.jpg', stem || '.jpeg', stem || '.png', stem || '.webp', stem || '.pdf') then
    raise check_violation using message = 'An exhibit storage key must match its owner, case and exhibit.';
  end if;

  return new;
end
$$;

revoke execute on function shadowbox_private.check_exhibit_storage_key()
  from public, anon, authenticated, service_role;
create trigger check_exhibit_storage_key before insert or update of s3_key on public.exhibits
  for each row execute function shadowbox_private.check_exhibit_storage_key();
