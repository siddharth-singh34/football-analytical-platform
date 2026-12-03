-- Refresh attributed portraits for the active player directory only.
grant usage on schema football_api to football_fixture_refresh;
grant select on football_api.players,football_api.squads to football_fixture_refresh;
grant select,insert on football.entity_media to football_fixture_refresh;
create policy fixture_media_read on football.entity_media for select to football_fixture_refresh using (true);
create policy fixture_media_insert on football.entity_media for insert to football_fixture_refresh with check (
  player_id in (select id from football_api.players) and team_id is null and competition_id is null);
create policy fixture_media_checkpoint on football.data_updates for all to football_fixture_refresh
using (source_id=(select id from football.data_sources where code='openfootballbase') and resource='scheduler/commons/portraits')
with check (source_id=(select id from football.data_sources where code='openfootballbase') and resource='scheduler/commons/portraits');
