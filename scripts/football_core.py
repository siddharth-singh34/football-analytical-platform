"""Import licensed season squads and calculated standings using existing football identities."""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import date
import hashlib
from pathlib import Path
import re
import tarfile
import tempfile
import unicodedata

from psycopg.types.json import Jsonb

from football_api_diagnostics import ROOT
from football_current import goal_kind, minute_parts
from football_history import SNAPSHOTS, download, normalize_history
from football_ingest import read_secret
from football_ingestion.database import check_storage, connect, verify_foundation

CLUB_CODES = {'ENG-PL':'pl','ENG-CH':'elc','ESP-LL':'pd','DEU-BL':'bl1','ITA-SA':'sa',
              'FRA-L1':'fl1','NLD-ED':'ded','PRT-L1':'ppl','PRT-PL':'ppl','BRA-SA':'bsa'}
CLUB_SHA = '7a465f1b8623fbfd5f817c5efecd783d5c5116db0da703e2bae40718c15b22c5'
CLUB_URL = 'https://github.com/florentfougeres/OpenFootballBase-Data/releases/tag/data-1.38.0'
WC_REF = f"https://github.com/openfootball/worldcup.json/tree/{SNAPSHOTS['worldcup.json']}/2026"
POSITIONS = {'gk','df','mf','fw'}
DIVISIONS = {
    'pl':{'premier league'}, 'elc':{'efl championship','championship','football league championship'},
    'pd':{'la liga','primera division'}, 'bl1':{'bundesliga'}, 'sa':{'serie a'}, 'fl1':{'ligue 1'},
    'ded':{'eredivisie'}, 'ppl':{'primeira liga'},
    'bsa':{'campeonato brasileiro serie a','brasileirao serie a','serie a'},
}


def name_key(value):
    normal = unicodedata.normalize('NFKD', value or '').casefold()
    return ' '.join(re.findall(r'[a-z0-9]+', ''.join(c for c in normal if not unicodedata.combining(c))))


def team_key(value):
    # Wikipedia titles use dotted forms such as F.C. and A.F.C.
    value = re.sub(r'(?<!\w)(?:[A-Za-z]\.){2,}', lambda m: m[0].replace('.',''), value or '')
    words = name_key(value).split()
    return ' '.join(word for word in words if word not in {'fc','ac','ssc','cf','sc','as','ss','afc','fk','fsv','sv','bsc','cd','gd','ud','sl'})


def unique_index(pairs):
    groups = defaultdict(set)
    for key, value in pairs:
        if key:
            groups[key].add(value)
    return {key:next(iter(values)) for key,values in groups.items() if len(values)==1}


def roster_resolver(rows):
    """Resolve exact names and unambiguous abbreviations only within the roster."""
    by_name=defaultdict(set)
    for team,name,ident in rows:
        parts=name_key(name).split()
        if not parts:
            continue
        aliases={''.join(parts)}
        if len(parts)>=2:
            aliases.add(parts[0][0]+''.join(parts[1:]))
            aliases.update(''.join(parts[start:]) for start in range(1,len(parts)) if len(''.join(parts[start:]))>=4)
        for alias in aliases:
            by_name[team,alias].add(ident)
    exact=unique_index(((team,name_key(name)),ident) for team,name,ident in rows)

    def resolve(team,name):
        key=name_key(name)
        candidates=by_name.get((team,key.replace(' ','')),())
        return exact.get((team,key)) or (next(iter(candidates)) if len(candidates)==1 else None)

    return resolve


def played_score(row):
    raw=row.get('score')
    values=raw.get('et',raw.get('ft')) if isinstance(raw,dict) else raw
    if isinstance(values,list) and len(values)==2 and all(type(n) is int and 0<=n<=50 for n in values):
        return tuple(values)
    return None


def complete_goals(row, side, score):
    goals=row.get(f'goals{side+1}',[])
    if not isinstance(goals,list) or len(goals)!=score:
        return None
    return goals


def birthday(value):
    try:
        result = date.fromisoformat(value)
        return str(result) if result.year >= 1950 else None
    except (TypeError, ValueError):
        return None


def wikipedia_revision(lang, revision):
    if isinstance(lang,str) and re.fullmatch('[a-z]{2,3}',lang) and isinstance(revision,int) and revision>0:
        return f'https://{lang}.wikipedia.org/w/index.php?oldid={revision}'
    return None


