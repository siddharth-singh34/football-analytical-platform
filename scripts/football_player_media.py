"""Enrich known entities from the pinned club archive and licensed Commons metadata."""
import argparse
from collections import defaultdict
from contextlib import closing
import hashlib
from itertools import batched
import json
from pathlib import Path
import re
import tarfile
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlencode, urlsplit, urlunsplit
from urllib.request import Request, build_opener

from psycopg.types.json import Jsonb

from football_api_diagnostics import ROOT, NoRedirect
from football_core import CLUB_CODES, CLUB_SHA, POSITIONS, birthday, team_key, unique_index
from football_historical_squads import USER_AGENT
from football_ingest import read_secret
from football_ingestion.database import check_storage, connect, verify_foundation

COMMONS = 'https://commons.wikimedia.org/w/api.php'
WIKIDATA = 'https://www.wikidata.org/w/api.php'
ARCHIVE_CITATION = 'https://github.com/florentfougeres/OpenFootballBase-Data/releases/tag/data-1.38.0'
OPENFOOTBALL = 'https://github.com/openfootball/players'
IMAGE_HOSTS = {'upload.wikimedia.org','thumb.wikimedia.org'}

class MediaBackoff(Exception):
    """The upstream requested a later attempt. Keep the existing cursor."""


def file_title(page):
    if not page:
        return None
    parsed=urlsplit(page)
    path=unquote(parsed.path)
    for prefix in ('/wiki/File:', '/wiki/Special:FilePath/'):
        if parsed.netloc in {'commons.wikimedia.org','en.wikipedia.org'} and path.startswith(prefix):
            return 'File:'+path[len(prefix):].replace('_',' ')
    if parsed.netloc in IMAGE_HOSTS and path.startswith('/wikipedia/commons/'):
        parts=path.split('/')
        return 'File:'+parts[-(2 if '/thumb/' in path else 1)].replace('_',' ')
    return None


def plain(value):
    from bs4 import BeautifulSoup
    return BeautifulSoup(value or '', 'html.parser').get_text(' ',strip=True)[:500] or None


def licensed_media(info):
    meta=info.get('extmetadata') or {}
    def value(key):
        return (meta.get(key) or {}).get('value','')
    name=value('LicenseShortName')
    license_url=value('LicenseUrl').rstrip('/')
    if license_url.startswith('//'):
        license_url='https:'+license_url
    accepted=re.fullmatch(r'https://creativecommons\.org/(?:licenses/by(?:-sa)?/(?:2\.0|2\.5|3\.0|4\.0)(?:/[a-z]{2})?|publicdomain/(?:zero|mark)/1\.0)',license_url)
    if not license_url and name=='Public domain':
        license_url='https://creativecommons.org/publicdomain/mark/1.0'
        accepted=True
    # Portrait personality rights are respected by factual editorial use only.
    # Exclude any additional restriction, including trademark-only cases.
    if not accepted or value('Restrictions').strip().lower() not in {'','personality'}:
        return None
    if info.get('mime') not in {'image/jpeg','image/png','image/webp','image/svg+xml'}:
        return None
    image=urlsplit(info.get('thumburl') or '')
    page=urlsplit(info.get('descriptionurl') or '')
    if image.scheme!='https' or image.netloc not in IMAGE_HOSTS or not image.path.startswith('/wikipedia/commons/'):
        return None
    if page.scheme!='https' or page.netloc!='commons.wikimedia.org' or not page.path.startswith('/wiki/File:'):
        return None
    artist=plain(value('Artist'))
    if '/licenses/' in license_url and (not artist or artist.lower()=='unknown'):
        return None
    return dict(image=urlunsplit((image.scheme,image.netloc,image.path,'','')),
                page=urlunsplit((page.scheme,page.netloc,page.path,'','')),
                license=name,license_url=license_url,artist=artist)


