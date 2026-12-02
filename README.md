# Football Analytics Platform

A frontend preview for browsing football, comparing players, configuring rankings, and exploring scouting workflows.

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

The last verified import contained 22,402 fixtures across 12 competitions from 2020 onward, with uneven season coverage. Pinned OpenFootball snapshots (CC0) provide most fixtures and scores, plus derived domestic team totals and selected tournament goal events. The licensed OpenLigaDB Champions League feed (ODbL 1.0) adds fixtures and goal events with attribution. See [OpenFootball licensing](https://github.com/openfootball/football.json/blob/master/LICENSE.md) and [OpenLigaDB licensing](https://www.openligadb.de/en/license) for reuse terms.

Player profiles, squad snapshots, selected season statistics, calculated league standings, home and away form, World Cup lineups and timelines, and historical head-to-head results use sourced database records. Profiles display attributed Wikimedia Commons photos and heights where verified. Published assists cover selected Euro and World Cup players. Some World Cup minutes are published or derived from archived lineups and labeled accordingly. See the [Phase 4 quality audit](phase-4-quality-audit.md) for counts, attribution and gaps, and the [initial coverage report](phase-4-coverage.md) for the historical season breakdown. Official tables, shot coordinates, and financial figures remain unavailable. Licensed fixture automation currently covers the configured Champions League season only.

## Backend preview and scheduled refresh

The Cloudflare Worker serves the SPA and the allow-listed, read-only `/api/v1/` endpoints. It reads only curated views from the private Supabase football schema using a publishable key held as a Worker secret. It never uses an administrative database credential. Search, directory filters, record profiles, standings, match events and provider update timestamps come from database records. Missing values remain unavailable; comparison scores, rankings, similarity results, advanced statistics and financial figures are not computed without suitable data.

To enable the existing licensed Champions League refresh, apply pending Supabase migrations and configure these GitHub repository settings manually:

| Setting | Type | Purpose |
| --- | --- | --- |
| `INGEST_DATABASE_URL` | Actions secret | Restricted `football_ingest` transaction-pooler credential |
| `FOOTBALL_UPDATES_ENABLED` | Actions variable | Set to `true` after the role and migrations are verified |

Configure these Cloudflare Worker settings before deployment:

| Setting | Type | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Worker variable | HTTPS Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Worker secret | Publishable key scoped to the curated anonymous read API |

No football provider key or Supabase admin/service-role credential belongs in GitHub Actions, Cloudflare or the frontend bundle. The schedule wakes twice daily; the updater makes no provider request during the quiet backoff, polls a change marker near matches and downloads fixtures only when that marker changes. This currently refreshes only the configured Champions League feed. Other competitions use pinned, manually refreshed open snapshots. No paid plan is required, subject to Cloudflare, GitHub Actions and Supabase free-tier limits.

For worker and data-pipeline checks, use `npm run test:worker` and `npm run test:python`. Local Python tests require the minimal packages in `requirements.txt`. `npm test` runs the browser tests after installing Playwright's Chromium browser. Vite's development server does not host Worker routes; configure local Wrangler bindings for an end-to-end API session.