def source_update(conn, code, resource, reference):
    source = conn.execute('select id from football.data_sources where code=%s',(code,)).fetchone()[0]
    update = conn.execute("""insert into football.data_updates(source_id,resource,upstream_reference,status)
        values(%s,%s,%s,'running') returning id""",(source,resource,reference)).fetchone()[0]
    return source,update


def finished(conn, update):
    conn.execute("update football.data_updates set status='succeeded',finished_at=clock_timestamp() where id=%s",(update,))


def club_data(path):
    import duckdb
    if path.stat().st_size>60_000_000:
        raise ValueError('Roster snapshot exceeds the size cap')
    with path.open('rb') as raw:
        digest=hashlib.file_digest(raw,'sha256').hexdigest()
    if digest!=CLUB_SHA:
        raise ValueError('Roster snapshot size or hash does not match the pinned release')
    with tarfile.open(path) as archive,tempfile.TemporaryDirectory() as tmp,closing(duckdb.connect()) as duck:
        targets = defaultdict(list)
        wanted = {'club','birth','stat_club','stat_source'}
        for entry in archive:
            group, _, filename = entry.name.partition('/')
            if not entry.isfile() or entry.size>30_000_000 or not filename.endswith('.parquet'):
                continue
            if not (group in wanted or group=='squad' and re.match(r'202[0-6]-',filename)):
                continue
            target=Path(tmp)/filename
            with archive.extractfile(entry) as raw:
                target.write_bytes(raw.read())
            targets[group].append(str(target))
        def records(group, columns, predicate=''):
            relation=duck.read_parquet(targets[group])
            if predicate:
                relation=relation.filter(predicate)
            return relation.project(columns).fetchall()
        codes=','.join(f"'{c}'" for c in CLUB_CODES)
        squads=records('squad','season,competition,club,player,player_qid,shirt_number,position,nat_flag,source_lang,source_revid',
                       f"competition in ({codes}) and player_qid is not null and player_qid<>''")
        clubs=records('club','wikipedia_title,wikidata_qid,name_en,name_local','has_squads and wikipedia_title is not null')
        births={qid:birthday(born) for qid,born in records('birth','player_qid,birth_date','precision=11')}
        stats=records('stat_club','player_qid,club_qid,season,division,apps,goals,assists',
                      "competition_group='League' and season like '202%' and club_qid is not null")
        citations={qid:wikipedia_revision('en',rev) for qid,rev in records('stat_source','player_qid,source_revid')}
    return squads,{title:(qid,english,local) for title,qid,english,local in clubs},births,stats,citations


