"""Import attributed tournament assists and observed or lineup-derived minutes."""
from collections import Counter, defaultdict
import json
import re
from urllib.request import Request, build_opener

from psycopg.types.json import Jsonb

from football_api_diagnostics import NoRedirect, ROOT
from football_core import finished, name_key, source_update, team_key, unique_index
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


def infer_minutes(conn, season, fixtures):
    countries=unique_index((ALIASES.get(team_key(name),team_key(name)),tid) for tid,name in conn.execute("""
       select t.id,t.name from football.season_teams st join football.teams t on t.id=st.team_id where st.season_id=%s""",(season,)))
    known=unique_index(((team,name_key(name)),pid) for team,name,pid in conn.execute("""
       select distinct ps.team_id,p.name,p.id from football.player_squads ps
       join football.players p on p.id=ps.player_id where ps.season_id=%s""",(season,)))
    matches={}
    archive_games=Counter()
    for mid,ko,home,away in conn.execute("""select m.id,m.kickoff_at,h.team_id,a.team_id
        from football.matches m join football.match_teams h on h.match_id=m.id and h.side='home'
        join football.match_teams a on a.match_id=m.id and a.side='away'
        where m.season_id=%s and m.status='finished' and h.goals is not null and a.goals is not null""",(season,)):
        matches[(ko,home,away)]=mid
        archive_games.update((home,away))
    coverage=Counter()
    team_minutes=Counter()
    team_appearances=Counter()
    rows=[]
    seen_matches=set()
    for fixture in fixtures:
        def team(name):
            key=team_key(name)
            return countries.get(ALIASES.get(key,key))
        teams=[team(fixture['team1']),team(fixture['team2'])]
        mid=matches.get((normalize_history(fixture,None).kickoff,*teams))
        if not mid or mid in seen_matches:
            continue
        seen_matches.add(mid)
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
            minutes=nominal_lineup_minutes(lineup,bookings,duration,lambda name: known.get((tid,name_key(name))))
            if minutes is None:
                continue
            coverage[tid]+=1
            for player,value in minutes.items():
                rows.append(dict(match=mid,team=tid,player=player,minutes=value))
                team_minutes[(tid,player)]+=value
                team_appearances[(tid,player)]+=1
    totals=[dict(team=tid,player=player,minutes=value,appearances=team_appearances[(tid,player)])
            for (tid,player),value in team_minutes.items() if coverage[tid]==archive_games[tid]]
    return rows,totals


