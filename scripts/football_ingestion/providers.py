"""Bounded provider adapters. The licence gate is checked before writes or fetches."""

import json
from dataclasses import dataclass
from datetime import date, datetime
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener
from zoneinfo import ZoneInfo

from football_api_diagnostics import NoRedirect, Probe, TARGETS, object_at
from .model import Fixture, Player, Team, identity, required, score, timestamp

TARGETS_BY_CODE = {code: (name, league) for name, code, league in TARGETS}
GITHUB = 'https://raw.githubusercontent.com'
OPENFOOTBALL = '/openfootball/football.json/master/'
STATSBOMB = '/hudl/open-data/master/data/'
OPEN_LEAGUES = {
    'PL': ('en.1', 'Europe/London'), 'ELC': ('en.2', 'Europe/London'),
    'PD': ('es.1', 'Europe/Madrid'), 'BL1': ('de.1', 'Europe/Berlin'),
    'SA': ('it.1', 'Europe/Rome'), 'FL1': ('fr.1', 'Europe/Paris'),
    'DED': ('nl.1', 'Europe/Amsterdam'), 'PPL': ('pt.1', 'Europe/Lisbon'),
}
OPENLIGA_LEAGUES = {'BL1': 'bl1'}
STATSBOMB_NAMES = {
    'PL': ('Premier League',), 'PD': ('La Liga',), 'BL1': ('1. Bundesliga', 'Bundesliga'),
    'SA': ('Serie A',), 'FL1': ('Ligue 1',), 'CL': ('Champions League',),
    'WC': ('FIFA World Cup', 'World Cup'), 'EC': ('UEFA Euro', 'European Championship'),
    'ELC': ('Championship',), 'DED': ('Eredivisie',), 'PPL': ('Primeira Liga',),
    'BSA': ('Brazilian Serie A', 'Campeonato Brasileiro Serie A'),
}


class ProviderError(Exception):
    pass


@dataclass(frozen=True)
class Batch:
    league_id: str
    season_id: str
    reference: str
    fixtures: list[Fixture]


@dataclass(frozen=True)
class Provider:
    name: str
    terms: str
    license_notes: str
    persistent: bool
    fetch: object
    key_name: str | None = None


class PublicClient:
    def __init__(self):
        self.count = 0

    def get(self, url):
        if self.count >= 3:
            raise ProviderError('Public data request budget exhausted')
        self.count += 1
        try:
            with build_opener(NoRedirect()).open(Request(url, headers={'Accept': 'application/json'}), timeout=20) as response:
                raw = response.read(12_000_001)
            if len(raw) > 12_000_000:
                raise ProviderError('Source file exceeds the download cap')
            return json.loads(raw)
        except HTTPError as exc:
            if exc.code == 429:
                raise ProviderError('Provider rate limit reached; resume later') from None
            raise ProviderError(f'Public dataset request failed (HTTP {exc.code})') from None
        except (URLError, OSError, ValueError):
            raise ProviderError('Public dataset unavailable or invalid') from None


def team(row, key='id', name='name'):
    return Team(required(row[key]), required(row[name]))


def calendar_day(text):
    return date.fromisoformat(text[:10]) if text else None


def fetch_api(probe, path, query):
    body = probe.get('fixture batch', path, query)
    if not body:
        raise ProviderError('Provider denied the request, quota reached, or data unavailable')
    # Fixture endpoints are normally unpaginated. Fail closed for a new/changed contract.
    if (object_at(body, 'paging', 'total') or 0) > 1:
        raise ProviderError('Unexpected paginated fixture response; no partial snapshot imported')
    return body


def normalize_fd(row):
    home, away = team(row['homeTeam']), team(row['awayTeam'])
    full = object_at(row, 'score', 'fullTime') or {}
    players = tuple(Player(required(p['id']), required(p['name']), side.key, True)
                    for side, field in ((home, 'homeTeam'), (away, 'awayTeam'))
                    for p in row[field].get('lineup') or [])
    status = row.get('status', 'unknown').lower()
    status = 'scheduled' if status == 'timed' else status
    return Fixture(required(row['id']), home, away, calendar_day(row.get('utcDate')),
                   timestamp(row.get('utcDate')), status, score(full.get('home')),
                   score(full.get('away')), required(row['matchday']) if row.get('matchday') else None, players)


