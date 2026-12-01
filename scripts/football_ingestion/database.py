"""Private PostgreSQL writer for the existing football schema."""

import hashlib
import json
import os
import re
from collections import Counter
from pathlib import Path

from .model import identity

WARN_BYTES = 350_000_000
STOP_BYTES = 450_000_000


class ImportErrorSafe(Exception):
    pass


def connect(url, port=None):
    import psycopg
    from psycopg.conninfo import conninfo_to_dict

    options = conninfo_to_dict(url)
    if not re.fullmatch(r'[a-z0-9-]+\.pooler\.supabase\.com', options.get('host', '')):
        raise ImportErrorSafe('Expected a Supabase pooler hostname')
    ca = os.environ.get('FOOTBALL_SUPABASE_CA')
    if not ca or not Path(ca).is_file():
        raise ImportErrorSafe('Set FOOTBALL_SUPABASE_CA to the Supabase root certificate file')
    return psycopg.connect(
        **{key: options[key] for key in ('host', 'dbname', 'user', 'password')},
        port=port or int(options.get('port', 5432)), sslmode='verify-full', sslrootcert=ca,
        gssencmode='disable', connect_timeout=15, prepare_threshold=None, autocommit=True,
    )


def verify_foundation(conn, root, required=()):
    files = sorted((root / 'supabase/migrations').glob('*.sql'))
    expected = {file.stem.split('_', 1)[0]: hashlib.sha256(file.read_bytes()).hexdigest() for file in files}
    actual = dict(conn.execute('select version, sha256 from football.schema_migrations'))
    tables, secured = conn.execute("""
        select count(*), count(*) filter (where relrowsecurity and relforcerowsecurity)
        from pg_class where relnamespace='football'::regnamespace and relkind='r'
    """).fetchone()
    baseline = {'20261201000100','20261201000200','20261201000300','20261201000400','20261202000100'}
    if (not conn.pgconn.ssl_in_use or not (baseline | set(required)).issubset(actual)
            or any(expected.get(version) != checksum for version, checksum in actual.items())
            or tables < 25 or tables != secured):
        raise ImportErrorSafe('DB foundation, verified TLS or migration checksums do not match')
    return tables


def storage_bytes(conn):
    return conn.execute('select pg_database_size(current_database())').fetchone()[0]


def check_storage(conn):
    size = storage_bytes(conn)
    if size >= STOP_BYTES:
        raise ImportErrorSafe('Database reached 450 MB; import paused')
    if size >= WARN_BYTES:
        print('Storage warning: database is at or above 350 MB.', flush=True)
    return size