def stage_clubs(conn, dataset):
    squads,clubs,births,stats,citations=dataset
    canonical = conn.execute("""select c.slug,s.start_year,s.id,t.id,t.name
        from football.season_teams st join football.seasons s on s.id=st.season_id
        join football.competitions c on c.id=s.competition_id join football.teams t on t.id=st.team_id
        where s.start_year>=2020 and c.competition_type<>'international'""").fetchall()
    teams=unique_index(((slug,year,team_key(name)),(season,team,name)) for slug,year,season,team,name in canonical)
    known=unique_index(((name_key(name),str(born)),ident) for name,born,ident in conn.execute("""
        select name,born_on,substr(slug,6) from football.players where born_on is not null and slug like 'core-wc-%'"""))
    mappings=dict(conn.execute("""select e.external_id,substr(p.slug,6) from football.external_ids e
        join football.players p on p.id=e.player_id join football.data_sources d on d.id=e.source_id
        where e.entity_type='player' and d.code='openfootballbase'"""))
    supplied=unique_index(((name_key(row[3]),births.get(row[4])),row[4]) for row in squads if births.get(row[4]))
    extra=defaultdict(list)
    records={}
    stats_links={}
    for y,code,title,player,qid,number,position,nationality,lang,revision in sorted(squads,reverse=True,key=lambda row:row[0]):
        if not re.fullmatch(r'Q[1-9][0-9]*',qid or ''):
            continue
        slug=CLUB_CODES[code]
        year=int(y[:4])
        citation=wikipedia_revision(lang,revision)
        club_qid,en,local=clubs.get(title,(None,None,None))
        if not citation or not player or not club_qid:
            continue
        choices={teams[(slug,year,team_key(value))] for value in (title,en,local)
                 if (slug,year,team_key(value)) in teams}
        if len(choices)!=1:
            continue
        season,team,club=choices.pop()
        pos=position.lower() if position and position.lower() in POSITIONS else None
        nat=nationality.upper() if nationality and re.fullmatch('[a-z]{2}(?:-[a-z]{3})?',nationality) else None
        born=births.get(qid)
        key=(name_key(player),born)
        ident=mappings.get(qid) or (known.get(key) if supplied.get(key)==qid else None) or qid
        row=dict(season=season,team=team,ident=ident,external=qid,name=player,born=born,nationality=nat,
                 position=pos,shirt=number if number and number>0 else None,club=club,citation=citation)
        records[(season,team,qid)]=row
        stats_links[(slug,year,club_qid,qid)]=(season,team,ident)
        extra[(year,team_key(club))].append(row)
    # Use the same-season roster only where a single club matches the Champions League participant.
    for slug,year,season,team,name in canonical:
        candidates=extra.get((year,team_key(name)),[])
        if slug!='cl' or len({row['team'] for row in candidates})!=1:
            continue
        for row in candidates:
            records[(season,team,row['ident'])]={**row,'season':season,'team':team}
    observations=defaultdict(set)
    for qid,club_qid,y,division,apps,goals,assists in stats:
        if not qid or not y or not citations.get(qid):
            continue
        for slug,labels in DIVISIONS.items():
            # Require an explicit full season label for domestic European leagues.
            if name_key(division) not in labels or not re.fullmatch(r'202[0-6]' if slug=='bsa' else r'202[0-6][–/-][0-9]{2}',y):
                continue
            scope=stats_links.get((slug,int(y[:4]),club_qid,qid))
            if scope and any(v is not None for v in (apps,goals,assists)):
                observations[scope].add((apps,goals,assists,citations[qid]))
    stat_rows=[dict(season=key[0],team=key[1],ident=key[2],appearances=values[0],goals=values[1],
                    assists=values[2],citation=values[3],method='Published Wikipedia season statistics')
               for key,options in observations.items() if len(options)==1 for values in options]
    return list(records.values()),stat_rows


def stage_world_cup(conn, archive, club_rows):
    prefix=f"worldcup.json-{SNAPSHOTS['worldcup.json']}/2026"
    import json
    roster=json.loads(archive.read(f'{prefix}/worldcup.squads.json'))
    full=json.loads(archive.read(f'{prefix}/worldcup-full.json'))['matches']
    season=conn.execute("""select s.id from football.seasons s join football.competitions c on c.id=s.competition_id
                           where c.slug='wc' and s.start_year=2026""").fetchone()[0]
    teams=unique_index((team_key(name),tid) for tid,name in conn.execute("""select t.id,t.name from football.season_teams st
        join football.teams t on t.id=st.team_id where st.season_id=%s""",(season,)))
    aliases={'czechia':'czech republic','turkiye':'turkey','korea republic':'south korea',
             'iran ir':'iran','united states':'usa','united states of america':'usa','new zealand':'new zealand'}
    def resolve_team(label):
        key=team_key(label)
        if key in teams:
            return teams[key]
        pair=aliases.get(key) or next((a for a,b in aliases.items() if b==key),None)
        return teams.get(pair)
    known=unique_index(((name_key(r['name']),r['born']),r['ident']) for r in club_rows if r['born'])
    mappings=dict(conn.execute("""select e.external_id,substr(p.slug,6) from football.external_ids e
        join football.players p on p.id=e.player_id join football.data_sources d on d.id=e.source_id
        where e.entity_type='player' and d.code='openfootball' and e.external_id like 'wc-%'"""))
    rows=[]
    for squad in roster:
        team=resolve_team(squad['name'])
        if not team:
            continue
        for player in squad['players']:
            name=player['name']
            born=birthday(player.get('date_of_birth'))
            if not born:
                continue
            position=player.get('pos','').lower()
            natural=hashlib.sha256(f'{name_key(name)}:{born}'.encode()).hexdigest()[:24]
            external='wc-'+natural
            ident=mappings.get(external) or known.get((name_key(name),born),external)
            rows.append(dict(season=season,team=team,ident=ident,external=external,name=name,born=born,
                             nationality=squad['fifa_code'],position=position if position in POSITIONS else None,
                             shirt=player.get('number'),club=(player.get('club') or {}).get('name'),citation=WC_REF))
    stats,lineups,events=stage_tournament_matches(conn,season,rows,full,resolve_team,WC_REF)
    return rows,stats,lineups,events


