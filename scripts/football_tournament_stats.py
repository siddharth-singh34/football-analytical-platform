"""Import attributed tournament assists and observed or lineup-derived minutes."""
from collections import Counter, defaultdict
import json
import re
from urllib.request import Request, build_opener

from psycopg.types.json import Jsonb

from football_api_diagnostics import NoRedirect, ROOT
from football_core import (finished, name_key, played_score, roster_resolver, source_update,
                           stage_rosters, stage_tournament_matches, team_key, unique_index)
from football_current import minute_parts
from football_historical_squads import ALIASES, USER_AGENT
from football_history import SNAPSHOTS, download, normalize_history
from football_ingest import read_secret
from football_ingestion.database import check_storage, connect, verify_foundation

PUBLISHED = {
    ('ec',2020): ('en','UEFA_Euro_2020_statistics',1373240752),
    ('ec',2024): ('en','UEFA_Euro_2024_statistics',1368094475),
    ('wc',2022): ('fr','Statistiques_de_la_Coupe_du_monde_de_football_2022',238631855),
    ('wc',2026): ('fr','Coupe_du_monde_de_football_2026',241054013),
}
NOMINAL = 'Derived from recorded lineups and event minutes (excludes stoppage time)'
PUBLISHED_MINUTES = 'Published tournament minutes'
DETAILS = {
    ('wc',2022): ('worldcup.json','2022/worldcup-full.json',64),
    ('wc',2026): ('worldcup.json','2026/worldcup-full.json',104),
    ('pl',2025): ('football.json','2025-26/en.1-full.json',380),
    ('bl1',2025): ('football.json','2025-26/de.1-full.json',306),
}
CLUB_ALIASES = {
    'bayer leverkusen':'bayer 04 leverkusen', 'borussia m gladbach':'borussia monchengladbach',
    'heidenheim':'1 heidenheim 1846', 'st pauli':'st pauli 1910',
    'union berlin':'1 union berlin', 'wolfsburg':'vfl wolfsburg',
}
WORLD_ALIASES = {
    **ALIASES, 'bosnia and herzegovina':'bosnia herzegovina','cabo verde':'cape verde',
    'congo dr':'dr congo','cote d ivoire':'ivory coast',
}


def number(value):
    value=value.strip().rstrip("'′")
    return int(value) if re.fullmatch(r'[0-9]{1,4}',value) else None


def parse_wiki(soup, lang, year):
    records=defaultdict(lambda: defaultdict(set))
    def add(player,field,value):
        if player and value is not None:
            records[name_key(player)][field].add(value)
    if lang=='en':
        heading=soup.find(id='Assists')
        if not heading:
            raise ValueError('Published assists section is missing')
        count=None
        for tag in heading.find_all_next(['h2','h3','p','ul']):
            if tag.name in ('h2','h3'):
                break
            if tag.name=='p':
                match=re.fullmatch(r'([1-9][0-9]?) assists?',tag.get_text(' ',strip=True))
                count=int(match[1]) if match else None
            if tag.name=='ul' and count is not None:
                for item in tag.find_all('li',recursive=False):
                    names=[a.get_text(' ',strip=True) for a in item.find_all('a') if a.get_text(strip=True)]
                    if names:
                        add(names[-1],'assists',count)
    else:
        for table in soup.select('table.wikitable'):
            rows=table.find_all('tr')
            if not rows:
                continue
            header=rows[0].get_text(' ',strip=True)
            if year==2022 and re.match(r'^Place Joueur Buts marqués Passes décisives Temps de jeu',header):
                columns=('goals','assists','minutes','appearances','penalties')
            elif year==2026 and header=='Place Joueur Buts Passes Minutes jouées':
                columns=('goals','assists','minutes')
            elif year==2026 and header=='Place Joueur Passes MJ':
                columns=('assists','appearances')
            else:
                continue
            for row in rows[1:]:
                cells=row.find_all(['th','td'],recursive=False)
                if len(cells)<len(columns)+1:
                    continue
                tail=cells[-len(columns)-1:]
                first=next((a for a in tail[0].find_all('a') if a.get_text(strip=True)),None)
                if not first:
                    continue
                for field,cell in zip(columns,tail[1:]):
                    if field!='penalties':
                        add(first.get_text(' ',strip=True),field,number(cell.get_text(' ',strip=True)))
    return {key:{field:next(iter(values)) for field,values in metrics.items() if len(values)==1}
            for key,metrics in records.items()}


