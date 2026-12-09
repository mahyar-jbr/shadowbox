-- A timeline event may refer only to an exhibit in the same case.
create table public.events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  event_date date not null check (isfinite(event_date)),
  what text not null check (btrim(what) <> ''),
  exhibit_id uuid,
  source text not null check (source in ('ai', 'user')),
  approved boolean not null default false,
  foreign key (case_id, exhibit_id) references public.exhibits (case_id, id) on delete set null (exhibit_id)
);

create index events_case_date_idx on public.events (case_id, event_date, id);
create index events_exhibit_idx on public.events (case_id, exhibit_id) where exhibit_id is not null;

alter table public.events enable row level security;
revoke all on public.events from public, anon, authenticated, service_role;
grant select, delete on public.events to authenticated, service_role;
grant insert (case_id, event_date, what, exhibit_id, source, approved) on public.events to authenticated, service_role;
grant update (event_date, what, exhibit_id, source, approved) on public.events to authenticated, service_role;

create policy events_select_own on public.events for select to authenticated
  using (exists (select 1 from public.cases where cases.id = events.case_id));
create policy events_insert_own on public.events for insert to authenticated
  with check (exists (select 1 from public.cases where cases.id = events.case_id));
create policy events_update_own on public.events for update to authenticated
  using (exists (select 1 from public.cases where cases.id = events.case_id))
  with check (exists (select 1 from public.cases where cases.id = events.case_id));
create policy events_delete_own on public.events for delete to authenticated
  using (exists (select 1 from public.cases where cases.id = events.case_id));
