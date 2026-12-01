"""Resumable Phase 3.7 import and coverage report for licensed OpenFootball snapshots."""

import argparse
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
import json
import re
from urllib.request import build_opener, Request
from zipfile import ZipFile

from football_api_diagnostics import ROOT, NoRedirect, git_secret_safe
from football_ingest import read_secret
from football_ingestion.database import connect, verify_foundation, storage_bytes, import_batch
from football_ingestion.model import unique_fixtures
from football_ingestion.providers import Batch, PROVIDERS, TARGETS_BY_CODE, OPEN_LEAGUES, normalize_open
from dataclasses import replace

SNAPSHOTS = {
    'football.json': 'e6744429ee395bc86f247348c6184bb08d4eb361',
    'worldcup.json': '80111f3af1dc58cadda66ac90f139cd440ad1dd4',
    'euro.json': '7bbf6309bdda6896d6bb9ca218c1e15eaf418ce3',
}
EDITIONS = {'WC': (2022, 2026), 'EC': (2020, 2024)}
DOMESTIC = {**OPEN_LEAGUES, 'BSA': ('br.1', None), 'CL': ('uefa.cl', None)}


def download(repo, revision):
    url = f'https://codeload.github.com/openfootball/{repo}/zip/{revision}'
    with build_opener(NoRedirect()).open(Request(url, headers={'User-Agent':'FootballAnalyticsPlatform'}),timeout=30) as response:
        raw = response.read(25_000_001)
    if len(raw) > 25_000_000:
        raise ValueError('Archive exceeds download cap')
    return ZipFile(BytesIO(raw))


def scope(code, year):
    if code == 'WC':
        return 'worldcup.json', f'{year}/worldcup.json', 'worldcup', str(year), 'Asia/Qatar' if year == 2022 else None
    if code == 'EC':
        return 'euro.json', f'{year}/euro.json', 'euro', str(year), 'Europe/Berlin' if year == 2024 else None
    league, zone = DOMESTIC[code]
    season = str(year) if code == 'BSA' else f'{year}-{(year+1)%100:02}'
    return 'football.json', f'{season}/{league}.json', league, season, zone


def normalize_history(row, zone):
    # Local kickoff fields vary across the open repositories. Preserve explicit offsets.
    raw = row.get('time') or ''
    if not isinstance(raw,str):
        raise ValueError('Invalid kickoff time')
    matched = re.fullmatch(r'(\d\d:\d\d)(?::\d\d)?\s+UTC([+-]\d{1,2})(?::(\d\d))?',raw)
    if matched:
        result = normalize_open({**row,'time':None},None)
        hours = int(matched[2])
        minutes = int(matched[3] or 0) * (-1 if matched[2].startswith('-') else 1)
        kickoff = datetime.fromisoformat(f'{result.day}T{matched[1]}').replace(
            tzinfo=timezone(timedelta(hours=hours,minutes=minutes))) if result.day else None
        return replace(result,kickoff=kickoff)
    time = raw if re.fullmatch(r'\d\d:\d\d(?::\d\d)?',raw) else None
    return normalize_open({**row,'time':time},zone)


def prepare(archives, code, year):
    repo,path,league,season,zone = scope(code,year)
    revision = SNAPSHOTS[repo]
    archive = archives[repo]
    member = f'{repo}-{revision}/{path}'
    if member not in archive.namelist():
        return None
    if archive.getinfo(member).file_size > 2_000_000:
        raise ValueError('Fixture file exceeds validation cap')
    with archive.open(member) as stream:
        rows = json.load(stream)['matches']
    fixtures = unique_fixtures(normalize_history(row,zone) for row in rows)
    if not fixtures:
        return None
    reference = f'https://raw.githubusercontent.com/openfootball/{repo}/{revision}/{path}'
    return Batch(league,f'{league}:{season}',reference,fixtures)


