-- The scheduler can only refresh the licensed OpenLigaDB feed.
create role football_ingest nologin nobypassrls;
grant football_ingest to postgres;
grant usage on schema football to football_ingest;
grant select on football.schema_migrations to football_ingest;
create policy ingestion_migration_read on football.schema_migrations
for select to football_ingest using (true);
grant select on football.competitions, football.seasons, football.matches, football.data_sources to football_ingest;
create policy ingestion_metadata_select on football.competitions for select to football_ingest using (true);
create policy ingestion_metadata_select on football.seasons for select to football_ingest using (true);
create policy ingestion_metadata_select on football.matches for select to football_ingest using (true);
create policy ingestion_metadata_select on football.data_sources for select to football_ingest using (true);
create policy ingestion_metadata_write on football.data_sources for all to football_ingest
using (code='openligadb') with check (code='openligadb');
grant insert, update on football.data_sources to football_ingest;
grant usage on sequence football.data_sources_id_seq to football_ingest;

do $$
declare t text;
begin
  foreach t in array array['data_updates','competitions','seasons','teams','matches',
    'season_teams','match_teams','external_ids','match_events']
  loop
    execute format('grant select, insert, update on football.%I to football_ingest',t);
    execute format('create policy ingestion_provider on football.%I for all to football_ingest using (exists (select 1 from football.data_sources d where d.id=%I.source_id and d.code=''openligadb'')) with check (exists (select 1 from football.data_sources d where d.id=%I.source_id and d.code=''openligadb''))',t,t,t);
  end loop;
end $$;
grant usage on sequence football.data_updates_id_seq, football.competitions_id_seq,
  football.seasons_id_seq, football.teams_id_seq, football.matches_id_seq,
  football.external_ids_id_seq to football_ingest;
