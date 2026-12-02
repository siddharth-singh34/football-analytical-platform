-- Keep image license evidence with the exact entity mapping.
create table football.entity_media (
  player_id bigint references football.players,
  team_id bigint references football.teams,
  competition_id bigint references football.competitions,
  image_url text not null check (image_url ~ '^https://(upload|thumb)\.wikimedia\.org/wikipedia/commons/'),
  file_page text not null check (file_page ~ '^https://commons\.wikimedia\.org/wiki/File:'),
  license_name text not null,
  license_url text not null check (license_url ~ '^https://creativecommons\.org/'),
  artist text,
  checked_at timestamptz not null default now(),
  check (num_nonnulls(player_id,team_id,competition_id)=1),
  unique (player_id),unique (team_id),unique (competition_id)
);
alter table football.entity_media enable row level security;
alter table football.entity_media force row level security;
revoke all on football.entity_media from public,anon,authenticated,service_role;
grant select on football.entity_media to football_api_reader;
create policy public_commons_media on football.entity_media for select to football_api_reader using (true);

alter table football.players add column height_cm smallint check (height_cm between 140 and 220);
alter table football.players add column height_source text;
alter table football.players add column height_url text;
grant create on schema football_api to football_api_reader;
set local role football_api_reader;

create or replace view football_api.players as
select p.id,p.slug,p.name,p.nationality_code,p.primary_position,d.code source,p.born_on,
       p.height_cm,p.height_source,p.height_url,m.image_url,m.file_page,m.license_name,m.license_url,m.artist
from football.players p join football.data_sources d on d.id=p.source_id
left join football.entity_media m on m.player_id=p.id;

create or replace view football_api.teams as
select t.id,t.slug,t.name,t.country_code,t.team_type,d.code source,
       m.image_url,m.file_page,m.license_name,m.license_url,m.artist
from football.teams t join football.data_sources d on d.id=t.source_id
left join football.entity_media m on m.team_id=t.id;

create or replace view football_api.competitions as
select c.id,c.slug,c.name,c.country_code,c.competition_type,d.code source,
       m.image_url,m.file_page,m.license_name,m.license_url,m.artist
from football.competitions c join football.data_sources d on d.id=c.source_id
left join football.entity_media m on m.competition_id=c.id;

create or replace view football_api.team_statistics as
select s.season_id,s.team_id,t.name team,s.played,s.goals_for,s.goals_against,s.clean_sheets,s.expected_goals,
       s.extra_metrics->>'statistic_source' methodology,d.code source,ss.competition_id,ss.start_year,ss.season_key
from football.team_season_statistics s join football.seasons ss on ss.id=s.season_id
join football.teams t on t.id=s.team_id join football.data_sources d on d.id=s.source_id;

do $$
declare definition text;
begin
  select rtrim(pg_get_viewdef('football_api.player_statistics'::regclass),' ;'||chr(10)) into definition;
  execute 'create or replace view football_api.player_statistics as
    select core.*, season.start_year, observation.extra_metrics->>''assists_url'' assists_url,
           observation.extra_metrics->>''minutes_method'' minutes_method
    from ('||definition||') core
    join football.seasons season on season.id=core.season_id
    join football.data_sources provider on provider.code=core.source
    join football.player_season_statistics observation
      on (observation.season_id,observation.team_id,observation.player_id,observation.source_id)
       =(core.season_id,core.team_id,core.player_id,provider.id)';
end $$;
reset role;
revoke create on schema football_api from football_api_reader;
