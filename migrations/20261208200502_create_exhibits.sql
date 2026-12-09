-- The case keeps its numbering counter even when an exhibit is deleted.
create table public.exhibits (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  number integer not null check (number > 0),
  title text not null check (btrim(title) <> ''),
  doc_date date check (isfinite(doc_date)),
  s3_key text check (btrim(s3_key) <> ''),
  masked_text text check (char_length(masked_text) <= 1500),
  status text not null default 'uploaded' check (status in ('uploaded', 'read', 'failed')),
  unique (case_id, number),
  unique (case_id, id)
);

create function shadowbox_private.allocate_exhibit_number() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  allocated_number integer;
begin
  -- Only this trigger can update the counter. The parent update locks the row
  -- and allocates a different number for each concurrent insert.
  update public.cases
    set next_exhibit_number = next_exhibit_number + 1
    where id = new.case_id and delete_after > statement_timestamp()
      and (
        user_id = (select auth.uid())
        or current_setting('role', true) = 'service_role'
        or session_user = 'service_role'
      )
    returning next_exhibit_number - 1 into allocated_number;
  if not found then
    raise insufficient_privilege using message = 'Exhibits require an accessible case.';
  end if;
  new.number := allocated_number;
  return new;
end
$$;

revoke execute on function shadowbox_private.allocate_exhibit_number() from public, anon, authenticated, service_role;
create trigger allocate_exhibit_number before insert on public.exhibits
  for each row execute function shadowbox_private.allocate_exhibit_number();

alter table public.exhibits enable row level security;
revoke all on public.exhibits from public, anon, authenticated, service_role;
grant select, delete on public.exhibits to authenticated, service_role;
grant insert (case_id, title, doc_date, s3_key, masked_text, status) on public.exhibits to authenticated, service_role;
grant update (title, doc_date, s3_key, masked_text, status) on public.exhibits to authenticated, service_role;

-- The parent lookup inherits cases' owner and expiry policies.
create policy exhibits_select_own on public.exhibits for select to authenticated
  using (exists (select 1 from public.cases where cases.id = exhibits.case_id));
create policy exhibits_insert_own on public.exhibits for insert to authenticated
  with check (exists (select 1 from public.cases where cases.id = exhibits.case_id));
create policy exhibits_update_own on public.exhibits for update to authenticated
  using (exists (select 1 from public.cases where cases.id = exhibits.case_id))
  with check (exists (select 1 from public.cases where cases.id = exhibits.case_id));
create policy exhibits_delete_own on public.exhibits for delete to authenticated
  using (exists (select 1 from public.cases where cases.id = exhibits.case_id));
