"""Check the next batch of active player identities, most recent seasons first."""
import json
from itertools import batched
from urllib.error import HTTPError

from football_core import source_update, finished
from football_ingest import read_secret
from football_ingestion.database import check_storage, connect
from football_player_media import MediaBackoff, fetch_commons, store_images, wikidata_portraits


def run(conn, limit=140):
    check_storage(conn)
    resource = 'scheduler/commons/portraits'
    row = conn.execute("""select upstream_reference from football.data_updates where resource=%s and status='succeeded'
                          order by id desc limit 1""",(resource,)).fetchone()
    year,player = json.loads(row[0]) if row else (10000,0)
    candidates = conn.execute("""with active as (
        select player_id,max(start_year) latest from football_api.squads group by player_id
      ) select e.external_id,p.id,a.latest from active a join football_api.players p on p.id=a.player_id
      join football.external_ids e on e.player_id=p.id and e.entity_type='player'
      join football.data_sources d on d.id=e.source_id
      where d.code='openfootballbase' and e.external_id ~ '^Q[1-9][0-9]*$' and p.image_url is null
        and (a.latest<%s or (a.latest=%s and p.id>%s))
      order by a.latest desc,p.id limit %s""",(year,year,player,limit)).fetchall()
    try:
        images = wikidata_portraits(candidates,strict=True)
        metadata = {}
        for titles in batched(list(dict.fromkeys(image[2] for image in images)),35):
            metadata.update(fetch_commons(titles))
    except (MediaBackoff,HTTPError) as exc:
        if isinstance(exc,HTTPError) and exc.code not in (429,503):
            raise
        print(f'::warning::Portrait refresh deferred ({exc}). The next run resumes from the same identity.')
        return
    cursor = (candidates[-1][2],candidates[-1][1]) if len(candidates)==limit else (10000,0)
    with conn.transaction():
        check_storage(conn)
        store_images(conn,images,metadata)
        _,update = source_update(conn,'openfootballbase',resource,json.dumps(cursor))
        finished(conn,update)
        check_storage(conn)
    print('Player identities checked',len(candidates),'P18 candidates',len(images))


if __name__=='__main__':
    with connect(read_secret('DATABASE_URL'),6543) as conn:
        run(conn)