class Writer:
    columns = {'competition': 'competition_id', 'season': 'season_id', 'team': 'team_id',
               'player': 'player_id', 'match': 'match_id'}

    def __init__(self, conn, source, update, provider):
        self.conn = conn
        self.source = source
        self.update = update
        self.provider = provider
        self.new = Counter()
        self.entities = {}

    def insert(self, table, query, values):
        row = self.conn.execute(query, values).fetchone()
        if row:
            self.new[table] += 1
            return row[0]
        return None

    def mapped(self, kind, key):
        column = self.columns[kind]
        row = self.conn.execute(f'''
            select {column} from football.external_ids
            where source_id=%s and entity_type=%s and external_id=%s
        ''', (self.source, kind, key)).fetchone()
        return row[0] if row else None

    def map(self, kind, key, entity_id):
        column = self.columns[kind]
        self.insert('external_ids', f'''
            insert into football.external_ids (source_id, update_id, entity_type, external_id, {column})
            values (%s,%s,%s,%s,%s) on conflict (source_id,entity_type,external_id) do nothing returning id
        ''', (self.source, self.update, kind, key, entity_id))
        if self.mapped(kind, key) != entity_id:
            raise ImportErrorSafe('Conflicting external ID mapping; import rolled back')

    def competition_season(self, code, name, year, batch):
        slug = code.lower()
        params = (slug, name, 'cup' if code in {'CL','WC','EC'} else 'league', self.source, self.update)
        comp = self.insert('competitions', '''
            insert into football.competitions (slug,name,competition_type,source_id,update_id)
            values (%s,%s,%s,%s,%s) on conflict (slug) do nothing returning id
        ''', params) or self.conn.execute('select id from football.competitions where slug=%s', (slug,)).fetchone()[0]
        self.map('competition', batch.league_id, comp)
        season = self.insert('seasons', '''
            insert into football.seasons (competition_id,season_key,start_year,source_id,update_id)
            values (%s,%s,%s,%s,%s) on conflict (competition_id,season_key) do nothing returning id
        ''', (comp, str(year), year, self.source, self.update)) or self.conn.execute(
            'select id from football.seasons where competition_id=%s and season_key=%s', (comp, str(year))).fetchone()[0]
        self.map('season', batch.season_id, season)
        return season

    def entity(self, kind, key, name):
        cache_key = (kind, key)
        if cache_key in self.entities:
            return self.entities[cache_key]
        table = {'team': 'teams', 'player': 'players'}[kind]
        record = self.mapped(kind, key)
        if record is None:
            slug = f'{self.provider}-{identity(kind, key)[:24]}'
            record = self.insert(table, f'''
                insert into football.{table} (slug,name,source_id,update_id) values (%s,%s,%s,%s)
                on conflict (slug) do nothing returning id
            ''', (slug, name, self.source, self.update)) or self.conn.execute(
                f'select id from football.{table} where slug=%s and source_id=%s', (slug, self.source)).fetchone()[0]
            self.map(kind, key, record)
        self.entities[cache_key] = record
        return record

    def fixture(self, season, season_external, row):
        home = self.entity('team', row.home.key, row.home.name)
        away = self.entity('team', row.away.key, row.away.name)
        for side in (home, away):
            self.insert('season_teams', '''
                insert into football.season_teams (season_id,team_id,source_id,update_id)
                values (%s,%s,%s,%s) on conflict (season_id,team_id) do nothing returning team_id
            ''', (season, side, self.source, self.update))
        external_key = f'{season_external}:{row.key}' if self.provider == 'openfootball' else row.key
        match = self.mapped('match', external_key)
        if match is None and row.kickoff is not None:
            matches = self.conn.execute('''
                select m.id from football.matches m
                join football.match_teams h on h.match_id=m.id and h.side='home'
                join football.match_teams a on a.match_id=m.id and a.side='away'
                where m.season_id=%s and m.kickoff_at=%s and h.team_id=%s and a.team_id=%s
                limit 2
            ''', (season, row.kickoff, home, away)).fetchall()
            if len(matches) > 1:
                raise ImportErrorSafe('Ambiguous canonical match; import rolled back')
            if matches:
                match = matches[0][0]
        if match is None:
            match_key = f'{self.provider}:{identity(external_key)}'
            match = self.insert('matches', '''
                insert into football.matches (season_id,match_key,kickoff_at,status,round_label,source_id,update_id)
                values (%s,%s,%s,%s,%s,%s,%s) on conflict (season_id,match_key) do nothing returning id
            ''', (season, match_key, row.kickoff, row.status, row.round_label, self.source, self.update)) or self.conn.execute(
                'select id from football.matches where season_id=%s and match_key=%s', (season, match_key)).fetchone()[0]
        if self.conn.execute('select season_id from football.matches where id=%s', (match,)).fetchone()[0] != season:
            raise ImportErrorSafe('External match ID points to a different season')
        self.map('match', external_key, match)
        self.conn.execute('''
            update football.matches set kickoff_at=coalesce(%s,kickoff_at),
                status=case when status='finished' and %s in ('scheduled','unknown') then status else %s end,
                round_label=coalesce(%s,round_label), update_id=%s where id=%s and source_id=%s
        ''', (row.kickoff, row.status, row.status, row.round_label, self.update, match, self.source))
        for team_id, side, goals in ((home, 'home', row.home_goals), (away, 'away', row.away_goals)):
            self.insert('match_teams', '''
                insert into football.match_teams (match_id,team_id,side,goals,source_id,update_id)
                values (%s,%s,%s,%s,%s,%s) on conflict (match_id,team_id) do nothing returning team_id
            ''', (match, team_id, side, goals, self.source, self.update))
            if goals is not None:
                self.conn.execute('''
                    update football.match_teams set goals=%s,update_id=%s
                    where match_id=%s and team_id=%s and side=%s and source_id=%s and goals is distinct from %s
                ''', (goals, self.update, match, team_id, side, self.source, goals))
        sides = {row.home.key: home, row.away.key: away}
        for player in row.players:
            player_id = self.entity('player', player.key, player.name)
            if player.starting is not None:
                self.insert('match_lineups', '''
                    insert into football.match_lineups (match_id,team_id,player_id,source_id,update_id,starting)
                    values (%s,%s,%s,%s,%s,%s)
                    on conflict (match_id,team_id,player_id,source_id) do nothing returning player_id
                ''', (match, sides[player.team_key], player_id, self.source, self.update, player.starting))
                self.conn.execute('''
                    update football.match_lineups set starting=%s,update_id=%s
                    where match_id=%s and team_id=%s and player_id=%s and source_id=%s and starting is distinct from %s
                ''', (player.starting, self.update, match, sides[player.team_key], player_id, self.source, player.starting))


