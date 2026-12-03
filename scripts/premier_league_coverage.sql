-- One row per published season. Registered includes verified squad or stat rows.
-- Confirmed activity additionally requires a recorded appearance, goal, starter,
-- substitution or played match minutes. Transfers count once within a season.
with season as (select s.id,s.start_year from football.seasons s join football.competitions c on c.id=s.competition_id
  where c.slug='pl' and s.start_year>=2010),
matches as (select m.id,m.season_id from football.matches m join season s on s.id=m.season_id),
played as (
  select m.season_id,l.player_id from football.match_lineups l join matches m on m.id=l.match_id where l.starting
  union select m.season_id,p.player_id from football.match_player_statistics p join matches m on m.id=p.match_id where p.minutes is not null
  union select m.season_id,e.player_id from football.match_events e join matches m on m.id=e.match_id
    where e.player_id is not null and e.event_type in ('substitution','goal','penalty_goal','own_goal')
  union select m.season_id,e.related_player_id from football.match_events e join matches m on m.id=e.match_id
    where e.related_player_id is not null and e.event_type='substitution'
), members as (
  select season_id,player_id from football.player_squads where season_id in (select id from season)
  union select season_id,player_id from football.player_season_statistics where season_id in (select id from season)
  union select season_id,player_id from played
), per_player as (
  select m.season_id,m.player_id, bool_or(s.appearances>0 or s.goals>0 or played.player_id is not null) active,
    bool_or(s.appearances is not null) apps,bool_or(s.goals is not null) goals,bool_or(s.minutes is not null) mins,
    bool_or(s.assists is not null) assists,bool_or(s.shots is not null or s.passes is not null or s.dribbles is not null
      or s.tackles is not null or s.saves is not null or s.expected_goals is not null or s.expected_assists is not null) advanced
  from members m left join football.player_season_statistics s using(season_id,player_id)
  left join played using(season_id,player_id) group by m.season_id,m.player_id
)
select s.start_year as season_start,(select count(*) from football.season_teams t where t.season_id=s.id) clubs,
 (select count(*) from matches m where m.season_id=s.id) fixtures,
 (select count(*) from football.matches m where m.season_id=s.id and m.status='finished') results,
 count(p.id) known,count(*) filter(where a.active) active,
 count(*) filter(where a.apps) apps,count(*) filter(where a.goals) goals,
 count(*) filter(where a.active and a.apps) active_apps,count(*) filter(where a.active and a.goals) active_goals,
 count(*) filter(where a.active and a.mins) active_minutes,count(*) filter(where a.active and a.assists) active_assists,
 count(p.born_on) dob,count(p.height_cm) height,count(p.nationality_code) nationality,count(p.primary_position) position,
 count(media.player_id) photos,count(*) filter(where a.advanced) advanced
from season s left join per_player a on a.season_id=s.id left join football.players p on p.id=a.player_id
left join football.entity_media media on media.player_id=p.id group by s.id,s.start_year order by s.start_year desc;
