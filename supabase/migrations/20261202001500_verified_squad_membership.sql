-- A verified competitive appearance establishes squad membership even when the
-- player transferred before the roster snapshot. Never infer shirt or position.
grant create on schema football_api to football_api_reader;
set local role football_api_reader;
create or replace view football_api.squads as
select r.*,'Published squad'::text membership_method
from football_archive.squads r where r.season_id in (select id from football_api.seasons)
union all
select s.season_id,s.team_id,s.player_id,p.name,null::smallint,p.primary_position,p.nationality_code,p.born_on,
       t.name,t.name,s.extra_metrics->>'attribution_url',d.code,se.competition_id,se.season_key,se.start_year,c.name,se.season_label,
       'Verified league appearance'::text
from football.player_season_statistics s join football_api.seasons se on se.id=s.season_id
join football.teams t on t.id=s.team_id join football.players p on p.id=s.player_id
join football.data_sources d on d.id=s.source_id join football_api.competitions c on c.id=se.competition_id
where s.appearances>0 and s.extra_metrics->>'attribution_url' is not null and not exists (
  select 1 from football.player_squads r where (r.season_id,r.team_id,r.player_id)=(s.season_id,s.team_id,s.player_id));
reset role;
revoke create on schema football_api from football_api_reader;
notify pgrst,'reload schema';
