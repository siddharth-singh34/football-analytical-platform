# Football Analytics Platform

Version 1 covers the Premier League from 2020/21. Browse clubs, players, fixtures, results and calculated standings in Hong Kong time. [Coverage by season and the ten-phase roadmap](premier-league-v1.md).

## Local development

Use Node.js 22.22+ on the 22.x line or Node.js 24.x, with npm.

```sh
npm ci
npm run dev
```

Open the **Local** URL Vite prints in the terminal. To check the production output locally, run `npm run build` and then `npm run preview`.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite server with hot reload |
| `npm run typecheck` | Type-check the app, build configuration, and tests |
| `npm run lint` | Run ESLint |
| `npm run build` | Type-check and build the static site into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the Playwright preview checks |

For browser tests, install Chromium once with `npx playwright install chromium`. The suite starts its own server and checks navigation, keyboard focus, touch controls, analytics settings, and all routes at nine widths in both themes. Set `PLAYWRIGHT_CHANNEL=msedge` to use an installed Edge browser. Set `PLAYWRIGHT_PREVIEW=1` after building to run against `dist/`.

## Stack and structure

React, TypeScript, Vite, React Router, Tailwind CSS, shadcn/ui, Radix UI, Lucide React, Recharts, TanStack Table, and locally bundled Inter. Page components live in `src/pages/`, reusable controls and visuals in `src/components/`, and theme tokens in `src/index.css`.

## What the preview includes

- Overview, Players, Teams, Matches, and Leagues, with directory controls, profile previews, tabs, sortable tables, and SVG pitches.
- Player comparison for up to four slots, editable ranking weights and presets, scouting controls, and a data provider status page.
- A player Financials tab, financial comparisons and ranking views, scouting budget filters, a valuation scenario interface, and financial source disclosures.
- Responsive navigation, page search with Ctrl+K or Cmd+K, and persistent light or dark theme and display density settings.

The directories and record pages use database records when the Worker is configured. The overview shows sourced fixtures and results, with empty states for missing records. Rankings show available player statistics without generating a ranking score. Similarity scoring, valuation predictions, and financial integration are deferred.

Cloudflare Worker serves `dist/` and the same-origin data API, and it must return `index.html` for client-side routes. Vite-only previews can render the application shell but do not serve `/api/v1/`; football data requires the configured Worker and existing Supabase free-tier project. Free tiers have usage limits but no recurring subscription is required.

## Database and ingestion

The private Supabase PostgreSQL `football` schema stores competitions, seasons, teams, players, fixtures, results, standings, match events, statistics, and financial observations. SQL migrations live in `supabase/migrations/`. Source records, provider ID mappings, and update checkpoints preserve provenance. Upserts prevent repeat imports of the same provider records. Missing measurements use SQL NULL.

Install the Python dependencies with `python -m pip install -r requirements.txt`. For local ingestion, copy `.env.example` to `.env.local` and set `DATABASE_URL`. Set `FOOTBALL_SUPABASE_CA` in your shell to the Supabase CA file path. The provider API keys are optional and used for diagnostics or dry runs with the corresponding provider. See the [ingestion guide](scripts/football_ingestion/README.md) for commands, permissions and resume behavior.

## Data sources and coverage

The public scope is configured in `football.public_competition_scope` with a competition slug and first season. Current and former Premier League clubs appear through their season memberships. The private database retains all 12 competitions and their existing importers. Public PostgREST views enforce the same scope for direct IDs, search, statistics and pagination.

OpenFootball provides CC0 fixtures and detailed 2025/26 records. Cited Wikipedia observations from OpenFootballBase provide player identities and season statistics. Commons supplies file-level licensed portraits. Assists and advanced data remain unavailable in V1. See the [V1 audit and roadmap](premier-league-v1.md) and [multi-competition archive baseline](phase-4-remediation.md).

## Backend preview and scheduled refresh

The Cloudflare Worker serves the SPA and the allow-listed, read-only `/api/v1/` endpoints. It reads only curated views from the private Supabase football schema using a publishable key held as a Worker secret. It never uses an administrative database credential. Search, directory filters, record profiles, standings, match events and provider update timestamps come from database records. Missing values remain unavailable; comparison scores, rankings, similarity results, advanced statistics and financial figures are not computed without suitable data.

The hosted updater uses these GitHub repository settings after the versioned migrations are applied.

| Setting | Type | Purpose |
| --- | --- | --- |
| `INGEST_DATABASE_URL` | Actions secret | Dedicated login inheriting only `football_fixture_refresh` |
| `FOOTBALL_UPDATES_ENABLED` | Actions variable | Set to `true` after the role and migrations are verified |

Configure these Cloudflare Worker settings before deployment:

| Setting | Type | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Worker variable | HTTPS Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Worker secret | Publishable key scoped to the curated anonymous read API |

GitHub Actions checks the OpenFootball fixture revision at 06:17 and 15:17 HKT and downloads the season file only on change. Monday afternoon and manual runs also check the pinned player archive and advance the Commons portrait checkpoint. Fixture, player and portrait imports use the restricted login. New seasons need verified fixture membership before scheduled score updates can run. New player archive releases and detailed lineup archives require a source review. Storage warnings start at 350 MB and imports pause at 450 MB.

For worker and data-pipeline checks, use `npm run test:worker` and `npm run test:python`. Local Python tests require the minimal packages in `requirements.txt`. `npm test` runs the browser tests after installing Playwright's Chromium browser. Vite's development server does not host Worker routes; configure local Wrangler bindings for an end-to-end API session.
