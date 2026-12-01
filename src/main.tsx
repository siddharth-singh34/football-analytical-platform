import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import '@fontsource-variable/inter'
import '@/index.css'
import { DirectoryPage } from '@/components/football/directory-page'
import { RootLayout } from '@/layouts/root-layout'
import { LeaguePreview, MatchPreview, PlayerPreview, TeamPreview } from '@/pages/lazy-previews'
import { ComparePage } from '@/pages/compare-page'
import { DataSourcesPage } from '@/pages/data-sources-page'
import { RankingsPage } from '@/pages/rankings-page'
import { ScoutingPage } from '@/pages/scouting-page'
import { ValuationPage } from '@/pages/valuation-page'
import { SettingsPage } from '@/pages/settings-page'
import { FootballDetails } from '@/pages/football-details'
import { HomePage } from '@/pages/home-page'
import { NotFoundPage } from '@/pages/not-found-page'


createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<RootLayout />}>
          <Route index element={<HomePage />} />
          <Route path="players" element={<DirectoryPage key="players" kind="players" />} />
          <Route path="players/preview" element={<PlayerPreview />} />
          <Route path="players/:id" element={<FootballDetails kind="players" />} />
          <Route path="teams" element={<DirectoryPage key="teams" kind="teams" />} />
          <Route path="teams/preview" element={<TeamPreview />} />
          <Route path="teams/:id" element={<FootballDetails kind="teams" />} />
          <Route path="matches" element={<DirectoryPage key="matches" kind="matches" />} />
          <Route path="matches/preview" element={<MatchPreview />} />
          <Route path="matches/:id" element={<FootballDetails kind="matches" />} />
          <Route path="leagues" element={<DirectoryPage key="leagues" kind="leagues" />} />
          <Route path="leagues/preview" element={<LeaguePreview />} />
          <Route path="leagues/:id" element={<FootballDetails kind="leagues" />} />
          <Route path="compare" element={<ComparePage />} />
          <Route path="rankings" element={<RankingsPage />} />
          <Route path="scouting" element={<ScoutingPage />} />
          <Route path="valuation" element={<ValuationPage />} />
          <Route path="data-sources" element={<DataSourcesPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
