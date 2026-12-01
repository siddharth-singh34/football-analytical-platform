-- Publish only curated sports data through an opt-in PostgREST schema.
create schema football_api;
create role football_api_reader nologin nobypassrls;
grant football_api_reader to postgres;
grant usage on schema football to football_api_reader;
grant usage, create on schema football_api to football_api_reader;
grant usage on schema football_api to anon;

do $$
declare t text;
begin
  foreach t in array array['data_sources','competitions','seasons','teams','players','matches',
    'match_teams','standings','player_season_statistics','team_season_statistics',
    'match_player_statistics','match_team_statistics','match_events','season_teams','data_updates']
  loop
    execute format('grant select on football.%I to football_api_reader',t);
    if t='data_sources' then
      execute 'create policy public_licensed_read on football.data_sources for select to football_api_reader using (code in (''openfootball'',''openligadb''))';
    else
      execute format('create policy public_licensed_read on football.%I for select to football_api_reader using (exists (select 1 from football.data_sources d where d.id=%I.source_id))',t,t);
    end if;
  end loop;
end $$;

set local role football_api_reader;
create view football_api.competitions as
select c.id,c.slug,c.name,c.country_code,c.competition_type,d.code source
from football.competitions c join football.data_sources d on d.id=c.source_id;

create view football_api.seasons as
select s.id,s.competition_id,s.season_key,s.start_year,s.starts_on,s.ends_on,d.code source
from football.seasons s join football.data_sources d on d.id=s.source_id;

create view football_api.teams as
select t.id,t.slug,t.name,t.country_code,t.team_type,d.code source
from football.teams t join football.data_sources d on d.id=t.source_id;

create view football_api.players as
select p.id,p.slug,p.name,p.nationality_code,p.primary_position,d.code source
from football.players p join football.data_sources d on d.id=p.source_id;

create view football_api.fixtures as
select m.id,m.season_id,ss.competition_id,m.kickoff_at,m.status,m.stage,m.round_label,
       h.team_id home_id,a.team_id away_id,ht.name home,at.name away,h.goals home_goals,a.goals away_goals,d.code source
from football.matches m join football.seasons ss on ss.id=m.season_id
join football.match_teams h on h.match_id=m.id and h.side='home'
join football.match_teams a on a.match_id=m.id and a.side='away'
join football.teams ht on ht.id=h.team_id join football.teams at on at.id=a.team_id
join football.data_sources d on d.id=m.source_id;

create view football_api.standings as
select s.season_id,s.team_id,s.as_of,s.table_key,s.rank,s.played,s.won,s.drawn,s.lost,s.goals_for,s.goals_against,s.points,
       t.name team,d.code source
from football.standings s join football.teams t on t.id=s.team_id join football.data_sources d on d.id=s.source_id;

create view football_api.team_statistics as
select s.season_id,s.team_id,t.name team,s.played,s.goals_for,s.goals_against,s.clean_sheets,s.expected_goals,
       s.extra_metrics->>'statistic_source' methodology,d.code source
from football.team_season_statistics s join football.teams t on t.id=s.team_id join football.data_sources d on d.id=s.source_id;

create view football_api.player_statistics as
select s.season_id,s.team_id,s.player_id,p.name player,s.appearances,s.minutes,s.goals,s.assists,s.passes,s.shots,
       s.dribbles,s.tackles,s.saves,s.expected_goals,s.expected_assists,d.code source
from football.player_season_statistics s join football.players p on p.id=s.player_id join football.data_sources d on d.id=s.source_id;

create view football_api.match_team_statistics as
select s.match_id,s.team_id,t.name team,s.formation,s.possession_pct,s.shots,s.shots_on_target,s.passes,s.tackles,s.saves,
       s.expected_goals,d.code source
from football.match_team_statistics s join football.teams t on t.id=s.team_id join football.data_sources d on d.id=s.source_id;

create view football_api.match_player_statistics as
select s.match_id,s.team_id,s.player_id,p.name player,s.minutes,s.goals,s.assists,s.shots,s.passes,s.dribbles,s.tackles,
       s.saves,s.expected_goals,s.expected_assists,d.code source
from football.match_player_statistics s join football.players p on p.id=s.player_id join football.data_sources d on d.id=s.source_id;

create view football_api.goal_events as
select s.match_id,s.event_key,s.team_id,s.player_id,s.minute,s.added_minute,s.event_type,s.detail,d.code source
from football.match_events s join football.data_sources d on d.id=s.source_id
where s.event_type in ('goal','own_goal','penalty_goal');

create view football_api.competition_teams as
select distinct s.competition_id,t.id,t.slug,t.name,t.country_code,d.code source
from football.season_teams st join football.seasons s on s.id=st.season_id
join football.teams t on t.id=st.team_id join football.data_sources d on d.id=st.source_id;

create view football_api.sources as
select d.code,d.name,d.license_notes,max(u.finished_at) last_updated
from football.data_sources d left join football.data_updates u
  on u.source_id=d.id and u.status in ('succeeded','partial') and u.resource not like 'scheduler/%'
group by d.id,d.code,d.name,d.license_notes;

revoke all on all tables in schema football_api from public, authenticated, service_role;
grant select on all tables in schema football_api to anon;
reset role;
revoke create on schema football_api from football_api_reader;