def report(conn, scopes):
    sizes = conn.execute("""
        select pg_database_size(current_database()),
               sum(pg_total_relation_size(c.oid)),sum(pg_indexes_size(c.oid))
        from pg_class c where c.relnamespace='football'::regnamespace and c.relkind='r'
    """).fetchone()
    rows = conn.execute("""
        select c.slug,s.start_year,d.code,
               (select count(*) from football.season_teams t where t.season_id=s.id and t.source_id=d.id),
               (select count(*) from football.matches m where m.season_id=s.id and m.source_id=d.id),
               (select count(*) from football.matches m
                 join football.match_teams h on h.match_id=m.id and h.side='home'
                 join football.match_teams a on a.match_id=m.id and a.side='away'
                 where m.season_id=s.id and m.source_id=d.id and m.status='finished'
                       and h.goals is not null and a.goals is not null),
               (select count(*) from football.matches m where m.season_id=s.id and m.source_id=d.id and m.kickoff_at is null),
               (select count(distinct player_id) from football.match_lineups l join football.matches m on m.id=l.match_id
                 where m.season_id=s.id and l.source_id=d.id),
               (select count(*) from football.standings st where st.season_id=s.id and st.source_id=d.id),
               (select count(*) from football.player_season_statistics st where st.season_id=s.id and st.source_id=d.id),
               (select count(*) from football.team_season_statistics st where st.season_id=s.id and st.source_id=d.id)
        from football.seasons s join football.competitions c on c.id=s.competition_id
             join football.data_sources d on d.code='openfootball' where s.start_year>=2020
    """).fetchall()
    counts = {(row[0].upper(),row[1]):row[2:] for row in rows}
    invalid = conn.execute("""
        select count(*) from football.matches m
        where (select count(*) from football.match_teams t where t.match_id=m.id)<>2
           or exists (select 1 from football.match_teams t where t.match_id=m.id
               and not exists (select 1 from football.season_teams st where st.season_id=m.season_id and st.team_id=t.team_id))
    """).fetchone()[0]
    duplicates = conn.execute("""
        select count(*) from (
          select m.season_id,h.team_id,a.team_id,m.round_label
          from football.matches m
          join football.match_teams h on h.match_id=m.id and h.side='home'
          join football.match_teams a on a.match_id=m.id and a.side='away'
          group by m.season_id,h.team_id,a.team_id,m.round_label having count(*)>1
        ) d
    """).fetchone()[0]
    totals = Counter()
    lines = [
        '# Phase 3.7 historical import coverage', '',
        'Counts are read from PostgreSQL. Team season totals are derived from scored, completed domestic fixtures in the loaded source and can be partial. Zero counts mean no imported rows; missing values within rows remain NULL.',
        '', f'Database (including indexes): {sizes[0]:,} bytes. Football schema: {int(sizes[1]):,} bytes, including {int(sizes[2]):,} bytes of indexes. Storage warning: 350 MB. Import pause: 450 MB.',
        f'Validation: {invalid} invalid match participation records; {duplicates} duplicate season/home/away/round groups.',
        '', '| Competition | Season / edition | Provider | Source rows | Teams | Fixtures/results | Scored results | Missing kickoff | Players | Standings | Player season stats | Team season stats | Status |',
        '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    ]
    for (code,year), (available,status) in scopes.items():
        label = str(year) if code in {'WC','EC','BSA'} else f'{year}/{(year+1)%100:02}'
        values = counts.get((code,year),('openfootball',0,0,0,0,0,0,0,0))
        totals['fixtures'] += values[2]
        totals['scored'] += values[3]
        totals['team_stats'] += values[-1]
        totals['scopes'] += bool(values[2])
        lines.append('| ' + ' | '.join(map(str,[TARGETS_BY_CODE[code][0],label,values[0],available,*values[1:],status])) + ' |')
    lines.extend([
        '', f"**Total:** {totals['fixtures']:,} fixtures across {totals['scopes']} competition-seasons; {totals['scored']:,} scored results and {totals['team_stats']:,} derived team-season rows.",
        '', '## Missing coverage and provider quotas', '',
        '- Source gaps are listed per season above. Player profiles and statistics, official standings, injuries, detailed performance, transfer fees, finances and contracts remain unloaded. Match dates without a trustworthy time zone cannot be represented by the current timestamp column and remain NULL.',
        '- Team mappings use exact source names. Cross-competition or historical aliases are not merged without evidence; provider fixture IDs and canonical match keys are unique.',
        '- OpenFootball used three public archive downloads, no metered football API requests. Football-Data.org and API-Football used zero calls in this import. Live remaining quotas were not polled; the earlier diagnostic balances are historical. StatsBomb and OpenLigaDB were not called.',
        '- Football-Data.org, API-Football, StatsBomb and OpenLigaDB remain disabled for persistent ingestion pending usage terms or attribution/share-alike handling. OpenFootball football.json, worldcup.json and euro.json are CC0.',
        '', '## Source snapshots', '',
        *(f'- [OpenFootball {repo}](https://github.com/openfootball/{repo}/tree/{revision})' for repo,revision in SNAPSHOTS.items()),
        '',
    ])
    path=ROOT/'football-history-coverage.md'
    temporary=path.with_suffix('.md.tmp')
    temporary.write_text('\n'.join(lines),encoding='utf-8')
    temporary.replace(path)
    print(dict(totals) | {'database_bytes':sizes[0],'football_indexes_bytes':int(sizes[2]),'invalid':invalid,'duplicate_groups':duplicates},flush=True)
    if invalid or duplicates:
        raise ValueError('Participation or duplicate validation failed')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port',type=int,choices=(5432,6543))
    parser.add_argument('--through',type=int,default=date.today().year)
    args=parser.parse_args()
    if not git_secret_safe():
        raise SystemExit('.env.local must be ignored and untracked.')
    stage='database verification'
    try:
        with connect(read_secret('DATABASE_URL'),args.port) as conn:
            verify_foundation(conn,ROOT)
            stage='licensed archive downloads'
            archives={repo:download(repo,revision) for repo,revision in SNAPSHOTS.items()}
            coverage={}
            for code,(name,_) in TARGETS_BY_CODE.items():
                years=tuple(y for y in EDITIONS.get(code,range(2020,args.through+1)) if y<=args.through)
                for year in years:
                    stage=f'{code} {year} validation'
                    try:
                        batch=prepare(archives,code,year)
                    except (KeyError,ValueError,TypeError):
                        coverage[code,year]=(0,'Invalid source data')
                        continue
                    if batch is None:
                        coverage[code,year]=(0,'Missing in source snapshot')
                        continue
                    stage=f'{code} {year} write'
                    created,n,before,after,offset=import_batch(
                        conn,'openfootball',PROVIDERS['openfootball'],code,name,year,batch,batch.fixtures,1000,None,True
                    )
                    coverage[code,year]=(len(batch.fixtures),'Loaded' if offset>=len(batch.fixtures) else 'Partial')
                    print(f'{code} {year}: {n} staged, {created.get("matches",0)} new, {offset}/{len(batch.fixtures)} checkpoint',flush=True)
            stage='coverage report'
            report(conn,coverage)
    except Exception as error:
        raise SystemExit(f'Historical run stopped at {stage}: {type(error).__name__}; SQLSTATE {getattr(error,"sqlstate",None)}. Committed checkpoints are retained.') from None


if __name__=='__main__':
    main()