def football_data(code, year, key, details):
    provider_year = 2021 if (code, year) == ('EC', 2020) else year
    base = 'https://api.football-data.org/v4'
    path = f'/competitions/{code}/matches'
    probe = Probe(key, base, 'X-Auth-Token', interval=6.2, max_requests=1)
    rows = fetch_api(probe, path, {'season': provider_year}).get('matches', [])
    return Batch(code, f'{code}:{provider_year}', f'{base}{path}?season={provider_year}',
                 [normalize_fd(row) for row in rows])


def normalize_af(row):
    fixture = row['fixture']
    home, away = team(row['teams']['home']), team(row['teams']['away'])
    status = object_at(fixture, 'status', 'short') or 'unknown'
    status = {'NS': 'scheduled', 'TBD': 'scheduled', 'FT': 'finished', 'AET': 'finished',
              'PEN': 'finished', 'PST': 'postponed', 'CANC': 'cancelled'}.get(status, status.lower())
    players = tuple(Player(required(item['player']['id']), required(item['player']['name']),
                           required(lineup['team']['id']), field == 'startXI')
                    for lineup in row.get('lineups') or []
                    for field in ('startXI', 'substitutes') for item in lineup.get(field) or [])
    goals = row.get('goals') or {}
    return Fixture(required(fixture['id']), home, away, calendar_day(fixture.get('date')),
                   timestamp(fixture.get('date')), status, score(goals.get('home')),
                   score(goals.get('away')), object_at(row, 'league', 'round'), players)


def api_football(code, year, key, details):
    league = TARGETS_BY_CODE[code][1]
    base = 'https://v3.football.api-sports.io'
    probe = Probe(key, base, 'x-apisports-key', interval=6.2, max_requests=2 if details else 1)
    rows = fetch_api(probe, '/fixtures', {'league': league, 'season': year}).get('response', [])
    fixtures = [normalize_af(row) for row in rows]
    if details and fixtures and not probe.stop:
        ids = [row.key for row in fixtures if row.status == 'finished'][:10]
        if ids:
            extra = fetch_api(probe, '/fixtures', {'ids': '-'.join(ids)}).get('response', [])
            enriched = {row.key: row for row in map(normalize_af, extra)}
            fixtures = [enriched.get(row.key, row) for row in fixtures]
    return Batch(str(league), f'{league}:{year}', f'{base}/fixtures?league={league}&season={year}', fixtures)


def normalize_open(row, zone):
    home_name, away_name = required(row['team1']), required(row['team2'])
    home, away = Team(home_name, home_name), Team(away_name, away_name)
    day = calendar_day(row.get('date'))
    kickoff = None
    if day and row.get('time') and zone:
        kickoff = datetime.fromisoformat(f'{day}T{row["time"]}').replace(tzinfo=ZoneInfo(zone))
    full = object_at(row, 'score', 'ft')
    if full is not None and (not isinstance(full, list) or len(full) != 2):
        raise ValueError('Invalid final-score structure')
    goals = [score(n) for n in full] if full is not None else [None, None]
    round_label = required(row['round']) if row.get('round') else None
    return Fixture(identity(home.key, away.key, round_label or ''), home, away, day, kickoff,
                   'finished' if all(n is not None for n in goals) else 'unknown', *goals, round_label)


def openfootball(code, year, key, details):
    if code not in OPEN_LEAGUES:
        raise ProviderError('Competition is not mapped to a verified OpenFootball JSON path')
    league, zone = OPEN_LEAGUES[code]
    season = f'{year}-{(year + 1) % 100:02}'
    url = f'{GITHUB}{OPENFOOTBALL}{season}/{league}.json'
    data = PublicClient().get(url)
    return Batch(league, f'{league}:{season}', url, [normalize_open(row, zone) for row in data['matches']])


