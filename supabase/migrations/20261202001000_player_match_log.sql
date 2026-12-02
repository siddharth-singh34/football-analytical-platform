alter table football.matches add column match_date date;
alter table football.player_season_statistics add column reviewed_at timestamptz;

update football.player_season_statistics s set reviewed_at=p.last_updated
from (
  select upstream_reference,max(finished_at) last_updated
  from football.data_updates
  where resource='core/published-tournament-metrics' and status='succeeded'
  group by upstream_reference
) p where s.extra_metrics->>'assists_url'=p.upstream_reference;

grant create on schema football_api to football_api_reader;
set local role football_api_reader;

create or replace view football_api.seasons as
select s.id,s.competition_id,s.season_key,s.start_year,s.starts_on,s.ends_on,d.code source,
       case when c.slug in ('wc','ec','bsa') then s.season_key
            when s.season_key=s.start_year::text then s.start_year::text||'/'||right((s.start_year+1)::text,2)
            else s.season_key end season_label
from football.seasons s join football.data_sources d on d.id=s.source_id
join football.competitions c on c.id=s.competition_id;

create or replace view football_api.squads as
select s.season_id,s.team_id,s.player_id,p.name player,s.shirt_number,coalesce(s.position,p.primary_position) position,
       p.nationality_code,p.born_on,t.name team,s.club_name,s.attribution_url,d.code source,
       se.competition_id,se.season_key,se.start_year,c.name competition,se.season_label
from football.player_squads s join football.players p on p.id=s.player_id
join football.teams t on t.id=s.team_id join football_api.seasons se on se.id=s.season_id
join football.competitions c on c.id=se.competition_id join football.data_sources d on d.id=s.source_id;

create or replace view football_api.fixtures as
select m.id,m.season_id,ss.competition_id,m.kickoff_at,m.status,m.stage,m.round_label,
       h.team_id home_id,a.team_id away_id,ht.name home,at.name away,h.goals home_goals,a.goals away_goals,d.code source,
       coalesce((m.kickoff_at at time zone 'Asia/Hong_Kong')::date,m.match_date) match_date
from football.matches m join football.seasons ss on ss.id=m.season_id
join football.match_teams h on h.match_id=m.id and h.side='home'
join football.match_teams a on a.match_id=m.id and a.side='away'
join football.teams ht on ht.id=h.team_id join football.teams at on at.id=a.team_id
join football.data_sources d on d.id=m.source_id;

create or replace view football_api.player_statistics as
with cohorts as (
  select season_id,source_id,primary_position,metric,player_id,minutes_method,
         percent_rank() over (partition by season_id,source_id,primary_position,minutes_method,metric order by rate) percentile,
         count(*) over (partition by season_id,source_id,primary_position,minutes_method,metric) cohort_size
  from (
    select s.season_id,s.source_id,p.primary_position,v.metric,s.player_id,min(s.extra_metrics->>'minutes_method') minutes_method,
           sum(v.amount)*90.0/nullif(sum(s.minutes),0) rate
    from football.player_season_statistics s join football.players p on p.id=s.player_id
    cross join lateral (values ('goals',s.goals),('assists',s.assists)) v(metric,amount)
    where p.primary_position is not null
    group by s.season_id,s.source_id,p.primary_position,v.metric,s.player_id
    having count(v.amount)=count(*) and count(nullif(s.minutes,0))=count(*) and sum(s.minutes)>=450
      and count(s.extra_metrics->>'minutes_method')=count(*) and count(distinct s.extra_metrics->>'minutes_method')=1
  ) eligible
)
select s.season_id,s.team_id,s.player_id,p.name player,s.appearances,s.minutes,s.goals,s.assists,s.passes,s.shots,
       s.dribbles,s.tackles,s.saves,s.expected_goals,s.expected_assists,d.code source,p.primary_position,
       se.competition_id,se.season_key,t.name team,round(s.goals*90.0/nullif(s.minutes,0),2) goals_per_90,
       round(s.assists*90.0/nullif(s.minutes,0),2) assists_per_90,
       case when g.cohort_size>=20 and s.goals is not null and s.minutes>0 then round((100*g.percentile)::numeric,1) end goals_percentile,
       case when a.cohort_size>=20 and s.assists is not null and s.minutes>0 then round((100*a.percentile)::numeric,1) end assists_percentile,
       s.extra_metrics->>'attribution_url' attribution_url,s.extra_metrics->>'statistic_source' methodology,
       se.start_year,s.extra_metrics->>'assists_url' assists_url,s.extra_metrics->>'minutes_method' minutes_method,
       c.name competition,se.season_label,greatest(u.finished_at,s.reviewed_at) last_updated,
       coalesce(s.extra_metrics->>'minutes_url',case when s.extra_metrics->>'minutes_method'='Published tournament minutes'
                then s.extra_metrics->>'assists_url' end) minutes_url
