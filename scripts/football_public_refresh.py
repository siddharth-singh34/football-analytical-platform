"""Refresh published domestic seasons from revision-pinned OpenFootball snapshots."""
import json
import re
from datetime import datetime
from zoneinfo import ZoneInfo

from psycopg.types.json import Jsonb

from football_api_diagnostics import ROOT
from football_history import normalize_history
from football_ingest import read_secret
from football_ingestion.bulk_open import upsert_team_totals
from football_ingestion.database import check_storage, connect, verify_foundation
from football_ingestion.providers import OPEN_LEAGUES, PublicClient


def season_year(now):
    return now.year - (now.month < 7)


def normalize_schedule(raw, zone):
    rows = [normalize_history(row, zone) for row in raw['matches']]
    pairs = {(row.home.key, row.away.key) for row in rows}
    clubs = {name for pair in pairs for name in pair}
    if len(clubs) < 2 or len(rows) != len(pairs) or pairs != {(h,a) for h in clubs for a in clubs if h != a}:
        raise ValueError('Incomplete or ambiguous round-robin fixture archive')
    return [dict(home=r.home.key,away=r.away.key,day=r.day,kickoff=r.kickoff,
                 hg=r.home_goals,ag=r.away_goals) for r in rows]


def refresh(conn, client, code, year):
    league, zone = OPEN_LEAGUES[code.upper()]
    resource = f'scheduler/openfootball/{code}/{year}'
    path = f'{year}-{(year+1)%100:02}/{league}.json'
    commits = client.get(f'https://api.github.com/repos/openfootball/football.json/commits?path={path}&per_page=1')
    if not commits:
        return 'awaiting archive'
    revision = commits[0]['sha']
    if not re.fullmatch('[0-9a-f]{40}', revision):
        raise ValueError('Invalid archive revision')
    reference = f'https://raw.githubusercontent.com/openfootball/football.json/{revision}/{path}'
    marker = conn.execute("""select 1 from football.data_updates where resource=%s and upstream_reference=%s
          and status='succeeded'""", (resource,reference)).fetchone()
    if marker:
        return 'unchanged'
    rows = normalize_schedule(client.get(reference),zone)
    with conn.transaction():
        conn.execute('select pg_advisory_xact_lock(19110629,310100)')
        check_storage(conn)
        season = conn.execute("""select s.id from football.seasons s join football.competitions c on c.id=s.competition_id
           join football.public_competition_scope cfg using(slug)
           where c.slug=%s and s.start_year=%s and s.start_year>=cfg.first_season""",(code,year)).fetchone()
        if not season:
            raise ValueError('Provision the new season with the licensed fixture importer')
        source = conn.execute("select id from football.data_sources where code='openfootball'").fetchone()[0]
        # A postponed game can change date and round. Match only a unique home/away pair in this season.
        conn.execute("""create temp table refresh_games on commit drop as
          select m.id,h.team_id home_id,a.team_id away_id,r.*
          from jsonb_to_recordset(%s) r(home text,away text,day date,kickoff timestamptz,hg int,ag int)
          join football.external_ids ht on ht.entity_type='team' and ht.source_id=%s and ht.external_id=r.home
          join football.external_ids at on at.entity_type='team' and at.source_id=%s and at.external_id=r.away
          join football.match_teams h on h.side='home' and h.team_id=ht.team_id
          join football.match_teams a on a.side='away' and a.team_id=at.team_id and a.match_id=h.match_id
          join football.matches m on m.id=h.match_id and m.season_id=%s and m.source_id=%s""",
          (Jsonb(rows,dumps=lambda v:json.dumps(v,default=str)),source,source,season[0],source))
        mapped = conn.execute('select count(*),count(distinct id) from refresh_games').fetchone()
        existing = conn.execute('select count(*) from football.matches where season_id=%s',(season[0],)).fetchone()[0]
        if mapped != (len(rows),len(rows)) or existing != len(rows):
            raise ValueError('Schedule does not match the verified season membership')
        update = conn.execute("""insert into football.data_updates(source_id,resource,upstream_reference,status)
          values(%s,%s,%s,'running') returning id""",(source,resource,reference)).fetchone()[0]
        conn.execute("""update football.matches m set match_date=coalesce(r.day,m.match_date),
          kickoff_at=coalesce(r.kickoff,m.kickoff_at),status=case when r.hg is not null and r.ag is not null then 'finished' else m.status end,
          update_id=%s from refresh_games r where m.id=r.id and
          (r.day is not null and r.day is distinct from m.match_date or r.kickoff is not null and r.kickoff is distinct from m.kickoff_at
           or r.hg is not null and r.ag is not null and m.status<>'finished')""",(update,))
        conn.execute("""update football.match_teams t set goals=v.g,update_id=%s
          from refresh_games r cross join lateral(values(r.home_id,r.hg),(r.away_id,r.ag)) v(team,g)
          where t.match_id=r.id and t.team_id=v.team and t.source_id=%s and v.g is not null and t.goals is distinct from v.g""",(update,source))
        upsert_team_totals(conn,season[0],source,update)
        sql = (ROOT/'scripts/football_ingestion/calculated_standings.sql').read_text()
        conn.execute(sql,dict(source=source,update=update,season=season[0]))
        conn.execute("update football.data_updates set status='succeeded',finished_at=now() where id=%s",(update,))
        check_storage(conn)
    return 'verified'


def main():
    with connect(read_secret('DATABASE_URL'),6543) as conn:
        verify_foundation(conn,ROOT,required=('20261202001300',))
        year = season_year(datetime.now(ZoneInfo('Asia/Hong_Kong')))
        for code, in conn.execute('select slug from football.public_competition_scope where first_season<=%s',(year,)).fetchall():
            if code.upper() in OPEN_LEAGUES:
                client = PublicClient()
                status = refresh(conn,client,code,year)
                print(code,year,status,'archive requests',client.count,'database bytes',check_storage(conn))


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        raise SystemExit(f'Refresh stopped: {type(exc).__name__}. Verify archive, season membership and database access.') from None
