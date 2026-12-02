# Football ingestion

This command writes normalized fixtures, results, provider ID mappings, and available lineup identities to the existing private schema. It does not import provider payloads or event files. Use the existing diagnostic report to choose an eligible competition and season.

Install `psycopg[binary]` for PostgreSQL and `tzdata` on hosts without an IANA timezone database, such as Windows. Set `FOOTBALL_SUPABASE_CA` to the Supabase root certificate file. The command reads `DATABASE_URL` and API keys from the ignored repository-root `.env.local`.

```powershell
python -B -m unittest discover -s tests/python -v
python -B scripts/football_ingest.py --provider openfootball --competition PL --season 2024 --limit 8 --dry-run
python -B scripts/football_ingest.py --provider openfootball --competition PL --season 2024 --limit 8 --port 6543
```

- `--dry-run` validates the provider snapshot without connecting to PostgreSQL.
- `--resume` advances the committed cursor for the same provider, competition, season, and date scope. If ordering or IDs change, the snapshot signature changes and processing restarts safely with upserts.
- Use `--since YYYY-MM-DD` to refresh a recent fixture window. Reruns without `--resume` upsert the same selection. Each bounded transaction records its checkpoint and source in `football.data_updates`.
- The writer measures total database usage, warns at 350 MB, and pauses at 450 MB. Provider snapshots are bounded in memory and API requests stop when the provider quota is reached. Unexpected paginated fixture responses are rejected instead of treating the first page as the full dataset.
- Cross-provider team and player identities stay distinct until explicit mappings exist. Matches can be matched across providers when both canonical teams, season, and kickoff agree.

## Persistence decisions

| Provider | Status |
| --- | --- |
| [OpenFootball football.json](https://github.com/openfootball/football.json/blob/master/LICENSE.md) | Enabled for the CC0 JSON dataset. Competition and season files vary by source coverage. Domestic kickoffs use the configured local timezone. |
| [Football-Data.org](https://www.football-data.org/about) | Dry run only. Confirm retention and redistribution scope along with required attribution. |
| [API-Football](https://www.api-football.com/terms) | Dry run only. Confirm the applicable plan terms and downstream rights. |
| [StatsBomb Open Data](https://github.com/hudl/open-data) | Dry run only. Confirm product redistribution scope and attribution. |
| [OpenLigaDB](https://www.openligadb.de/en/license) | Persistent import is limited to the configured Champions League fixture and goal feed in `football_current.py`. Keep its ODbL 1.0 attribution and share-alike requirements attached to that data. Other feeds remain dry run only. |

The two authenticated adapters share the diagnostic competition registry for all 12 target competitions. The open adapters cover subsets and report missing files or unmapped competitions. Dedicated ingestion for standings, injuries, transfers, detailed performance and financial data is outside the fixture pilot. Only fields present in the supported source response are written.

## Historical snapshots

Run the private historical job from the repository root.

    python -B scripts/football_history.py --port 6543 --through 2026

It loads the pinned OpenFootball league, World Cup, and Euro archives in memory and checkpoints each season transaction in PostgreSQL. Rerunning the same snapshot skips committed fixtures. Historical team totals only use scored, completed domestic matches. The coverage report is generated from database counts and flags gaps in the pinned source files. Kickoff timestamps use explicit offsets or a known league or host timezone. Dates without reliable kickoff times remain unavailable in the existing kickoff field.

## Core football records

Apply the core football SQL migrations and record the checksums before running these jobs. Install the optional readers with `python -m pip install 'duckdb>=1.4,<2' 'beautifulsoup4>=4.13,<5'`. Download the archive from [OpenFootballBase release data-1.38.0](https://github.com/florentfougeres/OpenFootballBase-Data/releases/tag/data-1.38.0) to a directory outside Git. The importer validates its SHA-256 digest and only extracts specified records.

    python -B scripts/football_core.py --club-archive /path/to/openfootballbase-data.tar.gz
    python -B scripts/football_historical_squads.py

Club snapshots and season statistics adapt Wikipedia text under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) with Wikidata identities and birth dates under CC0. The API serves source revision links. Historical international squad names and data are adapted from the linked Wikipedia revisions under the same terms. World Cup lineups and match event facts come from OpenFootball under CC0. Player images, club artwork, and unattributed statistics are outside these imports.

Historical squad membership is a snapshot. Imported club player statistics are published Wikipedia observations with exact season and club mappings. Unknown values are null. Calculated standings require a complete double round robin fixture list. They use available completed scores, with no official deductions or competition-specific tie breakers. Knockout and split formats do not receive a calculated league table.

## Player enrichment

Apply migrations `20261202000800` and `20261202000900` before publishing the upgraded API. Run these optional jobs with the private database connection and the pinned club archive from the previous section.

    python -B scripts/football_tournament_stats.py
    python -B scripts/football_player_media.py --archive /path/to/openfootballbase-data.tar.gz --cache /path/outside-git/commons-metadata.json

The tournament job links explicit published observations to unique identities within an edition. Unlisted assists stay null. Lineup-derived World Cup playing time excludes stoppage time and is aggregated only for teams with coherent time records for every scored match in the archive.

The media job matches player Wikidata IDs and exact club placements, then checks the Commons file page, reuse license, author and restrictions before writing image URLs. It stores attribution metadata without downloading images to the database. Reruns resume from the local cache. Use `--max-requests` to bound new checks or `--store-only` to retry database writes using cached checks. See the [quality audit](../../phase-4-quality-audit.md) for source revisions and coverage.

## Phase 4 remediation

After applying migrations `20261202001000` and `20261202001100`, use the historical job's `--cc0-backfill` flag to add the nine pinned Football.TXT seasons. Pass `--dry-run` to validate the archive counts and team mappings first. Archive dates with unknown kickoff timezones stay date-only.

The tournament statistics job repairs the 2022 and 2026 World Cup records and pilots detailed player ingestion only for Premier League and Bundesliga 2025/26. The pilot uses the pinned OpenFootball CC0 archive. A player's season minutes require complete mapped lineups or an exact match with a separately published appearance count for the same player, team and season. Per-90 values require a matching numerator. Percentiles use at least 20 distinct players with comparable observations.

Pass `--wikidata-limit` to check additional, already mapped player identities for a Commons portrait. All candidates go through the same file-level licence and attribution checks. See the [remediation report](../../phase-4-remediation.md) for measured coverage and source decisions.