def stage_tournament_matches(conn, season, rows, full, resolve_team, citation, include_goals=False, linked=None):
    player=roster_resolver([(r['team'],r['name'],r['ident']) for r in rows])
    matches={}
    fixture_counts=Counter()
    existing_goals=defaultdict(list)
    for mid,team,minute,added,key,detail in conn.execute("""select e.match_id,e.team_id,e.minute,e.added_minute,e.event_key,e.detail
        from football.match_events e join football.matches m on m.id=e.match_id
        join football.data_sources d on d.id=e.source_id
        where m.season_id=%s and d.code='openfootball' and e.event_type in ('goal','own_goal','penalty_goal')""",(season,)):
        existing_goals[mid,team,minute,added].append((key,detail))
    for mid,kickoff,home,away,hg,ag in conn.execute("""select m.id,m.kickoff_at,h.team_id,a.team_id,h.goals,a.goals
          from football.matches m join football.match_teams h on h.match_id=m.id and h.side='home'
          join football.match_teams a on a.match_id=m.id and a.side='away'
          where m.season_id=%s and m.status='finished' and h.goals is not null and a.goals is not null""",(season,)):
        matches[(kickoff,home,away)]=(mid,hg,ag)
    lineups={}
    events=[]
    appearances,goals,appearance_games,goal_games=Counter(),Counter(),Counter(),Counter()
    seen=set()
    for row in full:
        home,away=resolve_team(row['team1']),resolve_team(row['team2'])
        fixture_counts.update((home,away))
        match=linked(row,home,away) if linked else matches.get((normalize_history(row,None).kickoff,home,away))
        if not match:
            continue
        mid,hg,ag=match
        if mid in seen:
            raise ValueError('Archive records must map one-to-one to fixtures')
        seen.add(mid)
        for side,(team,score) in enumerate(((home,hg),(away,ag))):
            details=(row.get('lineup') or [{},{}])
            lineup=(details[side] or {}) if len(details)>side else {}
            starters=[player(team,p['name']) for p in lineup.get('starter',[])]
            bench=[player(team,p['name']) for p in lineup.get('bench',[])]
            subs=lineup.get('subs',[])
            entered=[player(team,p.get('on')) for p in subs]
            if len(starters)==11 and all(starters+entered) and len(set(starters+entered))==len(starters+entered):
                appearance_games[team]+=1
                appearances.update((team,p) for p in starters+entered)
            for started,names in ((True,starters),(False,bench)):
                for ident in filter(None,names):
                    lineups.setdefault((mid,team,ident),dict(match=mid,team=team,ident=ident,starting=started))
            bookings=row.get('bookings') or []
            for index,event in enumerate(bookings[side] or [] if len(bookings)>side else []):
                minute,added=minute_parts(event.get('minute'),event.get('offset'))
                events.append(dict(match=mid,team=team,ident=player(team,event.get('name')),related=None,
                                   key=f'wc-full:card:{side}:{index}',minute=minute,added=added,
                                   kind={'Y':'yellow_card','R':'red_card','Y2':'second_yellow','Y/R':'second_yellow'}.get(event.get('type'),'booking'),
                                   detail=event.get('name')))
            for index,event in enumerate(subs):
                if not event.get('on') or not event.get('off'):
                    continue
                minute,added=minute_parts(event.get('minute'),event.get('offset'))
                events.append(dict(match=mid,team=team,ident=player(team,event['on']),related=player(team,event['off']),
                                   key=f'wc-full:sub:{side}:{index}',minute=minute,added=added,kind='substitution',
                                   detail=f"{event['on']} on · {event['off']} off"))
            raw_goals=complete_goals(row,side,score)
            if include_goals:
                for index,event in enumerate(raw_goals or []):
                    minute,added=minute_parts(event.get('minute'),event.get('offset'))
                    own=bool(event.get('owngoal') or event.get('own_goal'))
                    ident=None if own else player(team,event.get('name'))
                    prior=existing_goals.get((mid,team,minute,added),[])
                    compatible=[key for key,detail in prior if name_key(detail)==name_key(event.get('name'))
                                or (ident is not None and ident==player(team,detail))]
                    if prior and len(compatible)!=1:
                        continue
                    events.append(dict(match=mid,team=team,ident=None if own else player(team,event.get('name')),related=None,
                                       key=compatible[0] if compatible else f'wc-full:goal:{side}:{index}',minute=minute,added=added,
                                       kind=goal_kind(own,event.get('penalty')),detail=event.get('name')))
            if raw_goals is None:
                continue
            scorers=[player(team,g.get('name')) for g in raw_goals if not (g.get('owngoal') or g.get('own_goal'))]
            if all(scorers):
                goal_games[team]+=1
                goals.update((team,p) for p in scorers)
    stat_rows=[]
    for row in rows:
        team,ident=row['team'],row['ident']
        played=appearances[(team,ident)] if fixture_counts[team] and appearance_games[team]==fixture_counts[team] else None
        scored=goals[(team,ident)] if fixture_counts[team] and goal_games[team]==fixture_counts[team] else None
        if played is not None or scored is not None:
            stat_rows.append(dict(season=season,team=team,ident=ident,appearances=played,goals=scored,
                                  assists=None,citation=citation,method='Derived from complete team fixture coverage'))
    return stat_rows,list(lineups.values()),events


