grant create on schema football_api to football_api_reader;
set local role football_api_reader;

create or replace view football_api.lineups as
select l.match_id,l.team_id,l.player_id,t.name team,p.name player,
       case when l.starting then 'Starter' when l.starting=false then 'Bench' end lineup_role,
       coalesce(l.shirt_number,r.shirt_number) shirt_number,
       coalesce(l.position,r.position) position,mt.side,d.code source
from football.match_lineups l join football.players p on p.id=l.player_id
join football.teams t on t.id=l.team_id
join football.matches m on m.id=l.match_id
join football.match_teams mt on mt.match_id=l.match_id and mt.team_id=l.team_id
join football.data_sources d on d.id=l.source_id
left join lateral (
  select case when count(distinct s.shirt_number)=1 then min(s.shirt_number) end shirt_number,
         case when count(distinct s.position)=1 then min(s.position) end position
  from football.player_squads s where (s.season_id,s.team_id,s.player_id)=(m.season_id,l.team_id,l.player_id)
) r on true;

create or replace view football_api.match_player_statistics as
select s.match_id,s.team_id,s.player_id,p.name player,s.minutes,s.goals,s.assists,s.shots,s.passes,s.dribbles,s.tackles,
       s.saves,s.expected_goals,s.expected_assists,d.code source,t.name team,
       s.extra_metrics->>'minutes_method' minutes_method
from football.match_player_statistics s join football.players p on p.id=s.player_id
join football.teams t on t.id=s.team_id join football.data_sources d on d.id=s.source_id;

reset role;
revoke create on schema football_api from football_api_reader;
