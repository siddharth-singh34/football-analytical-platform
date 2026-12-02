-- Public football records, with roster provenance and calculated summaries.
set local search_path = football, pg_catalog;

create table player_squads (
  season_id bigint not null,
  team_id bigint not null,
  player_id bigint not null references players,
  source_id bigint not null references data_sources,
  update_id bigint not null,
  shirt_number smallint check (shirt_number > 0),
  position text check (position in ('gk','df','mf','fw')),
  club_name text,
  attribution_url text,
  primary key (season_id,team_id,player_id,source_id),
  foreign key (season_id,team_id) references season_teams,
  foreign key (source_id,update_id) references data_updates (source_id,id)
);
create index player_squads_player_idx on player_squads (player_id,season_id);
alter table player_squads enable row level security;
alter table player_squads force row level security;
revoke all on player_squads from public, anon, authenticated, service_role;
grant select on player_squads,match_lineups to football_api_reader;
create policy public_licensed_read on player_squads for select to football_api_reader
  using (exists (select 1 from football.data_sources d where d.id=player_squads.source_id));
create policy public_licensed_read on match_lineups for select to football_api_reader
  using (exists (select 1 from football.data_sources d where d.id=match_lineups.source_id));
alter policy public_licensed_read on data_sources to football_api_reader
  using (code in ('openfootball','openligadb','openfootballbase'));
grant create on schema football_api to football_api_reader;

set local role football_api_reader;

create or replace view football_api.players as
select p.id,p.slug,p.name,p.nationality_code,p.primary_position,d.code source,p.born_on
from football.players p join football.data_sources d on d.id=p.source_id;

create or replace view football_api.standings as
select s.season_id,s.team_id,s.as_of,s.table_key,s.rank,s.played,s.won,s.drawn,s.lost,s.goals_for,s.goals_against,s.points,
       t.name team,d.code source, s.goals_for-s.goals_against goal_difference,
       case when s.table_key='calculated-regular' then 'Calculated from results' else 'Official' end methodology
from football.standings s join football.teams t on t.id=s.team_id join football.data_sources d on d.id=s.source_id;

create view football_api.squads as
select s.season_id,s.team_id,s.player_id,p.name player,s.shirt_number,coalesce(s.position,p.primary_position) position,
       p.nationality_code,p.born_on,t.name team,s.club_name,s.attribution_url,d.code source,
       ss.competition_id, ss.season_key, ss.start_year
from football.player_squads s join football.players p on p.id=s.player_id
join football.teams t on t.id=s.team_id join football.seasons ss on ss.id=s.season_id
join football.data_sources d on d.id=s.source_id;

create view football_api.lineups as
select l.match_id,l.team_id,l.player_id,t.name team,p.name player,
       case when l.starting then 'Starter' when l.starting=false then 'Bench' end lineup_role,
       l.shirt_number,l.position, mt.side,d.code source
from football.match_lineups l join football.players p on p.id=l.player_id
join football.teams t on t.id=l.team_id
join football.match_teams mt on mt.match_id=l.match_id and mt.team_id=l.team_id
join football.data_sources d on d.id=l.source_id;

create view football_api.timeline as
select e.match_id,e.event_key,e.team_id,t.name team,e.player_id,p.name player,e.minute,e.added_minute,
       e.event_type,e.detail,d.code source
from football.match_events e join football.data_sources d on d.id=e.source_id
left join football.teams t on t.id=e.team_id left join football.players p on p.id=e.player_id;

create view football_api.team_splits as
with scored as (
  select f.season_id,f.home_id team_id,'Home' side,f.home_goals gf,f.away_goals ga,f.source from football_api.fixtures f where status='finished'
  union all
  select f.season_id,f.away_id,'Away',f.away_goals,f.home_goals,f.source from football_api.fixtures f where status='finished'
)
select s.season_id,s.team_id,ss.season_key,s.side,count(*) played,
       count(*) filter(where gf>ga) won,count(*) filter(where gf=ga) drawn,count(*) filter(where gf<ga) lost,
       sum(gf) goals_for,sum(ga) goals_against,count(*) filter(where ga=0) clean_sheets,s.source
from scored s join football.seasons ss on ss.id=s.season_id
where gf is not null and ga is not null
group by s.season_id,s.team_id,ss.season_key,s.side,s.source;

create or replace view football_api.player_statistics as
with eligible as (
  select s.season_id,s.player_id,s.team_id,s.source_id,
         count(*) over cohort cohort_size,
         percent_rank() over (partition by s.season_id,s.source_id,p.primary_position order by s.goals*90.0/s.minutes) goals_percentile,
         percent_rank() over (partition by s.season_id,s.source_id,p.primary_position order by s.assists*90.0/s.minutes nulls first) assists_percentile,
         count(s.assists) over cohort assists_count
  from football.player_season_statistics s join football.players p on p.id=s.player_id
  where s.minutes>=450 and s.goals is not null and p.primary_position is not null
  window cohort as (partition by s.season_id,s.source_id,p.primary_position)
)
select s.season_id,s.team_id,s.player_id,p.name player,s.appearances,s.minutes,s.goals,s.assists,s.passes,s.shots,
       s.dribbles,s.tackles,s.saves,s.expected_goals,s.expected_assists,d.code source,
       p.primary_position,ss.competition_id,ss.season_key,t.name team,
       round(s.goals*90.0/nullif(s.minutes,0),2) goals_per_90,
       round(s.assists*90.0/nullif(s.minutes,0),2) assists_per_90,
       case when e.cohort_size>=20 then round((100*e.goals_percentile)::numeric,1) end goals_percentile,
       case when e.cohort_size>=20 and e.assists_count=e.cohort_size and s.assists is not null
            then round((100*e.assists_percentile)::numeric,1) end assists_percentile
from football.player_season_statistics s join football.seasons ss on ss.id=s.season_id
join football.players p on p.id=s.player_id join football.data_sources d on d.id=s.source_id
join football.teams t on t.id=s.team_id
left join eligible e on (e.season_id,e.player_id,e.team_id,e.source_id)=(s.season_id,s.player_id,s.team_id,s.source_id);

revoke all on football_api.squads,football_api.lineups,football_api.timeline,football_api.team_splits
from public, authenticated, service_role;
grant select on football_api.squads,football_api.lineups,football_api.timeline,football_api.team_splits to anon;
reset role;
revoke create on schema football_api from football_api_reader;
