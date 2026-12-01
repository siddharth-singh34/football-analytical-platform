"""Scoped current-season supplement and licensed goal-event ingestion."""

import argparse
import json
import re
from dataclasses import replace

from psycopg.types.json import Jsonb

from football_api_diagnostics import ROOT, git_secret_safe
from football_history import normalize_history, scope, SNAPSHOTS
from football_ingest import read_secret
from football_ingestion.database import (
    ImportErrorSafe, check_storage, connect, import_batch, storage_bytes, verify_foundation,
)
from football_ingestion.model import identity, unique_fixtures
from football_ingestion.providers import Batch, PROVIDERS, PublicClient, normalize_oldb

UCL_URL = 'https://api.openligadb.de/getmatchdata/ucl/2026'
ODBL = ('OpenLigaDB (www.openligadb.de), ODbL 1.0. Preserve public attribution; '
        'database redistribution is subject to share-alike and no additional restrictions. '
        'Text fixture and goal fields only; logos and third-party images excluded.')


def minute_parts(value, extra=None):
    if value is None:
        return None,None
    match = re.fullmatch(r'(\d{1,3})(?:\s*\+\s*(\d{1,3}))?',str(value).strip().rstrip("'"))
    if not match:
        return None,None
    added = match[2] or (str(extra) if type(extra) is int and extra >= 0 else None)
    return int(match[1]),int(added) if added else None


def goal_kind(own, penalty):
    return 'own_goal' if own is True else 'penalty_goal' if penalty is True else 'goal'


def named_goal(match_key,key,side,name,kind,minute,added):
    return {'match_key':match_key,'key':key,'side':side,
            'scorer':name.strip()[:160] if isinstance(name,str) and name.strip() else None,
            'kind':kind,'minute':minute,'added':added}


def openliga_goals(rows):
    result=[]
    for row in rows:
        match=normalize_oldb(row)
        sides={match.home.key:'home',match.away.key:'away'}
        for goal in row.get('goals') or []:
            if goal.get('goalID') is None:
                continue
            minute,added=minute_parts(goal.get('matchMinute'))
            result.append(named_goal(
                match.key,f"goal:{goal['goalID']}",sides.get(str(goal.get('scoringTeamId'))),
                goal.get('goalGetterName'),goal_kind(goal.get('isOwnGoal'),goal.get('isPenalty')),minute,added,
            ))
    return result


def tournament_goals(batch_rows, code, year, season):
    zone=scope(code,year)[-1]
    output=[]
    for row in batch_rows:
        match=normalize_history(row,zone)
        for field,side in (('goals1','home'),('goals2','away')):
            for ordinal,goal in enumerate(row.get(field) or []):
                minute,added=minute_parts(goal.get('minute'),goal.get('offset'))
                output.append(named_goal(f'{season}:{match.key}',f'goal:{side}:{ordinal}',side,
                    goal.get('name'),goal_kind(goal.get('owngoal'),goal.get('penalty')),minute,added))
    return output


