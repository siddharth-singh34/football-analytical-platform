-- A dedicated Actions login may inherit this role. No player or archive writes.
create role football_fixture_refresh nologin nobypassrls;
grant football_fixture_refresh to postgres;
grant usage on schema football to football_fixture_refresh;
do $$
declare t text;
begin
  foreach t in array array['schema_migrations','data_sources','public_competition_scope','competitions','seasons','teams',
    'season_teams','external_ids','matches','match_teams','data_updates','team_season_statistics','standings'] loop
    execute format('grant select on football.%I to football_fixture_refresh',t);
    execute format('create policy fixture_refresh_read on football.%I for select to football_fixture_refresh using(true)',t);
  end loop;
end $$;
grant select,insert on football.player_season_statistics to football_fixture_refresh;
create policy fixture_stats_read on football.player_season_statistics for select to football_fixture_refresh using (true);
create policy fixture_career_insert on football.player_season_statistics for insert to football_fixture_refresh with check (
  source_id=(select id from football.data_sources where code='openfootballbase')
  and season_id in (select s.id from football.seasons s join football.competitions c on c.id=s.competition_id
    join football.public_competition_scope cfg using(slug) where s.start_year>=cfg.first_season));
create policy fixture_career_log on football.data_updates for all to football_fixture_refresh
using (source_id=(select id from football.data_sources where code='openfootballbase') and resource='scheduler/openfootballbase/scoped-career-v1')
with check (source_id=(select id from football.data_sources where code='openfootballbase') and resource='scheduler/openfootballbase/scoped-career-v1');
-- The job uses existing verified season/team/match identities. Fail closed on
-- fixture renames or an unprovisioned season instead of creating duplicates.
grant insert,update on football.data_updates,football.team_season_statistics,football.standings to football_fixture_refresh;
grant usage on sequence football.data_updates_id_seq to football_fixture_refresh;
grant update(status,round_label,kickoff_at,match_date,update_id) on football.matches to football_fixture_refresh;
grant update(goals,update_id) on football.match_teams to football_fixture_refresh;
do $$
declare t text; guard text;
begin
  foreach t in array array['data_updates','matches','match_teams','team_season_statistics','standings'] loop
    guard := 'source_id=(select id from football.data_sources where code=''openfootball'')';
    if t='data_updates' then
      guard := guard || ' and resource like ''scheduler/openfootball/%''';
    else
      guard := guard || case when t='match_teams' then ' and match_id in (select m.id from football.matches m where m.season_id'
                             else ' and season_id' end ||
        ' in (select s.id from football.seasons s join football.competitions c on c.id=s.competition_id
        join football.public_competition_scope cfg using(slug) where s.start_year>=cfg.first_season)' ||
        case when t='match_teams' then ')' else '' end;
    end if;
    execute format('create policy fixture_refresh_write on football.%I for all to football_fixture_refresh using (%s) with check (%s)',t,guard,guard);
  end loop;
end $$;
