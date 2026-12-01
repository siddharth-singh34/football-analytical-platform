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

Football data providers are disconnected. Player records, real chart values, rankings, and similarity scores require verified data. Financial figures and valuation predictions are unavailable until verified financial data and a validated model are available. Ranking and similarity models are pending. The preview uses empty states for unavailable data.

A static host must serve `index.html` for client-side routes. The application needs no runtime backend or paid service.
