-- Accept only one complete home/away fixture per ordered pair for these leagues.
with pairs as (
  select m.season_id,h.team_id home_id,a.team_id away_id,m.status,m.kickoff_at,u.finished_at,h.goals hg,a.goals ag,
         count(*) over (partition by m.season_id,h.team_id,a.team_id) repeats
  from football.matches m join football.seasons s on s.id=m.season_id
  join football.competitions c on c.id=s.competition_id
  join football.match_teams h on h.match_id=m.id and h.side='home'
  join football.match_teams a on a.match_id=m.id and a.side='away'
  join football.season_teams ht on ht.season_id=m.season_id and ht.team_id=h.team_id
  join football.season_teams at on at.season_id=m.season_id and at.team_id=a.team_id
  left join football.data_updates u on (u.source_id,u.id)=(m.source_id,m.update_id)
  where c.slug in ('pl','pd','bl1','sa','fl1','elc','ded','ppl','bsa')
    and (%(season)s::bigint is null or m.season_id=%(season)s)
    and m.source_id=%(source)s and h.source_id=%(source)s and a.source_id=%(source)s
    and m.round_label ~* '^matchday [0-9]+$'
), scheduled_teams as (
  select season_id,count(*) n from football.season_teams group by season_id
), complete_schedule as (
  select p.season_id from pairs p join scheduled_teams t using (season_id)
  group by p.season_id,t.n
  having count(*)=t.n*(t.n-1) and max(p.repeats)=1
     and bool_and(p.home_id<>p.away_id) and t.n between 10 and 26
     and count(*) filter (where p.status='finished' and p.hg is not null and p.ag is not null)>0
), scores as (
  select p.season_id,v.team_id,v.gf,v.ga,p.kickoff_at,p.finished_at
  from pairs p join complete_schedule cs using (season_id)
  cross join lateral (values (p.home_id,p.hg,p.ag),(p.away_id,p.ag,p.hg)) v(team_id,gf,ga)
  where p.status='finished' and p.hg is not null and p.ag is not null
), markers as (
  select season_id,coalesce(max(kickoff_at),max(finished_at)) at time zone 'Asia/Hong_Kong' as marker
  from scores group by season_id
), totals as (
  select t.season_id,t.team_id,m.marker::date as marker,
     count(s.team_id) played,
     count(*) filter(where s.gf>s.ga) won, count(*) filter(where s.gf=s.ga) drawn,
     count(*) filter(where s.gf<s.ga) lost,
     coalesce(sum(s.gf),0) gf,coalesce(sum(s.ga),0) ga
  from football.season_teams t join complete_schedule cs using (season_id)
  join markers m using (season_id)
  left join scores s using (season_id,team_id)
  where m.marker is not null
  group by t.season_id,t.team_id,m.marker
), ranked as (
  select *,won*3+drawn points,rank() over (partition by season_id order by won*3+drawn desc,gf-ga desc,gf desc) rank from totals
)
insert into football.standings (season_id,team_id,source_id,update_id,as_of,table_key,rank,played,won,drawn,lost,goals_for,goals_against,points)
select season_id,team_id,%(source)s,%(update)s,marker,'calculated-regular',rank,played,won,drawn,lost,gf,ga,points
from ranked
on conflict (season_id,table_key,as_of,source_id,team_id) do update
set update_id=excluded.update_id, rank=excluded.rank,played=excluded.played,won=excluded.won,drawn=excluded.drawn,
    lost=excluded.lost,goals_for=excluded.goals_for,goals_against=excluded.goals_against,points=excluded.points
where (standings.rank,standings.played,standings.won,standings.drawn,standings.lost,standings.goals_for,standings.goals_against,standings.points)
  is distinct from (excluded.rank,excluded.played,excluded.won,excluded.drawn,excluded.lost,excluded.goals_for,excluded.goals_against,excluded.points)
