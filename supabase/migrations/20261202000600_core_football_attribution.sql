grant create on schema football_api to football_api_reader;
set local role football_api_reader;

create view football_api.team_seasons as
select st.team_id,s.id season_id,s.season_key,s.start_year,s.competition_id,
       c.name competition,d.code source
from football.season_teams st join football.seasons s on s.id=st.season_id
join football.competitions c on c.id=s.competition_id join football.data_sources d on d.id=st.source_id;

create or replace view football_api.standings as
select s.season_id,s.team_id,s.as_of,s.table_key,s.rank,s.played,s.won,s.drawn,s.lost,s.goals_for,s.goals_against,s.points,
       t.name team,d.code source,s.goals_for-s.goals_against goal_difference,
       case when s.table_key='calculated-regular' then 'Calculated from results' else 'Official' end methodology
from football.standings s join football.teams t on t.id=s.team_id join football.data_sources d on d.id=s.source_id
where s.as_of=(select max(latest.as_of) from football.standings latest
               where (latest.season_id,latest.table_key,latest.source_id)=(s.season_id,s.table_key,s.source_id));

-- Keep the existing public columns and attach the exact attribution to every published statistic.
do $$
declare definition text;
begin
  select rtrim(pg_get_viewdef('football_api.player_statistics'::regclass),' ;'||chr(10)) into definition;
  execute 'create or replace view football_api.player_statistics as
    select core.*, observation.extra_metrics->>''attribution_url'' attribution_url,
           observation.extra_metrics->>''statistic_source'' methodology
    from ('||definition||') core
    join football.data_sources provider on provider.code=core.source
    join football.player_season_statistics observation
      on (observation.season_id,observation.team_id,observation.player_id,observation.source_id)
       =(core.season_id,core.team_id,core.player_id,provider.id)';
end $$;

revoke all on football_api.team_seasons from public,authenticated,service_role;
grant select on football_api.team_seasons to anon;
reset role;
revoke create on schema football_api from football_api_reader;