def fetch_published(lang,title,revision,year):
    from bs4 import BeautifulSoup
    url=f'https://{lang}.wikipedia.org/wiki/{title}?oldid={revision}'
    request=Request(url,headers={'User-Agent':USER_AGENT})
    with build_opener(NoRedirect()).open(request,timeout=25) as response:
        raw=response.read(6_000_001)
    if len(raw)>6_000_000 or not re.search(rb'(?:revision/|wgRevisionId":)'+str(revision).encode()+rb'\b',raw):
        raise ValueError('Statistics page exceeds cap or failed revision validation')
    data=parse_wiki(BeautifulSoup(raw,'html.parser',from_encoding='utf-8'),lang,year)
    if not data:
        raise ValueError('Published player section had no usable rows')
    return data,url


def nominal_lineup_minutes(lineup, bookings, duration, player_id):
    """Return player nominal minutes when the record gives a consistent time on the pitch."""
    if not lineup or 'subs' not in lineup or not isinstance(bookings,list):
        return None
    starters=[player_id(item.get('name')) for item in lineup.get('starter',[])]
    if len(starters)!=11 or None in starters or len(set(starters))!=len(starters):
        return None
    substitutions=[]
    for item in lineup.get('subs') or []:
        minute,_=minute_parts(item.get('minute'),item.get('offset'))
        outgoing,incoming=player_id(item.get('off')),player_id(item.get('on'))
        if minute is None or not 0<=minute<=duration or outgoing is None or incoming is None:
            return None
        substitutions.append((minute,outgoing,incoming))
    reds=[]
    for item in bookings:
        if item.get('type') not in ('Y','R','Y/R','Y2'):
            return None
        if item['type']!='Y':
            minute,_=minute_parts(item.get('minute'),item.get('offset'))
            dismissed=player_id(item.get('name'))
            if dismissed is None or minute is None or not 0<=minute<=duration:
                return None
            if any(when==minute and dismissed in (off,on) for when,off,on in substitutions):
                return None
            reds.append((minute,dismissed,None))
    active=dict.fromkeys(starters,0)
    seen=set(starters)
    minutes={}
    for at,outgoing,incoming in sorted(substitutions+reds,key=lambda item:item[0]):
        if outgoing not in active or incoming in seen:
            return None
        minutes[outgoing]=at-active.pop(outgoing)
        if incoming is not None:
            active[incoming]=at
            seen.add(incoming)
    minutes.update((identity,duration-started) for identity,started in active.items())
    if any(m<0 or m>duration for m in minutes.values()) or sum(minutes.values())>11*duration:
        return None
    return minutes


def infer_minutes(fixtures, team, linked, roster, published_appearances):
    known=roster_resolver([(r['team'],r['name'],r['player_id']) for r in roster])
    archive_games=Counter()
    coverage=Counter()
    team_minutes=Counter()
    team_appearances=Counter()
    rows=[]
    for fixture in fixtures:
        teams=[team(fixture['team1']),team(fixture['team2'])]
        archive_games.update(teams)
        match=linked(fixture,*teams)
        if not match:
            continue
        mid=match[0]
        score=fixture['score']
        if isinstance(score,list) and len(score)==2 or isinstance(score,dict) and 'ft' in score and 'et' not in score:
            duration=90
        elif isinstance(score,dict) and 'et' in score:
            duration=120
        else:
            continue
        lineups=fixture.get('lineup') or []
        cards=fixture.get('bookings') or []
        if len(lineups)!=2 or len(cards)!=2:
            continue
        for tid,lineup,bookings in zip(teams,lineups,cards):
            if not isinstance(lineup,dict):
                continue
            labels=[p.get('name') for group in ('starter','bench') for p in (lineup.get(group) or []) if p.get('name')]
            local=roster_resolver([(tid,name,name_key(name)) for name in labels])
            def identify(name):
                # Unmapped archive names may establish lineup timing without creating new database identities.
                return known(tid,name) or local(tid,name)
            minutes=nominal_lineup_minutes(lineup,bookings,duration,identify)
            if minutes is None:
                continue
            if all(isinstance(player,int) for player in minutes):
                coverage[tid]+=1
            for player,value in minutes.items():
                if not isinstance(player,int):
                    continue
                rows.append(dict(match=mid,team=tid,player=player,minutes=value))
                team_minutes[(tid,player)]+=value
                team_appearances[(tid,player)]+=1
    totals=[]
    for (tid,player),value in team_minutes.items():
        appearances=team_appearances[tid,player]
        published=published_appearances.get((tid,player))
        complete=coverage[tid]==archive_games[tid]
        if complete or published and published[0]==appearances:
            totals.append(dict(team=tid,player=player,minutes=value,appearances=appearances,
                               evidence=None if complete else published[1]))
    return rows,totals


