"""Read the pinned, CC BY-SA tournament squad pages. No images or pre-tournament caps are imported."""
from pathlib import Path
from urllib.request import Request, build_opener
import re

from football_api_diagnostics import NoRedirect
from football_core import birthday, name_key, team_key, unique_index

PAGES = {
    ('ec',2020): ('UEFA_Euro_2020_squads',1384672518),
    ('ec',2024): ('UEFA_Euro_2024_squads',1361741128),
    ('wc',2022): ('2022_FIFA_World_Cup_squads',1384209849),
}
NATION = {
    'albania':'ALB','argentina':'ARG','australia':'AUS','austria':'AUT','belgium':'BEL','brazil':'BRA',
    'cameroon':'CMR','canada':'CAN','costa rica':'CRC','croatia':'CRO','czech republic':'CZE','denmark':'DEN',
    'ecuador':'ECU','england':'ENG','finland':'FIN','france':'FRA','georgia':'GEO','germany':'GER','ghana':'GHA',
    'hungary':'HUN','iran':'IRN','italy':'ITA','japan':'JPN','mexico':'MEX','morocco':'MAR','netherlands':'NED',
    'north macedonia':'MKD','poland':'POL','portugal':'POR','qatar':'QAT','romania':'ROU','russia':'RUS',
    'saudi arabia':'KSA','scotland':'SCO','senegal':'SEN','serbia':'SRB','slovakia':'SVK','slovenia':'SVN',
    'south korea':'KOR','spain':'ESP','sweden':'SWE','switzerland':'SUI','tunisia':'TUN','turkey':'TUR',
    'ukraine':'UKR','uruguay':'URU','united states':'USA','wales':'WAL',
}
ALIASES={'czechia':'czech republic','turkiye':'turkey','korea republic':'south korea','usa':'united states'}
USER_AGENT='FootballAnalyticsPlatform/1.0 (https://github.com/siddharth-singh34/football-analytical-platform)'


def wiki_records(title, revision, html_file=None):
    from bs4 import BeautifulSoup
    url=f'https://en.wikipedia.org/wiki/{title}?oldid={revision}'
    if html_file:
        data=Path(html_file).read_bytes()
    else:
        with build_opener(NoRedirect()).open(Request(url,headers={'User-Agent':USER_AGENT}),timeout=20) as response:
            data=response.read(4_000_001)
    if len(data)>4_000_000 or not re.search(rb'(?:revision/|wgRevisionId":)'+str(revision).encode()+rb'\b',data):
        raise ValueError('Roster page exceeds the cap or does not match the pinned revision')
    soup=BeautifulSoup(data,'html.parser',from_encoding='utf-8')
    rosters={}
    for table in soup.select('table.wikitable'):
        table_rows=table.find_all('tr')
        if not table_rows:
            continue
        headers=table_rows[0].find_all(['th','td'],recursive=False)
        if len(headers)!=7 or [h.get_text(' ',strip=True) for h in headers[:3]]!=['No.','Pos.','Player']:
            continue
        heading=table.find_previous('h3')
        if not heading:
            continue
        country=name_key(heading.get_text(' ',strip=True).removesuffix('[ edit ]'))
        country=ALIASES.get(country,country)
        if country not in NATION or country in rosters:
            continue
        players=[]
        for item in table_rows[1:]:
            cells=item.find_all(['td','th'],recursive=False)
            if len(cells)!=7:
                continue
            date_el=cells[3].select_one('.bday')
            match=re.search(r'\b(GK|DF|MF|FW)\b',cells[1].get_text(' ',strip=True))
            link=next((a for a in cells[2].find_all('a') if '/wiki/' in a.get('href','')),None)
            if not (date_el and match and link):
                continue
            born=birthday(date_el.get_text(strip=True))
            name=link.get_text(' ',strip=True)
            club=next((a.get_text(' ',strip=True) for a in cells[6].find_all('a') if a.get_text(strip=True)),None)
            number=cells[0].get_text(strip=True)
            if born and name:
                players.append((name,born,match[1].lower(),int(number) if number.isdecimal() and int(number)>0 else None,club))
        if len(players)<18:
            continue
        rosters[country]=players
    limit=32 if title.startswith('2022') else 24
    if len(rosters)!=limit:
        raise ValueError(f'Expected {limit} tournament squads but parsed {len(rosters)}')
    return rosters,url


def historical_records(conn, scope, rosters, citation):
    import hashlib
    slug,year=scope
    season=conn.execute("""select s.id from football.seasons s join football.competitions c on c.id=s.competition_id
                           where c.slug=%s and s.start_year=%s""",(slug,year)).fetchone()[0]
    teams=unique_index((ALIASES.get(team_key(name),team_key(name)),tid) for tid,name in conn.execute("""
        select t.id,t.name from football.season_teams st join football.teams t on t.id=st.team_id
        where st.season_id=%s""",(season,)))
    identities=unique_index(((name_key(name),str(born)),ident) for name,born,ident in conn.execute("""
        select name,born_on,substr(slug,6) from football.players where born_on is not null and slug like 'core-%'"""))
    output=[]
    for country,players in rosters.items():
        team=teams.get(country)
        if not team:
            continue
        for name,born,position,number,club in players:
            natural=hashlib.sha256(f'{name_key(name)}:{born}'.encode()).hexdigest()[:24]
            output.append(dict(season=season,team=team,ident=identities.get((name_key(name),born),'wc-'+natural),
                external='wiki-'+natural,name=name,born=born,nationality=NATION[country],position=position,
                shirt=number,club=club,citation=citation))
    return output


def main():
    import json
    from football_api_diagnostics import ROOT
    from football_core import stage_rosters, stage_tournament_matches
    from football_history import SNAPSHOTS, download
    from football_ingest import read_secret
    from football_ingestion.database import check_storage, connect, verify_foundation

    pages={key:wiki_records(*details) for key,details in PAGES.items()}
    revision=SNAPSHOTS['worldcup.json']
    with download('worldcup.json',revision) as archive:
        full=json.loads(archive.read(f'worldcup.json-{revision}/2022/worldcup-full.json'))['matches']
    with connect(read_secret('DATABASE_URL'),6543) as conn,conn.transaction():
        verify_foundation(conn,ROOT,required=('20261202000700',))
        conn.execute("set local lock_timeout='5s'")
        conn.execute('select pg_advisory_xact_lock(19110629,310100)')
        check_storage(conn)
        conn.execute("""insert into football.data_sources(code,name,homepage,license_notes)
            values('wikipedia-squads','Wikipedia contributors','https://en.wikipedia.org',
                   'Adapted tournament roster facts, CC BY-SA 4.0; exact article revisions accompany the squads.')
            on conflict(code) do nothing""")
        for key,(rosters,url) in pages.items():
            rows=historical_records(conn,key,rosters,url)
            if len({row['team'] for row in rows})!=len(rosters):
                raise ValueError(f'Tournament team mapping incomplete for {key}')
            print(key,stage_rosters(conn,rows,[],'wikipedia-squads',url))
            if key==('wc',2022):
                by_country={row['nationality']:row['team'] for row in rows}
                def resolve(name):
                    normalized=team_key(name)
                    return by_country.get(NATION.get(ALIASES.get(normalized,normalized)))
                reference=f'https://github.com/openfootball/worldcup.json/tree/{revision}/2022'
                stats,lineups,events=stage_tournament_matches(conn,rows[0]['season'],rows,full,resolve,reference,include_goals=True)
                print('WC 2022 details',stage_rosters(conn,[],stats,'openfootball',reference,lineups,events))
        print('Database bytes',check_storage(conn))


if __name__=='__main__':
    main()
