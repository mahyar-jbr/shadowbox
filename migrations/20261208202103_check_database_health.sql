-- A real query through the Data API, without granting access to case data.
create function public.database_health() returns boolean
language sql stable security invoker set search_path = ''
as $$
  select count(*) = 6
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and c.relname in ('cases', 'exhibits', 'events', 'rounds', 'turns', 'metrics')
$$;
revoke all on function public.database_health() from public, anon, authenticated, service_role;
grant execute on function public.database_health() to anon;