def save_nominal(conn,season,year,match,totals,reference):
    source,update=source_update(conn,'openfootball',f'core/{year}/nominal-minutes',reference)
    params=dict(source=source,update=update,method=NOMINAL,season=season)
    changes=conn.execute("""insert into football.match_player_statistics(match_id,team_id,player_id,source_id,update_id,minutes,extra_metrics)
      select match,team,player,%(source)s,%(update)s,minutes,jsonb_build_object('minutes_method',%(method)s::text)
      from jsonb_to_recordset(%(rows)s) r(match bigint,team bigint,player bigint,minutes smallint)
      on conflict(match_id,team_id,player_id,source_id) do update
      set minutes=excluded.minutes,update_id=excluded.update_id,
          extra_metrics=coalesce(match_player_statistics.extra_metrics,'{}'::jsonb)||excluded.extra_metrics
      where match_player_statistics.minutes is null or match_player_statistics.minutes is distinct from excluded.minutes
        and match_player_statistics.extra_metrics->>'minutes_method'=%(method)s
      """,{**params,'rows':Jsonb(match)}).rowcount
    complete=conn.execute("""insert into football.player_season_statistics(season_id,team_id,player_id,source_id,update_id,appearances,minutes,extra_metrics)
      select %(season)s,team,player,%(source)s,%(update)s,appearances,minutes,
             jsonb_strip_nulls(jsonb_build_object('minutes_method',%(method)s::text,'attribution_url',%(reference)s::text,
               'minutes_url',%(reference)s::text,'coverage_url',evidence,'statistic_source',
               case when evidence is null then 'Complete covered lineup archive' else 'Lineups verified against published appearances' end))
      from jsonb_to_recordset(%(rows)s) r(team bigint,player bigint,minutes integer,appearances smallint,evidence text)
      on conflict(season_id,team_id,player_id,source_id) do update
      set minutes=excluded.minutes,appearances=coalesce(player_season_statistics.appearances,excluded.appearances),
          update_id=excluded.update_id,extra_metrics=coalesce(player_season_statistics.extra_metrics,'{}'::jsonb)||
               (excluded.extra_metrics - 'attribution_url')
      where player_season_statistics.minutes is null
         or player_season_statistics.extra_metrics->>'minutes_method'=%(method)s and
            (player_season_statistics.minutes is distinct from excluded.minutes
             or player_season_statistics.extra_metrics->>'minutes_url' is distinct from %(reference)s)
      """,{**params,'rows':Jsonb(totals),'reference':reference}).rowcount
    finished(conn,update)
    return changes,complete


