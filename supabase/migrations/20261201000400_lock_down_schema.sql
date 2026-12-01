-- Keep the application schema private until specific read policies are designed.
revoke all on schema football from public, anon, authenticated, service_role;
revoke all on all tables in schema football from public, anon, authenticated, service_role;
revoke all on all sequences in schema football from public, anon, authenticated, service_role;
revoke all on all functions in schema football from public, anon, authenticated, service_role;

alter default privileges in schema football
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema football
  revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges in schema football
  revoke all on functions from public, anon, authenticated, service_role;

do $$
declare
  relation record;
begin
  for relation in select tablename from pg_catalog.pg_tables where schemaname = 'football'
  loop
    execute format('alter table football.%I enable row level security', relation.tablename);
    execute format('alter table football.%I force row level security', relation.tablename);
  end loop;
end
$$;