def stage_rosters(conn, rows, stats, code, reference, lineups=(), events=(), refresh=False):
    source,update=source_update(conn,code,'core/reconciled-match-detail' if refresh else 'core/players-and-squads',reference)
    params={'source':source,'update':update,'refresh':refresh}
    conn.execute("""create temp table core_rosters on commit drop as
        select * from jsonb_to_recordset(%s) as r(season bigint,team bigint,ident text,external text,name text,
            born date,nationality text,position text,shirt smallint,club text,citation text)""",(Jsonb(rows),))
    count=conn.execute("""insert into football.players(slug,name,born_on,nationality_code,primary_position,source_id,update_id)
        select distinct on (ident) 'core-'||lower(ident),name,born,nationality,position,%(source)s,%(update)s
        from core_rosters order by ident,season desc
        on conflict(slug) do nothing""",params).rowcount
    conn.execute("""insert into football.external_ids(source_id,update_id,entity_type,external_id,player_id)
        select distinct %(source)s,%(update)s,'player',r.external,p.id from core_rosters r
        join football.players p on p.slug='core-'||lower(r.ident)
        on conflict(source_id,entity_type,external_id) do nothing""",params)
    if conn.execute("""select exists(select 1 from core_rosters r
        join football.players p on p.slug='core-'||lower(r.ident)
        join football.external_ids e on e.source_id=%s and e.entity_type='player' and e.external_id=r.external
        where e.player_id<>p.id)""",(source,)).fetchone()[0]:
        raise ValueError('Conflicting player identity mapping')
    squads=conn.execute("""insert into football.player_squads(season_id,team_id,player_id,source_id,update_id,shirt_number,position,club_name,attribution_url)
        select distinct on (r.season,r.team,p.id) r.season,r.team,p.id,%(source)s,%(update)s,r.shirt,r.position,r.club,r.citation
        from core_rosters r join football.players p on p.slug='core-'||lower(r.ident)
        on conflict(season_id,team_id,player_id,source_id) do nothing""",params).rowcount
    stats_count=conn.execute("""insert into football.player_season_statistics(season_id,team_id,player_id,source_id,update_id,appearances,goals,assists,extra_metrics)
        select r.season,r.team,p.id,%(source)s,%(update)s,r.appearances,r.goals,r.assists,
               jsonb_build_object('attribution_url',r.citation,'statistic_source',r.method)
        from jsonb_to_recordset(%(rows)s) as r(season bigint,team bigint,ident text,appearances smallint,goals smallint,assists smallint,citation text,method text)
        join football.players p on p.slug='core-'||lower(r.ident)
        on conflict(season_id,team_id,player_id,source_id) do update set
          appearances=coalesce(excluded.appearances,player_season_statistics.appearances),
          goals=coalesce(excluded.goals,player_season_statistics.goals),
          extra_metrics=coalesce(player_season_statistics.extra_metrics,'{}'::jsonb)||excluded.extra_metrics,
          update_id=excluded.update_id
        where %(refresh)s and (excluded.appearances is not null and excluded.appearances is distinct from player_season_statistics.appearances
            or excluded.goals is not null and excluded.goals is distinct from player_season_statistics.goals)
        """,{**params,'rows':Jsonb(stats)}).rowcount
    lineup_count=conn.execute("""insert into football.match_lineups(match_id,team_id,player_id,source_id,update_id,starting)
        select r.match,r.team,p.id,%(source)s,%(update)s,r.starting
        from jsonb_to_recordset(%(rows)s) as r(match bigint,team bigint,ident text,starting boolean)
        join football.players p on p.slug='core-'||lower(r.ident)
        on conflict(match_id,team_id,player_id,source_id) do update set starting=excluded.starting,update_id=excluded.update_id
        where %(refresh)s and (match_lineups.starting is null or excluded.starting and not match_lineups.starting)
        """,{**params,'rows':Jsonb(lineups)}).rowcount
    event_count=conn.execute("""insert into football.match_events(match_id,team_id,player_id,related_player_id,source_id,update_id,event_key,minute,added_minute,event_type,detail)
        select r.match,r.team,p.id,q.id,%(source)s,%(update)s,r.key,r.minute,r.added,r.kind,r.detail
        from jsonb_to_recordset(%(rows)s) as r(match bigint,team bigint,ident text,related text,key text,minute smallint,added smallint,kind text,detail text)
        left join football.players p on p.slug='core-'||lower(r.ident)
        left join football.players q on q.slug='core-'||lower(r.related)
        on conflict(match_id,source_id,event_key) do update
        set player_id=coalesce(excluded.player_id,match_events.player_id),
            related_player_id=coalesce(excluded.related_player_id,match_events.related_player_id),update_id=excluded.update_id
        where %(refresh)s and match_events.team_id=excluded.team_id and
          (match_events.player_id is null and excluded.player_id is not null
           or match_events.related_player_id is null and excluded.related_player_id is not null)
        """,{**params,'rows':Jsonb(events)}).rowcount
    finished(conn,update)
    conn.execute('drop table core_rosters')
    return dict(players=count,squads=squads,statistics=stats_count,lineups=lineup_count,events=event_count)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--club-archive',type=Path,required=True,help='Pinned OpenFootballBase Parquet release')
    args=parser.parse_args()
    clubs=club_data(args.club_archive)
    archive=download('worldcup.json',SNAPSHOTS['worldcup.json'])
    with archive,connect(read_secret('DATABASE_URL'),6543) as conn,conn.transaction():
        verify_foundation(conn,ROOT,required=('20261202000500',))
        conn.execute("set local lock_timeout='5s'")
        conn.execute("select pg_advisory_xact_lock(19110629,310100)")
        check_storage(conn)
        conn.execute("""insert into football.data_sources(code,name,homepage,license_notes)
            values('openfootballbase','OpenFootballBase',%s,
              'Wikipedia contributors, CC BY-SA 4.0; Wikidata CC0. Adapted roster and statistics rows link to the exact Wikipedia revision.')
            on conflict(code) do nothing""",(CLUB_URL,))
        club_rows,club_stats=stage_clubs(conn,clubs)
        wc_rows,wc_stats,lineups,events=stage_world_cup(conn,archive,club_rows)
        if not club_rows or not wc_rows:
            raise ValueError('Expected nonempty licensed club and World Cup rosters')
        print('Club archive',stage_rosters(conn,club_rows,club_stats,'openfootballbase',CLUB_URL))
        print('World Cup archive',stage_rosters(conn,wc_rows,wc_stats,'openfootball',WC_REF,lineups,events))
        source,update=source_update(conn,'openfootball','core/calculated-standings','Scored regular-season results')
        sql=(ROOT/'scripts/football_ingestion/calculated_standings.sql').read_text(encoding='utf-8-sig')
        print('Calculated standings rows changed',conn.execute(sql,{'source':source,'update':update,'season':None}).rowcount)
        finished(conn,update)
        print('Database bytes',check_storage(conn))


if __name__=='__main__':
    main()