def fetch_commons(titles):
    if any('|' in title or len(title)>480 for title in titles):
        raise ValueError('Invalid file title')
    query=urlencode(dict(action='query', format='json',formatversion=2,redirects=1,
        prop='imageinfo', iiprop='url|mime|extmetadata', iiurlwidth=250, maxlag=5,
        iiextmetadatafilter='LicenseShortName|LicenseUrl|Artist|Restrictions',titles='|'.join(titles)))
    request=Request(COMMONS+'?'+query,headers={'User-Agent':USER_AGENT})
    for attempt in range(3):
        try:
            with build_opener(NoRedirect()).open(request,timeout=18) as response:
                payload=json.loads(response.read(2_000_000))
            if payload.get('error',{}).get('code')=='maxlag':
                time.sleep(5+5*attempt)
                continue
            data=payload['query']
            normalized={r['from']:r['to'] for r in data.get('normalized',[])+data.get('redirects',[])}
            pages={p['title']:p for p in data['pages']}
            output={}
            for title in titles:
                key=title
                seen=set()
                while key in normalized and key not in seen:
                    seen.add(key)
                    key=normalized[key]
                page=pages.get(key,{})
                rows=page.get('imageinfo') or []
                output[title]=licensed_media(rows[0]) if rows and page.get('imagerepository')=='local' else None
            return output
        except HTTPError as e:
            if e.code not in {429,500,502,503,504} or attempt==2:
                raise
            header=e.headers.get('Retry-After','')
            time.sleep(min(60,max(5,int(header) if header.isdecimal() else 5+5*attempt)))
        except (URLError, TimeoutError, ConnectionResetError):
            if attempt==2:
                raise
            time.sleep(5+5*attempt)
    raise MediaBackoff('Commons maxlag')


def archive_data(path):
    import duckdb
    if path.stat().st_size>60_000_000:
        raise ValueError('Archive exceeds size cap')
    with path.open('rb') as stream:
        if hashlib.file_digest(stream,'sha256').hexdigest()!=CLUB_SHA:
            raise ValueError('Archive digest does not match the pinned release')
    with tarfile.open(path) as archive,tempfile.TemporaryDirectory() as folder,closing(duckdb.connect()) as db:
        paths=defaultdict(list)
        for entry in archive:
            category,_,filename=entry.name.partition('/')
            allowed=category in {'player_profile','player_openfootball','birth','club','competition','entity_wiki'} or (
                category=='squad' and re.match(r'202[0-6]-',filename))
            if not allowed or not entry.isfile() or entry.size>30_000_000 or not re.fullmatch(r'[\w.\-]+\.parquet',filename):
                continue
            target=Path(folder)/filename
            with archive.extractfile(entry) as raw:
                target.write_bytes(raw.read())
            paths[category].append(str(target))
        def rows(group,cols,predicate=''):
            table=db.read_parquet(paths[group])
            return (table.filter(predicate) if predicate else table).project(cols).fetchall()
        profiles=rows('player_profile','player_qid,height_cm,photo_page,death_date','player_qid is not null')
        heights={qid:n for qid,n in rows('player_openfootball','player_qid,height_cm') if n}
        births={qid:birthday(day) for qid,day in rows('birth','player_qid,birth_date','precision=11')}
        articles={qid:title for qid,title in rows('entity_wiki','qid,title',"lang='en'")}
        squads=rows('squad','season,competition,club,player,player_qid,position,nat_flag','player_qid is not null')
        clubs={title:(en,local,logo) for title,en,local,logo in rows('club','wikipedia_title,name_en,name_local,logo_commons_url','has_squads')}
        competitions=dict(rows('competition','code,logo_url'))
    return profiles,heights,births,articles,squads,clubs,competitions


