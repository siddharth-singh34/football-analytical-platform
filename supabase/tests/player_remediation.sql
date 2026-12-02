-- Run against the imported Phase 4 database as an administrator, in a read-only transaction.
do $$
declare
  target_player bigint;
  cups integer;
begin
  select e.player_id into strict target_player
  from football.external_ids e join football.data_sources d on d.id=e.source_id
  where d.code='openfootballbase' and e.entity_type='player' and e.external_id='Q357984';

  if (select count(*) from football_api.players where name='Kevin De Bruyne')<>1
     or (select count(*) from football_api.player_redirects)<>2
     or exists(select from football_api.player_redirects r join football_api.players p on p.id=r.id) then
    raise exception 'Canonical player identity or legacy redirect is incorrect';
  end if;

  if not exists(select from football_api.player_statistics where player_id=target_player
       and competition='Premier League' and start_year=2023 and season_label='2023/24'
       and attribution_url is not null and last_updated is not null)
     or not exists(select from football_api.player_statistics where player_id=target_player
       and competition='European Championship' and season_label='2020' and assists=2 and assists_url is not null) then
    raise exception 'Season metadata or attributed tournament assist is missing';
  end if;

  if exists(select from football_api.player_statistics where assists is not null and assists_url is not null
    group by season_id,team_id,player_id,assists_url having count(*)>1) then
    raise exception 'A published assist was counted more than once for the same team-season';
  end if;

  if not exists(select from football_api.player_statistics where player_id=target_player
       and competition='World Cup' and season_label='2022' and appearances=3 and minutes=270 and goals=0 and goals_per_90=0)
     or not exists(select from football_api.player_statistics where player_id=target_player
       and competition='World Cup' and season_label='2026' and goals=1 and minutes>0 and goals_per_90=round(goals*90.0/minutes,2))
     or not exists(select from football_api.player_match_log l join football_api.fixtures f on f.id=l.match_id
       where l.player_id=target_player and f.home='New Zealand' and f.away='Belgium'
       and l.minutes=72 and l.events like '%66′ Goal%') then
    raise exception 'Archived playing time, goal aggregation or match links are incorrect';
  end if;

  select count(distinct season_id) into cups from football_api.fixtures;
  if cups<>74 or exists(
    select from football_api.seasons s join football_api.competitions c on c.id=s.competition_id
    left join football_api.fixtures f on f.season_id=s.id and f.status='finished'
    where (c.slug='bsa' and s.start_year between 2021 and 2024)
       or (c.slug='cl' and s.start_year in (2020,2021,2022,2023,2025))
    group by c.slug,s.start_year
    having count(f.id)<>case when c.slug='bsa' then 380 when s.start_year=2025 then 189 else 125 end
       or count(f.match_date)<>count(f.id)
  ) then
    raise exception 'A backfilled season is missing scored or dated fixtures';
  end if;
end $$;
