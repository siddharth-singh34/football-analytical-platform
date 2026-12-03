-- An independently published numerator can accompany verified nominal minutes
-- when the provider, exact club-season, player and appearance count are known.
grant create on schema football_archive,football_api to football_api_reader;
set local role football_api_reader;
alter view football_api.player_statistics rename to scoped_player_statistics;
revoke select on football_api.scoped_player_statistics from anon;
alter view football_api.scoped_player_statistics set schema football_archive;
create view football_api.player_statistics as
select r.season_id,r.team_id,r.player_id,r.player,r.appearances,r.minutes,r.goals,r.assists,
       r.passes,r.shots,r.dribbles,r.tackles,r.saves,r.expected_goals,r.expected_assists,r.source,
       r.primary_position,r.competition_id,r.season_key,r.team,
       coalesce(r.goals_per_90,round(n.goals*90.0/nullif(r.minutes,0),2)) goals_per_90,
       coalesce(r.assists_per_90,round(n.assists*90.0/nullif(r.minutes,0),2)) assists_per_90,
       r.goals_percentile,r.assists_percentile,r.attribution_url,r.methodology,r.start_year,r.assists_url,r.minutes_method,
       r.competition,r.season_label,r.last_updated,r.minutes_url,r.starts,
       case when r.goals_per_90 is null and r.minutes>0 and n.goals is not null then n.citation end rate_goals_url,
       case when r.assists_per_90 is null and r.minutes>0 and n.assists is not null then n.citation end rate_assists_url
from football_archive.scoped_player_statistics r
left join (
  select p.season_id,p.team_id,p.player_id,p.appearances,p.goals,p.assists,p.extra_metrics->>'attribution_url' citation
  from football.player_season_statistics p join football.data_sources d on d.id=p.source_id
  where d.code='openfootballbase' and p.appearances>0 and p.extra_metrics->>'attribution_url' is not null
) n on (n.season_id,n.team_id,n.player_id,n.appearances)=(r.season_id,r.team_id,r.player_id,r.appearances)
 and r.source='openfootball' and r.minutes>0 and r.minutes_method is not null;
revoke all on football_api.player_statistics from public,authenticated,service_role;
grant select on football_api.player_statistics to anon;
reset role;
revoke create on schema football_archive,football_api from football_api_reader;
notify pgrst,'reload schema';