def prepare(conn, dataset):
    from urllib.parse import quote
    profiles,heights,births,articles,squads,clubs,competitions=dataset
    mapped=dict(conn.execute("""select e.external_id,e.player_id from football.external_ids e
        join football.data_sources d on d.id=e.source_id
        where d.code='openfootballbase' and e.entity_type='player'"""))
    if len(mapped)<1000:
        raise ValueError('Expected mapped player identities from core ingestion')
    # Match and rank exact-QID candidates by the latest actual stored club season.
    priority=dict(conn.execute("""select player_id,max(s.start_year) from football.player_squads ps
        join football.seasons s on s.id=ps.season_id group by player_id"""))
    roster_fields=defaultdict(lambda: defaultdict(set))
    for season,code,_club,_player,qid,pos,nation in squads:
        if qid not in mapped or code not in CLUB_CODES:
            continue
        yr=int(season[:4])
        if pos and pos.lower() in POSITIONS:
            roster_fields[(qid,'position')][yr].add(pos.lower())
        if nation and re.fullmatch(r'[a-z]{2}(?:-[a-z]{3})?',nation):
            roster_fields[(qid,'nationality')][yr].add(nation.upper())
    def latest(qid,field):
        years=roster_fields.get((qid,field),{})
        values=years[max(years)] if years else set()
        return next(iter(values)) if len(values)==1 else None
    facts={}
    images=[]
    for qid,height,page,death in profiles:
        if qid not in mapped:
            continue
        player=mapped[qid]
        via='OpenFootball CC0' if not height and heights.get(qid) else 'Wikipedia infobox'
        h=height or heights.get(qid)
        article=articles.get(qid)
        citation=OPENFOOTBALL if via=='OpenFootball CC0' else ('https://en.wikipedia.org/wiki/'+quote(article.replace(' ','_')) if article else ARCHIVE_CITATION)
        facts[player]=dict(id=player,born=births.get(qid),height=h if h and 140<=h<=220 else None,
                           height_source=via,height_url=citation,position=latest(qid,'position'),
                           nationality=latest(qid,'nationality'))
        title=file_title(page) if not death else None
        if title:
            images.append(('player_id',player,title,priority.get(player,0)))
    season_teams=list(conn.execute("""select c.slug,s.start_year,t.id,t.name from football.season_teams st
        join football.teams t on t.id=st.team_id join football.seasons s on s.id=st.season_id
        join football.competitions c on c.id=s.competition_id"""))
    teams=unique_index(((slug,year,team_key(name)),tid) for slug,year,tid,name in season_teams)
    placements={(CLUB_CODES[code],int(yr[:4]),title) for yr,code,title,*_ in squads if code in CLUB_CODES}
    badges=defaultdict(set)
    for slug,year,club in placements:
        en,local,logo=clubs.get(club,(None,None,None))
        title=file_title(logo)
        choice={teams[(slug,year,team_key(label))] for label in (club,en,local) if (slug,year,team_key(label)) in teams}
        if title and len(choice)==1:
            badges[choice.pop()].add(title)
    images.extend(('team_id',team,next(iter(titles)),2027) for team,titles in badges.items() if len(titles)==1)
    codes=defaultdict(set)
    for code,url in competitions.items():
        slug=CLUB_CODES.get(code)
        if slug and file_title(url):
            codes[slug].add(file_title(url))
    for cid,slug in conn.execute('select id,slug from football.competitions'):
        if len(codes[slug])==1:
            images.append(('competition_id',cid,next(iter(codes[slug])),2027))
    return list(facts.values()),images


def update_facts(conn,facts):
    return conn.execute("""update football.players p set
      born_on=coalesce(p.born_on,r.born), nationality_code=coalesce(p.nationality_code,r.nationality),
      primary_position=coalesce(p.primary_position,r.position),
      height_cm=coalesce(p.height_cm,r.height),
      height_source=case when p.height_cm is null and r.height is not null then r.height_source else p.height_source end,
      height_url=case when p.height_cm is null and r.height is not null then r.height_url else p.height_url end
      from jsonb_to_recordset(%s) r(id bigint,born date,nationality text,position text,height smallint,height_source text,height_url text)
      where p.id=r.id and (p.born_on is null and r.born is not null or p.nationality_code is null and r.nationality is not null
              or p.primary_position is null and r.position is not null or p.height_cm is null and r.height is not null)""",(Jsonb(facts),)).rowcount


def store_images(conn,images,cache):
    records=defaultdict(list)
    for key,ident,title,_ in images:
        if cache.get(title):
            records[key].append({'id':ident,**cache[title]})
    for key in ('player_id','team_id','competition_id'):
        if not records[key]:
            continue
        rows=list({r['id']:r for r in records[key]}.values())
        changed=conn.execute(f"""insert into football.entity_media({key},image_url,file_page,license_name,license_url,artist)
            select id,image,page,license,license_url,artist from jsonb_to_recordset(%s)
            r(id bigint,image text,page text,license text,license_url text,artist text)
            on conflict({key}) do nothing""",(Jsonb(rows),)).rowcount
        print(key,'licensed',len(rows),'inserted',changed,flush=True)


def wikidata_players(conn, limit):
    return conn.execute("""
      select e.external_id,p.id,max(s.start_year)
      from football.external_ids e join football.players p on p.id=e.player_id
      join football.data_sources d on d.id=e.source_id
      join football.player_squads ps on ps.player_id=p.id join football.seasons s on s.id=ps.season_id
      where d.code='openfootballbase' and e.external_id ~ '^Q[1-9][0-9]*$'
        and not exists(select from football.entity_media m where m.player_id=p.id)
      group by e.external_id,p.id order by max(s.start_year) desc,p.id limit %s
      """,(limit,)).fetchall()