def write_goals(conn, provider, reference, code, year, rows):
    keyed={(r['match_key'],r['key']):r for r in rows}
    if len(keyed)!=len(rows):
        raise ImportErrorSafe('Duplicate goal event IDs in source')
    resource=f'goals/{code}/{year}'
    snapshot=identity(json.dumps(rows,sort_keys=True))
    if not rows:
        return 0
    with conn.transaction():
        conn.execute("set local lock_timeout='10s'")
        conn.execute('select pg_advisory_xact_lock(19110629,310100)')
        check_storage(conn)
        source=conn.execute('select id from football.data_sources where code=%s',(provider,)).fetchone()[0]
        state=json.dumps({'url':reference,'digest':snapshot})
        if conn.execute("""
            select 1 from football.data_updates
            where source_id=%s and resource=%s and upstream_reference=%s and status='succeeded'
        """,(source,resource,state)).fetchone():
            return 0
        update=conn.execute("""
            insert into football.data_updates(source_id,resource,upstream_reference,status)
            values(%s,%s,%s,'running') returning id
        """,(source,resource,state)).fetchone()[0]
        changed=conn.execute("""
            with batch as (
              select * from jsonb_to_recordset(%s) as e(match_key text,key text,side text,scorer text,
                  kind text,minute smallint,added smallint)
            )
            insert into football.match_events
              (match_id,source_id,event_key,update_id,team_id,minute,added_minute,event_type,detail)
            select ids.match_id,%s,b.key,%s,t.team_id,b.minute,b.added,b.kind,b.scorer
            from batch b join football.external_ids ids
              on ids.source_id=%s and ids.entity_type='match' and ids.external_id=b.match_key
            left join football.match_teams t on t.match_id=ids.match_id and t.side=b.side
            on conflict(match_id,source_id,event_key) do update
            set update_id=excluded.update_id,team_id=excluded.team_id,minute=excluded.minute,
                added_minute=excluded.added_minute,event_type=excluded.event_type,detail=excluded.detail
            where (match_events.team_id,match_events.minute,match_events.added_minute,match_events.event_type,match_events.detail)
               is distinct from (excluded.team_id,excluded.minute,excluded.added_minute,excluded.event_type,excluded.detail)
        """,(Jsonb(rows),source,update,source)).rowcount
        count=conn.execute("""
            select count(*) from jsonb_to_recordset(%s) as b(match_key text,key text)
            join football.external_ids e on e.source_id=%s and e.entity_type='match' and e.external_id=b.match_key
            join football.match_events t on t.match_id=e.match_id and t.source_id=%s and t.event_key=b.key
        """,(Jsonb(rows),source,source)).fetchone()[0]
        if count!=len(rows):
            raise ImportErrorSafe('Goal events failed to resolve to imported fixtures')
        check_storage(conn)
        conn.execute("update football.data_updates set status='succeeded',finished_at=clock_timestamp() where id=%s",(update,))
        return changed


def load_current(conn, *, ucl_only=False):
    # This narrow licence-reviewed scope deliberately avoids overlapping fixture feeds.
    if conn.execute("""
        select exists(select 1 from football.matches m join football.seasons s on s.id=m.season_id
          join football.competitions c on c.id=s.competition_id
          join football.data_sources d on d.id=m.source_id
          where c.slug='cl' and s.start_year=2026 and d.code<>'openligadb')
    """).fetchone()[0]:
        raise ImportErrorSafe('Champions League current-season source overlap requires identity reconciliation')
    rows=PublicClient().get(UCL_URL)
    fixtures=unique_fixtures(normalize_oldb(row) for row in rows)
    batch=Batch('ucl','ucl:2026',UCL_URL,fixtures)
    entry=replace(PROVIDERS['openligadb'],persistent=True,license_notes=ODBL)
    created,*_=import_batch(conn,'openligadb',entry,'CL','Champions League',2026,batch,fixtures,250,None,False)
    counts={'ucl_fixtures_created':created.get('matches',0),
            'ucl_goals_changed':write_goals(conn,'openligadb',UCL_URL,'CL',2026,openliga_goals(rows))}
    if ucl_only:
        return counts
    for code,year in (('WC',2026),('EC',2024)):
        repo,path,league,season,_=scope(code,year)
        url=f'https://raw.githubusercontent.com/openfootball/{repo}/{SNAPSHOTS[repo]}/{path}'
        source=PublicClient().get(url)['matches']
        counts[f'{league}_goals_changed']=write_goals(conn,'openfootball',url,code,year,tournament_goals(source,code,year,f'{league}:{season}'))
    return counts


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port',type=int,choices=(5432,6543))
    args=parser.parse_args()
    try:
        if not git_secret_safe():
            raise ImportErrorSafe('.env.local must remain ignored and untracked')
        with connect(read_secret('DATABASE_URL'),args.port) as conn:
            verify_foundation(conn, ROOT)
            print(json.dumps(load_current(conn) | {'database_bytes':storage_bytes(conn)}))
    except (ImportErrorSafe,) as error:
        raise SystemExit(str(error)) from None
    except Exception as error:
        raise SystemExit(f'Current-season import stopped: {type(error).__name__}; {getattr(error,"sqlstate",None)}.') from None


if __name__=='__main__':
    main()
