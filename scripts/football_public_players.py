"""Recover published league statistics for transferred players missing from squad snapshots."""
import argparse
from collections import defaultdict
from pathlib import Path
import re

from psycopg.types.json import Jsonb

from football_core import CLUB_CODES, CLUB_URL, DIVISIONS, club_data, finished, source_update, team_key, unique_index
from football_ingest import read_secret
from football_ingestion.database import check_storage, connect


def extract(conn, dataset):
    squads, clubs, _, stats, citations = dataset
    placements = unique_index(((slug,year,team_key(name)),(season,team)) for slug,year,name,season,team in conn.execute("""
        select c.slug,s.start_year,t.name,s.id,t.id from football.season_teams st join football.seasons s on s.id=st.season_id
        join football.competitions c on c.id=s.competition_id join football.public_competition_scope cfg using(slug)
        join football.teams t on t.id=st.team_id where s.start_year>=cfg.first_season"""))
    # Learn club QIDs from the same season's sourced squad. A player need not
    # appear in the snapshot if their own cited league table records a spell.
    club_keys = []
    for label,code,title,*_ in squads:
        qid,en,local = clubs.get(title,(None,None,None))
        slug,year = CLUB_CODES[code],int(label[:4])
        found = {placements[key] for n in (title,en,local) if n and (key:=(slug,year,team_key(n))) in placements}
        if qid and len(found)==1:
            club_keys.append(((slug,year,qid),found.pop()))
    teams = unique_index(club_keys)
    players = dict(conn.execute("""select e.external_id,e.player_id from football.external_ids e join football.data_sources d
        on d.id=e.source_id where d.code='openfootballbase' and e.entity_type='player'"""))
    groups = defaultdict(set)
    for qid,club,label,division,apps,goals,assists in stats:
        if not label or not re.fullmatch(r'\d{4}[–/-]\d{2}',label) or int(label[-2:])!=(int(label[:4])+1)%100:
            continue
        if qid not in players or not citations.get(qid) or not apps or apps<=0:
            continue
        for slug,labels in DIVISIONS.items():
            key=(slug,int(label[:4]),club)
            if key in teams and team_key(division or '') in labels:
                season,team=teams[key]
                groups[season,team,players[qid]].add((apps,goals,assists,citations[qid]))
    return [dict(season=s,team=t,player=p,apps=a,goals=g,assists=h,citation=c)
            for (s,t,p),observations in groups.items() if len(observations)==1 for a,g,h,c in observations]


def run(conn, path):
    resource='scheduler/openfootballbase/scoped-career-v1'
    with conn.transaction():
        conn.execute('select pg_advisory_xact_lock(19110629,310100)')
        check_storage(conn)
        rows=extract(conn,club_data(path))
        source,update=source_update(conn,'openfootballbase',resource,CLUB_URL)
        changed=conn.execute("""insert into football.player_season_statistics
          (season_id,team_id,player_id,source_id,update_id,appearances,goals,assists,extra_metrics)
          select r.season,r.team,r.player,%s,%s,r.apps,r.goals,r.assists,
            jsonb_strip_nulls(jsonb_build_object('attribution_url',r.citation,'statistic_source','Published Wikipedia season statistics',
                'assists_url',case when r.assists is not null then r.citation end))
          from jsonb_to_recordset(%s) r(season bigint,team bigint,player bigint,apps smallint,goals smallint,assists smallint,citation text)
          on conflict(season_id,team_id,player_id,source_id) do nothing""",(source,update,Jsonb(rows))).rowcount
        finished(conn,update)
        check_storage(conn)
        return len(rows),changed


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive',type=Path,required=True)
    args=parser.parse_args()
    with connect(read_secret('DATABASE_URL'),6543) as conn:
        print('Verified career rows / inserted',run(conn,args.archive))
