-- Add public filtering fields without exposing source IDs or private schema tables.
begin;
grant create on schema football_api to football_api_reader;
set local role football_api_reader;

create or replace view football_api.team_statistics as
select s.season_id,s.team_id,t.name team,s.played,s.goals_for,s.goals_against,s.clean_sheets,s.expected_goals,
       s.extra_metrics->>'statistic_source' methodology,d.code source,ss.competition_id
from football.team_season_statistics s join football.seasons ss on ss.id=s.season_id
join football.teams t on t.id=s.team_id join football.data_sources d on d.id=s.source_id;

create or replace view football_api.player_statistics as
select s.season_id,s.team_id,s.player_id,p.name player,s.appearances,s.minutes,s.goals,s.assists,s.passes,s.shots,
       s.dribbles,s.tackles,s.saves,s.expected_goals,s.expected_assists,d.code source,
       p.primary_position,ss.competition_id
from football.player_season_statistics s join football.seasons ss on ss.id=s.season_id
join football.players p on p.id=s.player_id join football.data_sources d on d.id=s.source_id;

reset role;
revoke create on schema football_api from football_api_reader;
grant select on football_api.team_statistics,football_api.player_statistics to anon;
commit;