def normalize_sb(row, players=()):
    home = team(row['home_team'], 'home_team_id', 'home_team_name')
    away = team(row['away_team'], 'away_team_id', 'away_team_name')
    day = calendar_day(row.get('match_date'))
    goals = [score(row.get('home_score')), score(row.get('away_score'))]
    return Fixture(required(row['match_id']), home, away, day, None,
                   'finished' if all(n is not None for n in goals) else 'unknown',
                   *goals, object_at(row, 'competition_stage', 'name'), tuple(players))


def statsbomb(code, year, key, details):
    client = PublicClient()
    url = GITHUB + STATSBOMB
    catalogue = client.get(url + 'competitions.json')
    rows = [row for row in catalogue if row.get('competition_name') in STATSBOMB_NAMES[code]
            and str(row.get('season_name', ''))[:4] == str(year) and row.get('competition_gender') == 'male'
            and row.get('competition_youth') is not True]
    if len(rows) != 1:
        raise ProviderError('No unique StatsBomb open competition-season found')
    league, season = (int(rows[0][field]) for field in ('competition_id', 'season_id'))
    reference = f'{url}matches/{league}/{season}.json'
    fixtures = [normalize_sb(row) for row in client.get(reference)]
    if details and fixtures:
        lineup = client.get(f'{url}lineups/{fixtures[0].key}.json')
        players = [Player(required(p['player_id']), required(p['player_name']), required(group['team_id']))
                   for group in lineup for p in group['lineup']]
        fixtures[0] = replace(fixtures[0], players=tuple(players))
    return Batch(str(league), str(season), reference, fixtures)


def normalize_oldb(row):
    home, away = team(row['team1'], 'teamId', 'teamName'), team(row['team2'], 'teamId', 'teamName')
    result = next((entry for entry in row.get('matchResults') or [] if entry.get('resultTypeID') == 2), {})
    kickoff = row.get('matchDateTimeUTC')
    utc = kickoff + 'Z' if kickoff and timestamp(kickoff) is None else kickoff
    return Fixture(required(row['matchID']), home, away, calendar_day(row.get('matchDateTime') or kickoff),
                   timestamp(utc), 'finished' if row.get('matchIsFinished') else 'unknown',
                   score(result.get('pointsTeam1')), score(result.get('pointsTeam2')),
                   object_at(row, 'group', 'groupName'))


def openligadb(code, year, key, details):
    if code not in OPENLIGA_LEAGUES:
        raise ProviderError('No configured OpenLigaDB competition mapping')
    league = OPENLIGA_LEAGUES[code]
    url = f'https://api.openligadb.de/getmatchdata/{league}/{year}'
    return Batch(league, f'{league}:{year}', url, [normalize_oldb(row) for row in PublicClient().get(url)])


PROVIDERS = {
    'openfootball': Provider('OpenFootball', 'https://github.com/openfootball/football.json/blob/master/LICENSE.md', 'CC0 1.0 Universal: football.json, worldcup.json, and euro.json.', True, openfootball),
    'football-data': Provider('Football-Data.org', 'https://www.football-data.org/about', 'Attribution required; persistent storage and redistribution scope needs confirmation.', False, football_data, 'FOOTBALL_DATA_API_KEY'),
    'api-football': Provider('API-Football', 'https://www.api-football.com/terms', 'Plan access does not resolve downstream storage and redistribution rights.', False, api_football, 'API_FOOTBALL_KEY'),
    'statsbomb': Provider('StatsBomb Open Data', 'https://github.com/hudl/open-data', 'Research use and attribution documented; platform redistribution scope unresolved.', False, statsbomb),
    'openligadb': Provider('OpenLigaDB', 'https://www.openligadb.de/en/license', 'ODbL 1.0; attribution and database-level share-alike handling pending.', False, openligadb),
}
