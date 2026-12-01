"""Quota-conscious scheduled updates for the cleared dynamic source."""
import json
import re

from football_api_diagnostics import ROOT
from football_current import load_current
from football_ingest import read_secret
from football_ingestion.database import connect, verify_foundation, check_storage
from football_ingestion.providers import PublicClient

CHANGE = 'https://api.openligadb.de/getlastchangedate/ucl/2026'
RESOURCE = 'scheduler/ucl/2026'


def run(conn, client):
    before = check_storage(conn)
    previous = conn.execute("""
      select u.upstream_reference,
             (now() at time zone 'Asia/Hong_Kong')::date -
             (u.finished_at at time zone 'Asia/Hong_Kong')::date < 6
      from football.data_updates u join football.data_sources d on d.id=u.source_id
      where d.code='openligadb' and u.resource=%s and u.status='succeeded'
      order by u.id desc limit 1
    """, (RESOURCE,)).fetchone()
    active = conn.execute("""
      select exists(select 1 from football.matches m
         join football.seasons s on s.id=m.season_id
         join football.competitions c on c.id=s.competition_id
         where c.slug='cl' and s.start_year=2026
           and m.kickoff_at between now()-interval '36 hours' and now()+interval '18 hours')
    """).fetchone()[0]
    if not active and previous and previous[1]:
        return {'status':'idle','provider_requests':0,'database_bytes':before}

    marker = client.get(CHANGE)
    if not isinstance(marker,str) or not re.fullmatch(r'\d{4}-\d\d-\d\dT[0-9:.+Z-]{5,32}', marker):
        raise ValueError('Invalid provider change marker')
    if previous and marker == previous[0]:
        # Refresh the poll timestamp in quiet weeks, so the next cron does not repoll.
        if not active:
            save_marker(conn, marker)
        return {'status':'unchanged','provider_requests':1,'database_bytes':before}
    changes = load_current(conn, ucl_only=True)
    save_marker(conn, marker)
    return {'status':'updated','provider_requests':2,'database_bytes':check_storage(conn),**changes}


def save_marker(conn, marker):
    conn.execute("""
      insert into football.data_updates(source_id,resource,upstream_reference,finished_at,status)
      select id,%s,%s,clock_timestamp(),'succeeded' from football.data_sources where code='openligadb'
    """, (RESOURCE,marker))


def main():
    try:
        with connect(read_secret('DATABASE_URL'),6543) as conn:
            verify_foundation(conn,ROOT,required=('20261202000300',))
            print(json.dumps(run(conn,PublicClient()),sort_keys=True))
    except Exception as error:
        raise SystemExit(f'Update stopped safely: {type(error).__name__}. Check storage, licensing, and provider status.') from None


if __name__=='__main__':
    main()