def save_published(conn,season,data,citation):
    identities=unique_index((name_key(name),(team,player)) for team,player,name in conn.execute("""
      select distinct ps.team_id,ps.player_id,p.name from football.player_squads ps
      join football.players p on p.id=ps.player_id where ps.season_id=%s""",(season,)))
    rows=[dict(team=identities[key][0],player=identities[key][1],**values)
          for key,values in data.items() if key in identities and values]
    source,update=source_update(conn,'wikipedia-squads','core/published-tournament-metrics',citation)
    params=dict(season=season,rows=Jsonb(rows),source=source,update=update,citation=citation,method=PUBLISHED_MINUTES)
    # Earlier runs copied the same published observations into an independent source row.
    # Keep the original attribution and leave the now-independent CC0 fields for lineup derivation.
    conn.execute("""
      with duplicate as (
        select s.team_id,s.player_id,s.source_id,
          s.assists is not null and w.assists=s.assists and s.extra_metrics->>'assists_url'=%(citation)s
            and w.extra_metrics->>'assists_url'=%(citation)s repeated_assist,
          s.minutes is not null and w.minutes=s.minutes and s.extra_metrics->>'minutes_method'=%(method)s
            and w.extra_metrics->>'minutes_method'=%(method)s
            and coalesce(s.extra_metrics->>'minutes_url',s.extra_metrics->>'assists_url')=%(citation)s
            and coalesce(w.extra_metrics->>'minutes_url',w.extra_metrics->>'assists_url')=%(citation)s repeated_minutes
        from football.player_season_statistics s join football.player_season_statistics w
          on (w.season_id,w.team_id,w.player_id)=(s.season_id,s.team_id,s.player_id)
        join football.data_sources d on d.id=s.source_id
        where s.season_id=%(season)s and d.code='openfootball' and w.source_id=%(source)s
      )
      update football.player_season_statistics s set
        assists=case when d.repeated_assist then null else s.assists end,
        minutes=case when d.repeated_minutes then null else s.minutes end,
        reviewed_at=now(), extra_metrics=s.extra_metrics
          - case when d.repeated_assist then array['assists_url'] else array[]::text[] end
          - case when d.repeated_minutes then array['minutes_url','minutes_method'] else array[]::text[] end
      from duplicate d
      where s.season_id=%(season)s and (s.team_id,s.player_id,s.source_id)=(d.team_id,d.player_id,d.source_id)
        and (d.repeated_assist or d.repeated_minutes)
      """,params)
    count=conn.execute("""with published as (
      select * from jsonb_to_recordset(%(rows)s) r(team bigint,player bigint,appearances smallint,minutes integer,goals smallint,assists smallint)
    ), updated as (
      update football.player_season_statistics s set
        assists=coalesce(s.assists,p.assists), minutes=coalesce(p.minutes,s.minutes),
        appearances=coalesce(s.appearances,p.appearances), goals=coalesce(s.goals,p.goals),
        reviewed_at=now(),
        extra_metrics=coalesce(s.extra_metrics,'{}'::jsonb)||
          jsonb_strip_nulls(jsonb_build_object('assists_url',case when s.assists is null and p.assists is not null then %(citation)s::text end,
              'minutes_url',case when p.minutes is not null then %(citation)s::text end,
              'minutes_method',case when p.minutes is not null then %(method)s::text end))
      from published p
      where s.season_id=%(season)s and (s.team_id,s.player_id)=(p.team,p.player)
        and (s.source_id=%(source)s or (
          s.source_id=(select id from football.data_sources where code='openfootball')
          and not exists(select from football.player_season_statistics w where w.source_id=%(source)s
            and (w.season_id,w.team_id,w.player_id)=(s.season_id,s.team_id,s.player_id))))
        and (s.assists is null and p.assists is not null or p.minutes is not null and
             (s.minutes is distinct from p.minutes or s.extra_metrics->>'minutes_method' is distinct from %(method)s)
             or s.appearances is null and p.appearances is not null or s.goals is null and p.goals is not null)
      returning s.team_id,s.player_id
    ), inserted as (
      insert into football.player_season_statistics(season_id,team_id,player_id,source_id,update_id,appearances,minutes,goals,assists,extra_metrics)
      select %(season)s,p.team,p.player,%(source)s,%(update)s,p.appearances,p.minutes,p.goals,p.assists,
        jsonb_strip_nulls(jsonb_build_object('attribution_url',%(citation)s::text,'statistic_source','Published tournament records',
         'assists_url',case when p.assists is not null then %(citation)s::text end,
         'minutes_url',case when p.minutes is not null then %(citation)s::text end,'minutes_method',case when p.minutes is not null then %(method)s::text end))
      from published p where not exists(select 1 from football.player_season_statistics s
        where s.season_id=%(season)s and (s.team_id,s.player_id)=(p.team,p.player)
        and (s.source_id=%(source)s or s.source_id=(select id from football.data_sources where code='openfootball')))
      on conflict do nothing returning player_id
    ) select (select count(*) from updated)+(select count(*) from inserted)""",params).fetchone()[0]
    finished(conn,update)
    return len(rows),count