def save_nominal(conn,season,year,fixtures,reference):
    match,totals=infer_minutes(conn,season,fixtures)
    source,update=source_update(conn,'openfootball',f'core/{year}/nominal-minutes',reference)
    params=dict(source=source,update=update,method=NOMINAL,season=season)
    changes=conn.execute("""insert into football.match_player_statistics(match_id,team_id,player_id,source_id,update_id,minutes,extra_metrics)
      select match,team,player,%(source)s,%(update)s,minutes,jsonb_build_object('minutes_method',%(method)s::text)
      from jsonb_to_recordset(%(rows)s) r(match bigint,team bigint,player bigint,minutes smallint)
      on conflict(match_id,team_id,player_id,source_id) do update
      set minutes=excluded.minutes,extra_metrics=coalesce(match_player_statistics.extra_metrics,'{}'::jsonb)||excluded.extra_metrics
      where match_player_statistics.minutes is null""",{**params,'rows':Jsonb(match)}).rowcount
    complete=conn.execute("""insert into football.player_season_statistics(season_id,team_id,player_id,source_id,update_id,appearances,minutes,extra_metrics)
      select %(season)s,team,player,%(source)s,%(update)s,appearances,minutes,
             jsonb_build_object('minutes_method',%(method)s::text,'attribution_url',%(reference)s::text,
                               'statistic_source','Complete covered lineup archive')
      from jsonb_to_recordset(%(rows)s) r(team bigint,player bigint,minutes integer,appearances smallint)
      on conflict(season_id,team_id,player_id,source_id) do update
      set minutes=excluded.minutes,appearances=coalesce(player_season_statistics.appearances,excluded.appearances),
          extra_metrics=coalesce(player_season_statistics.extra_metrics,'{}'::jsonb)||jsonb_build_object('minutes_method',%(method)s::text)
      where player_season_statistics.minutes is null""",{**params,'rows':Jsonb(totals),'reference':reference}).rowcount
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
    count=conn.execute("""with published as (
      select * from jsonb_to_recordset(%(rows)s) r(team bigint,player bigint,appearances smallint,minutes integer,goals smallint,assists smallint)
    ), updated as (
      update football.player_season_statistics s set
        assists=coalesce(s.assists,p.assists), minutes=coalesce(p.minutes,s.minutes),
        appearances=coalesce(s.appearances,p.appearances), goals=coalesce(s.goals,p.goals),
        extra_metrics=coalesce(s.extra_metrics,'{}'::jsonb)||
          jsonb_strip_nulls(jsonb_build_object('assists_url',case when s.assists is null and p.assists is not null or p.minutes is not null
              then %(citation)s::text end,'minutes_method',case when p.minutes is not null then %(method)s::text end))
      from published p
      where s.season_id=%(season)s and (s.team_id,s.player_id)=(p.team,p.player)
        and (s.source_id=%(source)s or s.source_id=(select id from football.data_sources where code='openfootball'))
        and (s.assists is null and p.assists is not null or p.minutes is not null and
             (s.minutes is distinct from p.minutes or s.extra_metrics->>'minutes_method' is distinct from %(method)s)
             or s.appearances is null and p.appearances is not null or s.goals is null and p.goals is not null)
      returning s.team_id,s.player_id
    ), inserted as (
      insert into football.player_season_statistics(season_id,team_id,player_id,source_id,update_id,appearances,minutes,goals,assists,extra_metrics)
      select %(season)s,p.team,p.player,%(source)s,%(update)s,p.appearances,p.minutes,p.goals,p.assists,
        jsonb_strip_nulls(jsonb_build_object('attribution_url',%(citation)s::text,'statistic_source','Published tournament records',
         'assists_url',case when p.assists is not null then %(citation)s::text end,'minutes_method',case when p.minutes is not null then %(method)s::text end))
      from published p where not exists(select 1 from football.player_season_statistics s
        where s.season_id=%(season)s and (s.team_id,s.player_id)=(p.team,p.player)
        and (s.source_id=%(source)s or s.source_id=(select id from football.data_sources where code='openfootball')))
      on conflict do nothing returning player_id
    ) select (select count(*) from updated)+(select count(*) from inserted)""",params).fetchone()[0]
    finished(conn,update)
    return len(rows),count


def main():
    wiki={scope:fetch_published(*spec, scope[1]) for scope,spec in PUBLISHED.items()}
    rev=SNAPSHOTS['worldcup.json']
    with download('worldcup.json',rev) as archive:
        worlds={year:json.loads(archive.read(f'worldcup.json-{rev}/{year}/worldcup-full.json'))['matches'] for year in (2022,2026)}
    with connect(read_secret('DATABASE_URL'),6543) as conn,conn.transaction():
        verify_foundation(conn,ROOT,required=('20261202000800',))
        conn.execute("set local lock_timeout='5s'")
        conn.execute('select pg_advisory_xact_lock(19110629,310100)')
        check_storage(conn)
        for (slug,year),(data,url) in wiki.items():
            season=conn.execute("""select s.id from football.seasons s join football.competitions c on c.id=s.competition_id
                where c.slug=%s and s.start_year=%s""",(slug,year)).fetchone()[0]
            if slug=='wc':
                ref=f'https://github.com/openfootball/worldcup.json/tree/{rev}/{year}'
                print(slug,year,'nominal minute rows (match/season)',save_nominal(conn,season,year,worlds[year],ref))
            print(slug,year,'matched and changed published rows',save_published(conn,season,data,url))
        print('Database bytes',check_storage(conn))


if __name__=='__main__':
    main()
