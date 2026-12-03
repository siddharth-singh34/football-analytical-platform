# Football API and scheduled updates

Build the frontend with `npm ci` and `npm run build`. The Worker serves `dist/` and same-origin GET requests under `/api/v1/`. Only API paths invoke the Worker. Keep the Workers plan on Free. Free limits still apply.

## Supabase

Apply pending SQL migrations in version order and record their exact file SHA-256 values in `football.schema_migrations`, using the existing migration ledger. The private `football` schema stays off the Data API. Add only `football_api` to Supabase's exposed schemas. That schema contains curated sports views, with access through the anonymous Data API role and a restricted, non-login view owner. None of the financial tables, ingest logs or provider IDs are exposed.

Use a dedicated LOGIN that inherits the restricted `football_fixture_refresh` role on the transaction pooler. Store this credential only in the GitHub Actions secret. The public database views enforce the configured league and minimum season on search, directories, detail endpoints and direct IDs. Keep `football_archive` and `football` private.

## Manual settings

| Place | Setting | Value |
| --- | --- | --- |
| Cloudflare Worker variable | `SUPABASE_URL` | HTTPS Supabase project URL |
| Cloudflare Worker secret | `SUPABASE_PUBLISHABLE_KEY` | Supabase `sb_publishable_...` key |
| GitHub Actions secret | `INGEST_DATABASE_URL` | Restricted ingest transaction-pooler URL |
| GitHub Actions variable | `FOOTBALL_UPDATES_ENABLED` | Set to `true` when the database role and migrations are ready |

The updater uses licensed OpenFootball files with revision checks and the reviewed OpenFootballBase release, plus bounded Wikidata/Commons checks. The previous OpenLigaDB updater remains available for future expansion. The [V1 coverage and roadmap](../premier-league-v1.md) documents update limits and source attribution.

## Read API

The Worker exposes same-origin `GET /api/v1/` endpoints for `competitions`, `seasons`, `teams`, `competition-teams`, `players`, `fixtures`, `results`, `standings`, `team-statistics`, `player-statistics`, `match-team-statistics`, `match-player-statistics`, `goal-events`, `sources`, and `search`. The `player-match-log` endpoint requires `player_id` and supports an optional `season_id`. The `player-redirects` endpoint requires an old profile `id`. Filters are allow-listed and pagination is bounded to 50 records. Search covers player, team and competition names. Responses use short public cache lifetimes and generic errors. Only the curated `football_api` schema is exposed to Supabase's anonymous role.

The SPA calls `/api/v1/` on the same origin. Vite alone does not run the Worker. For an end-to-end local API check, build assets, configure the local Worker bindings, and run Wrangler. Cloudflare Workers Builds deploys the connected production branch. Retry a failed build from the corrected commit so it uses the current Wrangler configuration.

The platform displays kickoff and import timestamps in Hong Kong time. The `fixtures` and `results` endpoints filter `date=YYYY-MM-DD` by the Hong Kong date of a known kickoff, or by the archive's stated date when the kickoff time is unknown. Scheduled refreshes run at 06:17 and 15:17 HKT (22:17 and 07:17 UTC).

## Checks

Run `node --test tests/worker/*.test.mjs`, `python -B -m unittest discover -s tests/python`, `npm run lint`, `npm run typecheck`, and `npm run build`. To try the same-origin API locally, run Wrangler with the Worker variables configured. A Vite-only preview can render the UI but cannot serve the Worker routes.