def load_details(scopes=None):
    details={}
    selected={key:spec for key,spec in DETAILS.items() if scopes is None or key in scopes}
    for repo in dict.fromkeys(spec[0] for spec in selected.values()):
        pin=SNAPSHOTS[repo]
        with download(repo,pin) as archive:
            for scope,(source,path,expected) in selected.items():
                if source!=repo:
                    continue
                fixtures=json.loads(archive.read(f'{repo}-{pin}/{path}'))['matches']
                if len(fixtures)!=expected or any(played_score(f) is None for f in fixtures):
                    raise ValueError(f'Incomplete scored fixture archive for {scope}')
                if scope[0]=='wc':
                    # The full World Cup file can omit 90-minute scores for extra-time fixtures.
                    basic_path=path.replace('-full','')
                    basic=json.loads(archive.read(f'{repo}-{pin}/{basic_path}'))['matches']
                    regulation=unique_index(((r['team1'],r['team2'],r['date']),tuple(r['score']['ft']))
                        for r in basic if isinstance(r.get('score'),dict) and isinstance(r['score'].get('ft'),list))
                    for fixture in fixtures:
                        reg=regulation.get((fixture['team1'],fixture['team2'],fixture['date']))
                        if reg is not None:
                            fixture['_archive_regulation']=reg
                details[scope]=(fixtures,f'https://github.com/openfootball/{repo}/blob/{pin}/{path}')
    return details


