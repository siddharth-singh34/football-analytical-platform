-- Store publication choices separately from the full historical archive.
create table football.public_competition_scope (
  slug text primary key references football.competitions(slug),
  first_season integer not null check (first_season between 1800 and 9998)
);
alter table football.public_competition_scope enable row level security;
alter table football.public_competition_scope force row level security;
revoke all on football.public_competition_scope from public,anon,authenticated,service_role;
grant select on football.public_competition_scope to football_api_reader;
create policy read_scope on football.public_competition_scope for select to football_api_reader using (true);
insert into football.public_competition_scope values ('pl',2020);

-- Keep the full view definitions and their dependencies private. Every public
-- relation below filters before PostgREST applies search, pagination or ordering.
create schema football_archive;
revoke all on schema football_archive from public,anon,authenticated,service_role;
grant usage,create on schema football_archive,football_api to football_api_reader;
set local role football_api_reader;
do $$
declare v text;
begin
  for v in select viewname from pg_views where schemaname='football_api' loop
    execute format('revoke all on football_api.%I from anon',v);
    execute format('alter view football_api.%I set schema football_archive',v);
  end loop;
end $$;

create view football_api.competitions as select c.* from football_archive.competitions c
join football.public_competition_scope cfg using(slug);
create view football_api.seasons as select s.* from football_archive.seasons s
join football_api.competitions c on c.id=s.competition_id
join football.public_competition_scope cfg using(slug) where s.start_year>=cfg.first_season;

create view football_archive.active_teams as select distinct st.season_id,st.team_id
from football.season_teams st join football_api.seasons s on s.id=st.season_id;
create view football_api.teams as select t.* from football_archive.teams t
where t.id in (select team_id from football_archive.active_teams);
create view football_api.competition_teams as
select distinct s.competition_id,t.id,t.slug,t.name,t.country_code,d.code source
from football.season_teams st join football_api.seasons s on s.id=st.season_id
join football.teams t on t.id=st.team_id join football.data_sources d on d.id=st.source_id;

do $$
declare v text;
begin
  foreach v in array array['fixtures','squads','team_seasons','standings','team_statistics','team_splits','player_match_log'] loop
    execute format('create view football_api.%I as select r.* from football_archive.%I r
      where r.season_id in (select id from football_api.seasons)',v,v);
  end loop;
  foreach v in array array['match_team_statistics','match_player_statistics','goal_events','timeline','lineups'] loop
    execute format('create view football_api.%I as select r.* from football_archive.%I r
      where r.match_id in (select m.id from football.matches m join football_api.seasons s on s.id=m.season_id)',v,v);
  end loop;
end $$;

create view football_archive.active_players as
with matches as (select m.id from football.matches m join football_api.seasons s on s.id=m.season_id)
select player_id from football.player_squads where season_id in (select id from football_api.seasons)
union select player_id from football.player_season_statistics where season_id in (select id from football_api.seasons)
union select player_id from football.match_lineups where match_id in (select id from matches)
union select player_id from football.match_player_statistics where match_id in (select id from matches)
union select player_id from football.match_events where match_id in (select id from matches)
union select related_player_id from football.match_events where match_id in (select id from matches);
create view football_api.players as select p.* from football_archive.players p
where p.id in (select player_id from football_archive.active_players);
create view football_api.player_redirects as select r.* from football_archive.player_redirects r
where r.player_id in (select player_id from football_archive.active_players);

-- Match time includes substitutes. Only publish a season start total when every
-- verified appearance has an explicit lineup role and matches the season total.
create view football_api.player_statistics as
select r.*, case when r.minutes is not null and r.appearances=a.known_games and a.known_games=a.games
                 then a.starts end starts
from football_archive.player_statistics r
left join (
  select m.season_id,p.team_id,p.player_id,d.code source,count(*) games,count(l.starting) known_games,
         count(*) filter (where l.starting) starts
  from football.match_player_statistics p join football.matches m on m.id=p.match_id
  join football.data_sources d on d.id=p.source_id
  left join football.match_lineups l on (l.match_id,l.team_id,l.player_id,l.source_id)=(p.match_id,p.team_id,p.player_id,p.source_id)
  where p.minutes is not null and m.season_id in (select id from football_api.seasons)
  group by m.season_id,p.team_id,p.player_id,d.code
) a using(season_id,team_id,player_id,source)
where r.season_id in (select id from football_api.seasons);

create view football_api.sources as
with season_ids as (select id from football_api.seasons), observations as (
  select source_id,update_id from football.matches where season_id in (select id from season_ids)
  union select source_id,update_id from football.player_squads where season_id in (select id from season_ids)
  union select source_id,update_id from football.player_season_statistics where season_id in (select id from season_ids)
  union select source_id,update_id from football.team_season_statistics where season_id in (select id from season_ids)
  union select source_id,update_id from football.players where id in (select player_id from football_archive.active_players)
)
select d.code,d.name,d.license_notes,max(u.finished_at) last_updated from observations o
join football.data_sources d on d.id=o.source_id join football.data_updates u on u.id=o.update_id and u.source_id=d.id
group by d.id,d.code,d.name,d.license_notes;

revoke all on all tables in schema football_api from public,authenticated,service_role;
grant select on all tables in schema football_api to anon;
reset role;
revoke create on schema football_archive,football_api from football_api_reader;
notify pgrst,'reload schema';