from football.player_season_statistics s join football.players p on p.id=s.player_id
join football.data_sources d on d.id=s.source_id join football.teams t on t.id=s.team_id
join football_api.seasons se on se.id=s.season_id join football.competitions c on c.id=se.competition_id
left join football.data_updates u on (u.source_id,u.id)=(s.source_id,s.update_id)
left join cohorts g on (g.season_id,g.source_id,g.player_id,g.metric)=(s.season_id,s.source_id,s.player_id,'goals')
  and g.minutes_method=s.extra_metrics->>'minutes_method'
left join cohorts a on (a.season_id,a.source_id,a.player_id,a.metric)=(s.season_id,s.source_id,s.player_id,'assists')
  and a.minutes_method=s.extra_metrics->>'minutes_method';

create view football_api.player_match_log as
with appearances as (
  select player_id,match_id,team_id from football.match_player_statistics
  union select player_id,match_id,team_id from football.match_lineups where starting
  union select player_id,match_id,team_id from football.match_events where player_id is not null and team_id is not null
  union select related_player_id,match_id,team_id from football.match_events
    where related_player_id is not null and team_id is not null and event_type='substitution'
)
select a.player_id,f.id match_id,f.season_id,f.competition_id,c.name competition,se.season_label,f.match_date,f.kickoff_at,
       t.name team,f.home||' vs '||f.away match,
       case when f.home_goals is not null and f.away_goals is not null then f.home_goals||' - '||f.away_goals end score,
       timing.minutes,timing.minutes_method,events.summary events,
       coalesce(timing.sources,events.sources,lineup.sources) source
from appearances a join football_api.fixtures f on f.id=a.match_id
join football_api.seasons se on se.id=f.season_id join football.competitions c on c.id=f.competition_id
join football.teams t on t.id=a.team_id
left join lateral (
  select case when count(distinct s.minutes)=1 then min(s.minutes) end minutes,
         case when count(distinct s.minutes)=1 then string_agg(distinct s.extra_metrics->>'minutes_method',' · ') end minutes_method,
         string_agg(distinct d.code,' · ' order by d.code) sources
  from football.match_player_statistics s join football.data_sources d on d.id=s.source_id
  where (s.match_id,s.team_id,s.player_id)=(a.match_id,a.team_id,a.player_id) and s.minutes is not null
) timing on true
left join lateral (
  select string_agg(concat_ws(' ',e.minute::text||coalesce('+'||e.added_minute::text,'')||chr(8242),
         case when e.event_type='substitution' and e.player_id=a.player_id then 'Substituted in'
              when e.event_type='substitution' then 'Substituted out'
              else initcap(replace(e.event_type,'_',' ')) end),' · '
         order by e.minute nulls last,e.added_minute nulls first,e.event_key) summary,
         string_agg(distinct d.code,' · ' order by d.code) sources
  from football.match_events e join football.data_sources d on d.id=e.source_id
  where (e.match_id,e.team_id)=(a.match_id,a.team_id)
    and (e.player_id=a.player_id or (e.related_player_id=a.player_id and e.event_type='substitution'))
) events on true
left join lateral (
  select string_agg(distinct d.code,' · ' order by d.code) sources
  from football.match_lineups l join football.data_sources d on d.id=l.source_id
  where (l.match_id,l.team_id,l.player_id)=(a.match_id,a.team_id,a.player_id) and l.starting
) lineup on true;

revoke all on football_api.player_match_log from public,authenticated,service_role;
grant select on football_api.player_match_log to anon;

reset role;
revoke create on schema football_api from football_api_reader;