def reconcile_details(conn, season, year, fixtures, reference, competition):
    teams=unique_index((WORLD_ALIASES.get(team_key(name),team_key(name)),tid) for tid,name in conn.execute("""
       select t.id,t.name from football.season_teams st join football.teams t on t.id=st.team_id where st.season_id=%s""",(season,)))
    def team(name):
        key=team_key(name)
        aliases=CLUB_ALIASES if competition=='bl1' else WORLD_ALIASES if competition=='wc' else {}
        return teams.get(aliases.get(key,key))

    roster=[dict(team=tid,name=name,ident=slug,player_id=pid) for tid,name,slug,pid in conn.execute("""
       select ps.team_id,p.name,substr(p.slug,6),p.id from (
         select team_id,player_id from football.player_squads where season_id=%s
         union select team_id,player_id from football.player_season_statistics where season_id=%s
           and appearances>0 and extra_metrics->>'attribution_url' is not null
       ) ps join football.players p on p.id=ps.player_id""",(season,season))]
    source,update=source_update(conn,'openfootball','core/verified-fixture-detail',reference)
    slots=defaultdict(list)
    for mid,ko,day,home,away,hg,ag,code,round_label in conn.execute("""
        select m.id,m.kickoff_at,m.match_date,h.team_id,a.team_id,h.goals,a.goals,d.code,m.round_label
        from football.matches m join football.match_teams h on h.match_id=m.id and h.side='home'
        join football.match_teams a on a.match_id=m.id and a.side='away' join football.data_sources d on d.id=m.source_id
        where m.season_id=%s""",(season,)):
        slots[home,away].append((mid,ko,day,hg,ag,code,round_label))
    links={}
    verified=[]
    for f in fixtures:
        home,away=team(f['team1']),team(f['team2'])
        normalized=normalize_history(f,None)
        goal_pair=played_score(f)
        candidates=slots.get((home,away),())
        exact=[r for r in candidates if normalized.kickoff is not None and r[1]==normalized.kickoff]
        same_day=[r for r in candidates if normalized.day is not None and normalized.day in (r[2],r[1].date() if r[1] else None)]
        # A round, pair and score can verify a World Cup fixture with a documented kickoff discrepancy.
        nearby=[r for r in candidates if competition=='wc' and r[1] and normalized.kickoff
                and abs((r[1]-normalized.kickoff).total_seconds())<=7200
                and f.get('round') and name_key(r[6])==name_key(f['round']) and tuple(r[3:5])==goal_pair]
        matches=exact or same_day or nearby
        if len(matches)!=1:
            continue
        mid,_ko,_day,hg,ag,code,_round=matches[0]
        archive_score=f['score']
        regulation=tuple(archive_score.get('ft',())) if isinstance(archive_score,dict) else goal_pair
        if (hg,ag) not in ((None,None),goal_pair,regulation,f.get('_archive_regulation')):
            continue
        if mid in links:
            raise ValueError('Archive would link multiple rows to the same match')
        links[mid]=goal_pair
        verified.append((f,home,away,mid,code))
    link_by_row={id(f):(mid,*links[mid]) for f,_home,_away,mid,_code in verified}
    date_rows=[dict(id=mid,day=f['date'],hg=links[mid][0],ag=links[mid][1]) for f,_,_,mid,code in verified if code=='openfootball']
    counts=conn.execute("""with raw as (
         select * from jsonb_to_recordset(%s) r(id bigint,day date,hg smallint,ag smallint)
      ), matches as (
        update football.matches m set status='finished',match_date=r.day,update_id=%s from raw r
         where m.id=r.id and m.source_id=%s and (m.status<>'finished' or m.match_date is distinct from r.day) returning 1
      ), scores as (
        update football.match_teams t set goals=case when t.side='home' then r.hg else r.ag end,update_id=%s
        from raw r where t.match_id=r.id and t.source_id=%s and
        t.goals is distinct from case when t.side='home' then r.hg else r.ag end returning 1
      ) select (select count(*) from matches),(select count(*) from scores)""",
      (Jsonb(date_rows),update,source,update,source)).fetchone()
    finished(conn,update)
    def linked(row,_home,_away):
        return link_by_row.get(id(row))
    stats,lineups,events=stage_tournament_matches(conn,season,roster,fixtures,team,reference,True,linked)
    published=unique_index(((tid,pid),(n,citation)) for tid,pid,n,citation in conn.execute("""
        select s.team_id,s.player_id,s.appearances,s.extra_metrics->>'attribution_url'
        from football.player_season_statistics s join football.data_sources d on d.id=s.source_id
        where s.season_id=%s and d.code='openfootballbase' and s.appearances>0
          and s.extra_metrics->>'attribution_url' is not null""",(season,)))
    match_minutes,season_minutes=infer_minutes(fixtures,team,linked,roster,published)
    print('Fixture links',len(verified),'/',len(fixtures),'dates/scores changed',counts,flush=True)
    print('Match details',stage_rosters(conn,[],stats,'openfootball',reference,lineups,events,refresh=True),flush=True)
    print('Derived minutes (match, season)',save_nominal(conn,season,year,match_minutes,season_minutes,reference),flush=True)


def main():
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--competition',choices=sorted({key[0] for key in PUBLISHED|DETAILS}))
    args=parser.parse_args()
    wiki={scope:fetch_published(*spec, scope[1]) for scope,spec in PUBLISHED.items()
          if not args.competition or scope[0]==args.competition}
    details=load_details({key for key in DETAILS if key[0]==args.competition} if args.competition else None)
    with connect(read_secret('DATABASE_URL'),6543) as conn,conn.transaction():
        verify_foundation(conn,ROOT,required=('20261202001100',))
        conn.execute("set local lock_timeout='5s'")
        conn.execute('select pg_advisory_xact_lock(19110629,310100)')
        check_storage(conn)
        for slug,year in sorted(set(wiki)|set(details)):
            season=conn.execute("""select s.id from football.seasons s join football.competitions c on c.id=s.competition_id
                where c.slug=%s and s.start_year=%s""",(slug,year)).fetchone()[0]
            if (slug,year) in wiki:
                print(slug,year,'matched and changed published rows',save_published(conn,season,*wiki[slug,year]),flush=True)
            if (slug,year) in details:
                print(slug,year,flush=True)
                reconcile_details(conn,season,year,*details[slug,year],slug)
        print('Database bytes',check_storage(conn))


if __name__=='__main__':
    main()
