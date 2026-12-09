-- Cases belong to a signed-in user or to one expiring guest token digest.
create table public.cases (
  id uuid primary key default gen_random_uuid(),
  user_id text default auth.uid(),
  guest_token_hash bytea unique,
  type text not null check (type in ('LTB_T6', 'SMALL_CLAIMS')),
  title text not null check (btrim(title) <> ''),
  hearing_date date check (isfinite(hearing_date)),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  notes text,
  consent_at timestamptz check (isfinite(consent_at)),
  created_at timestamptz not null default statement_timestamp() check (isfinite(created_at)),
  delete_after timestamptz not null,
  retention_extended boolean not null default false,
  next_exhibit_number integer not null default 1 check (next_exhibit_number > 0),
  constraint cases_has_one_owner check (
    (user_id is not null and btrim(user_id) <> '' and guest_token_hash is null and consent_at is not null)
    or (user_id is null and guest_token_hash is not null and octet_length(guest_token_hash) = 32 and consent_at is null)
  ),
  constraint cases_retention_window check (
    (guest_token_hash is not null and not retention_extended and delete_after = created_at + interval '24 hours')
    or (user_id is not null and (
      (not retention_extended and delete_after = created_at + interval '720 hours')
      or (retention_extended and delete_after > created_at + interval '720 hours'
        and delete_after <= created_at + interval '1440 hours')
    ))
  )
);

create index cases_user_id_idx on public.cases (user_id);
create index cases_delete_after_idx on public.cases (delete_after);

create schema shadowbox_private;
revoke all on schema shadowbox_private from public, anon, authenticated, service_role;

-- An authenticated writer can request the extension by flipping one field.
-- The trigger owns the deadline and preserves an awarded extension on later edits.
create function shadowbox_private.set_case_retention() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  extended_deadline timestamptz;
begin
  if tg_op = 'INSERT' then
    new.retention_extended := false;
    new.delete_after := new.created_at + case
      when new.guest_token_hash is not null then interval '24 hours' else interval '720 hours'
    end;
    return new;
  end if;

  if old.retention_extended and not new.retention_extended then
    raise check_violation using message = 'A case retention extension cannot be reset.';
  end if;

  new.delete_after := old.delete_after;
  if new.retention_extended and not old.retention_extended then
    if new.user_id is null or new.hearing_date is null
      or old.delete_after <= statement_timestamp()
      or new.hearing_date <= (old.delete_after at time zone 'America/Toronto')::date then
      raise check_violation using message = 'This case is not eligible for a retention extension.';
    end if;

    -- Keep the case through the day after the hearing in Toronto, capped at 60 days.
    extended_deadline := (new.hearing_date + 2)::timestamp at time zone 'America/Toronto';
    new.delete_after := least(extended_deadline, old.created_at + interval '1440 hours');
  end if;
  return new;
end
$$;

revoke execute on function shadowbox_private.set_case_retention() from public, anon, authenticated, service_role;
create trigger set_case_retention before insert or update on public.cases
  for each row execute function shadowbox_private.set_case_retention();

alter table public.cases enable row level security;
revoke all on public.cases from public, anon, authenticated, service_role;
grant select, delete on public.cases to authenticated, service_role;
grant insert (type, title, hearing_date, details, notes, consent_at) on public.cases to authenticated;
grant insert (user_id, guest_token_hash, type, title, hearing_date, details, notes, consent_at) on public.cases to service_role;
grant update (type, title, hearing_date, details, notes, retention_extended) on public.cases to authenticated, service_role;

create policy cases_select_own on public.cases for select to authenticated
  using (user_id = (select auth.uid()) and delete_after > statement_timestamp());
create policy cases_insert_own on public.cases for insert to authenticated
  with check (user_id = (select auth.uid()) and delete_after > statement_timestamp());
create policy cases_update_own on public.cases for update to authenticated
  using (user_id = (select auth.uid()) and delete_after > statement_timestamp())
  with check (user_id = (select auth.uid()) and delete_after > statement_timestamp());
create policy cases_delete_own on public.cases for delete to authenticated
  using (user_id = (select auth.uid()) and delete_after > statement_timestamp());
