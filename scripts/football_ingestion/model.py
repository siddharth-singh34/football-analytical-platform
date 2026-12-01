"""Source-neutral fixture and player identity normalization."""

from dataclasses import dataclass
from datetime import date, datetime
from hashlib import sha256


def identity(*parts):
    return sha256('\0'.join(str(part) for part in parts).encode()).hexdigest()[:32]


def required(value):
    if value is None or isinstance(value, bool) or not isinstance(value, (str, int)):
        raise ValueError('Missing identity')
    result = str(value).strip()
    if not result or len(result) > 240 or any(ord(c) < 32 for c in result):
        raise ValueError('Invalid identity')
    return result


def score(value):
    if value is None:
        return None
    if type(value) is not int or not 0 <= value <= 32767:
        raise ValueError('Invalid score')
    return value


def timestamp(value):
    if not value:
        return None
    result = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if result.utcoffset() is None:
        return None
    return result


@dataclass(frozen=True)
class Team:
    key: str
    name: str


@dataclass(frozen=True)
class Player:
    key: str
    name: str
    team_key: str
    starting: bool | None = None


@dataclass(frozen=True)
class Fixture:
    key: str
    home: Team
    away: Team
    day: date | None
    kickoff: datetime | None
    status: str
    home_goals: int | None
    away_goals: int | None
    round_label: str | None = None
    players: tuple[Player, ...] = ()

    def __post_init__(self):
        if self.home.key == self.away.key:
            raise ValueError('Fixture has the same team on both sides')
        if any(p.team_key not in (self.home.key, self.away.key) for p in self.players):
            raise ValueError('Player belongs to a nonparticipant')
        for value in (self.home_goals, self.away_goals):
            score(value)


def unique_fixtures(rows):
    fixtures = {}
    for row in rows:
        if row.key in fixtures and fixtures[row.key] != row:
            raise ValueError('Conflicting source fixture identifiers')
        fixtures[row.key] = row
    return sorted(fixtures.values(), key=lambda row: (row.day or date.max, row.key))
