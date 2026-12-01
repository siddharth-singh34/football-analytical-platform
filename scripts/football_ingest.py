"""Run a bounded football fixture import or validate without writing."""

import argparse
from datetime import date
import json
import os
import re

from football_api_diagnostics import ROOT, git_secret_safe
from football_ingestion.database import connect, verify_foundation, import_batch, ImportErrorSafe
from football_ingestion.model import unique_fixtures
from football_ingestion.providers import PROVIDERS, TARGETS_BY_CODE, ProviderError


def read_secret(name):
    if value := os.environ.get(name):
        return value
    for line in (ROOT / '.env.local').read_text(encoding='utf-8-sig').splitlines():
        match = re.match(r'^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$', line)
        if match and match[1] == name:
            value = match[2]
            if value.startswith(('"', "'")):
                return value.split(value[0], 2)[1]
            return re.split(r'\s+#', value, 1)[0]
    raise ImportErrorSafe(f'Missing configured setting {name}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--provider', choices=PROVIDERS, required=True)
    parser.add_argument('--competition', choices=TARGETS_BY_CODE, required=True)
    parser.add_argument('--season', type=int, required=True, help='Starting year or tournament edition year')
    parser.add_argument('--since', type=date.fromisoformat, help='Only include fixtures dated on or after this day')
    parser.add_argument('--limit', type=int, default=10, help='Records per transaction (1 to 250)')
    parser.add_argument('--port', type=int, choices=(5432,6543), help='Optional pooler port override')
    parser.add_argument('--dry-run', action='store_true', help='Fetch and validate without opening a DB connection')
    parser.add_argument('--resume', action='store_true', help='Advance from matching committed snapshot checkpoint')
    parser.add_argument('--lineups', action='store_true', help='Fetch bounded lineup details where available')
    args = parser.parse_args()
    if not 2020 <= args.season <= 9998 or not 1 <= args.limit <= 250:
        parser.error('season must be 2020 onward; limit must be 1 to 250')
    entry = PROVIDERS[args.provider]
    if not entry.persistent and not args.dry_run:
        parser.error('persistent imports disabled for this provider: ' + entry.license_notes)
    try:
        if not git_secret_safe():
            raise ImportErrorSafe('.env.local must remain ignored and untracked')
        key = read_secret(entry.key_name) if entry.key_name else None
        batch = entry.fetch(args.competition, args.season, key, args.lineups)
        fixtures = unique_fixtures(row for row in batch.fixtures if not args.since or row.day and row.day >= args.since)
        if not fixtures:
            raise ImportErrorSafe('No valid fixtures matched the selected scope')
        if args.dry_run:
            print(json.dumps({'dry_run':True, 'validated':len(fixtures), 'selected':min(len(fixtures),args.limit),
                              'fixtures_with_missing_scores':sum(row.home_goals is None or row.away_goals is None for row in fixtures),
                              'persistent_allowed':entry.persistent}, sort_keys=True))
            return
        with connect(read_secret('DATABASE_URL'), args.port) as conn:
            tables = verify_foundation(conn, ROOT)
            name = TARGETS_BY_CODE[args.competition][0]
            created, processed, before, after, next_offset = import_batch(
                conn,args.provider,entry,args.competition,name,args.season,batch,fixtures,args.limit,args.since,args.resume)
        print(json.dumps({'tables_verified':tables,'processed':processed,'inserted':created,'snapshot_size':len(fixtures),
                          'next_offset':next_offset,'database_bytes_before':before,'database_bytes_after':after}, sort_keys=True))
    except (ImportErrorSafe, ProviderError) as error:
        raise SystemExit(str(error)) from None
    except Exception as error:
        suffix = getattr(error, 'sqlstate', None)
        raise SystemExit(f'Import stopped: {type(error).__name__}' + (f' ({suffix})' if suffix else '') +
                         '. Raw response and connection details were withheld.') from None


if __name__ == '__main__':
    main()