def resume_offset(checkpoint, digest):
    if not checkpoint:
        return 0
    saved = json.loads(checkpoint)
    return int(saved['next']) if saved.get('digest') == digest else 0


def import_batch(conn, provider, entry, code, name, year, batch, fixtures, limit, since, resume):
    if not entry.persistent:
        raise ImportErrorSafe('Provider is disabled for persistent imports')
    resource = f'fixtures/{code}/{year}/{since or "all"}'
    digest = identity(batch.reference, *(row.key for row in fixtures))
    with conn.transaction():
        conn.execute("set local lock_timeout='10s'")
        conn.execute('select pg_advisory_xact_lock(19110629,310100)')
        before = check_storage(conn)
        source = conn.execute('''
            insert into football.data_sources(code,name,homepage,license_notes) values (%s,%s,%s,%s)
            on conflict (code) do update set license_notes=excluded.license_notes returning id
        ''', (provider, entry.name, entry.terms, entry.license_notes)).fetchone()[0]
        previous = conn.execute('''
            select upstream_reference from football.data_updates
            where source_id=%s and resource=%s and status in ('succeeded','partial')
            order by id desc limit 1
        ''', (source, resource)).fetchone()
        saved_offset = resume_offset(previous[0] if previous else None, digest)
        offset = saved_offset if resume else 0
        selected = fixtures[offset:offset+limit]
        if not selected:
            return {}, 0, before, before, offset
        next_offset = max(saved_offset, offset + len(selected))
        reference = json.dumps({'url':batch.reference, 'digest':digest, 'next':next_offset}, separators=(',',':'))
        update = conn.execute('''
            insert into football.data_updates(source_id,resource,upstream_reference,status)
            values (%s,%s,%s,'running') returning id
        ''', (source, resource, reference)).fetchone()[0]
        writer = Writer(conn, source, update, provider)
        season = writer.competition_season(code, name, year, batch)
        if provider in {'openfootball', 'openligadb'} and not any(row.players for row in selected):
            from .bulk_open import write_fixture_batch, upsert_team_totals
            write_fixture_batch(writer, season, batch.season_id, selected)
            if code not in {'CL', 'WC', 'EC'}:
                writer.new['team_season_statistics_changed'] += upsert_team_totals(conn, season, source, update)
        else:
            for row in selected:
                writer.fixture(season, batch.season_id, row)
        after = check_storage(conn)
        status = 'succeeded' if next_offset >= len(fixtures) else 'partial'
        conn.execute('update football.data_updates set status=%s,finished_at=clock_timestamp() where id=%s',
                     (status, update))
        return dict(writer.new), len(selected), before, after, next_offset