def wikidata_portraits(players, strict=False):
    """Use the structured P18 claim only as a candidate for Commons verification."""
    output=[]
    for batch in batched(players,35):
        query=urlencode(dict(action='wbgetentities',format='json',props='claims',maxlag=5,
                             ids='|'.join(p[0] for p in batch)))
        request=Request(WIKIDATA+'?'+query,headers={'User-Agent':USER_AGENT})
        try:
            for attempt in range(3):
                with build_opener(NoRedirect()).open(request,timeout=18) as response:
                    raw=response.read(8_000_001)
                    retry=response.headers.get('Retry-After','')
                if len(raw)>8_000_000:
                    raise ValueError('Wikidata batch exceeds its size cap')
                payload=json.loads(raw)
                error=payload.get('error',{}).get('code')
                if error!='maxlag':
                    break
                if attempt<2:
                    if retry.isdecimal() and int(retry)>60:
                        break
                    time.sleep(max(5*(2**attempt),int(retry) if retry.isdecimal() else 0))
        except (HTTPError, URLError, TimeoutError, ConnectionResetError) as e:
            if strict:
                raise
            print('Wikidata paused:',type(e).__name__,getattr(e,'code',None),flush=True)
            break
        if error:
            if strict:
                if error in {'maxlag','ratelimited','readonly'}:
                    raise MediaBackoff('Wikidata ' + error)
                raise ValueError('Wikidata rejected the query: ' + str(error)[:80])
            print('Wikidata paused:',error,flush=True)
            break
        for qid,pid,year in batch:
            entity=payload.get('entities',{}).get(qid,{})
            if entity.get('id')!=qid:
                continue
            claims=entity.get('claims',{}).get('P18',[])
            ordered=sorted((c for c in claims if c.get('rank')!='deprecated'),key=lambda c:c.get('rank')!='preferred')
            for claim in ordered:
                value=claim.get('mainsnak',{}).get('datavalue',{}).get('value')
                if isinstance(value,str) and value and len(value)<=480 and not any(c in value for c in '|\n\r'):
                    output.append(('player_id',pid,'File:'+value.replace('_',' '),year))
                    break
        time.sleep(1)
    return output


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive',type=Path,required=True)
    parser.add_argument('--cache',type=Path,required=True,help='Local Commons metadata checkpoint outside Git')
    parser.add_argument('--max-requests',type=int,default=160)
    parser.add_argument('--wikidata-limit',type=int,default=0,help='Check exact Wikidata IDs that are missing a verified photo')
    parser.add_argument('--store-only',action='store_true',help='Store previously checked images without new requests')
    args=parser.parse_args()
    if not 1<=args.max_requests<=250:
        parser.error('Set a request cap between 1 and 250')
    if not 0<=args.wikidata_limit<=500:
        parser.error('Limit additional Wikidata candidates to at most 500')
    dataset=archive_data(args.archive)
    url=read_secret('DATABASE_URL')
    with connect(url,6543) as conn,conn.transaction():
        verify_foundation(conn,ROOT,required=('20261202000800',))
        check_storage(conn)
        facts,images=prepare(conn,dataset)
        players=wikidata_players(conn,args.wikidata_limit) if args.wikidata_limit else []
        print('Profiles enriched',update_facts(conn,facts),'media candidates',len(images),flush=True)
    if players and not args.store_only:
        found=wikidata_portraits(players)
        # The archive remains the preferred licensed photo when both sources match.
        images=found+images
        print('Wikidata candidates mapped',len(found),'/',len(players),flush=True)
    cache=json.loads(args.cache.read_text(encoding='utf-8')) if args.cache.is_file() else {}
    titles=list(dict.fromkeys(title for _,_,title,_ in sorted(images,key=lambda r:(-r[3],r[1])) if title not in cache
                             and len(title)<=480 and not any(c in title for c in '|\n\r')))
    try:
        for index,batch in enumerate(batched([] if args.store_only else titles,40)):
            if index>=args.max_requests:
                break
            cache.update(fetch_commons(batch))
            checkpoint=args.cache.with_suffix('.tmp')
            checkpoint.write_text(json.dumps(cache,ensure_ascii=False),encoding='utf-8')
            checkpoint.replace(args.cache)
            if (index+1)%20==0:
                print('Commons batches finished',index+1,flush=True)
            time.sleep(0.8)
    except (HTTPError, URLError, TimeoutError, ConnectionResetError) as e:
        print('Commons paused after a network failure:',type(e).__name__,getattr(e,'code',None),flush=True)
    finally:
        with connect(url,6543) as conn,conn.transaction():
            check_storage(conn)
            store_images(conn,images,cache)
            print('Database bytes',check_storage(conn),flush=True)


if __name__=='__main__':
    main()
