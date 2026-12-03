import { useState } from 'react'
import { useFootball } from '@/hooks/use-football'
import type { FootballRow } from '@/hooks/use-football'
import { FootballFeedState } from './live-data'
import { formatFixtureTime, scoreLabel } from '@/lib/football-display'
import { CalendarDays, Search, Shield, Trophy, UsersRound } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DataCard, EmptyState, PageHeading, PageLink } from './presentation'

import { positions } from '@/lib/analytics'
import { FilterSelect } from './filter-select'
import type { FilterOption } from './filter-select'
type DirectoryKind = 'players' | 'teams' | 'matches' | 'leagues'

const directories = {
  players: {
    title: 'Players', singular: 'player', icon: UsersRound, filterLabel: 'Position',
    description: 'Find Premier League players by name or position, then explore their profiles and performance.',
    choices: positions,
  },
  teams: {
    title: 'Teams', singular: 'team', icon: Shield, filterLabel: 'Competition',
    description: 'Browse current and former Premier League clubs and their season squads.',
    choices: [['', 'All competitions']],
  },
  matches: {
    title: 'Matches', singular: 'match', icon: CalendarDays, filterLabel: 'Match status',
    description: 'Browse Premier League fixtures and completed results in Hong Kong time.',
    choices: [['', 'All statuses'], ['fixture', 'Upcoming'], ['result', 'Completed']],
  },
  leagues: {
    title: 'Leagues', singular: 'league', icon: Trophy, filterLabel: 'Competition type',
    description: 'Explore the Premier League season archives, standings and statistical leaders.',
    choices: [['', 'All competition types'], ['league', 'League'], ['cup', 'Cup']],
  },
} satisfies Record<DirectoryKind, { title: string; singular: string; icon: typeof Shield; filterLabel: string; description: string; choices: readonly FilterOption[] }>

export function DirectoryPage({ kind }: { kind: DirectoryKind }) {
  const config = directories[kind]
  const Icon = config.icon
  const [query, setQuery] = useState('')
  const [nationality, setNationality] = useState('')
  const [matchDate, setMatchDate] = useState('')
  const [page, setPage] = useState(1)
  const [params, setParams] = useSearchParams()
  const filterKey = kind === 'matches' ? 'status' : 'filter'
  const competitions = useFootball<FootballRow>('competitions', { limit: 50 }, kind === 'teams' || kind === 'leagues')
  const showFilter = !['teams','leagues'].includes(kind) || competitions.rows.length > 1
  const filter = showFilter ? params.get(filterKey) ?? '' : ''

  function setFilter(value: string) {
    setPage(1)
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (value) next.set(filterKey, value)
      else next.delete(filterKey)
      return next
    }, { replace: true })
  }
  const q = query.trim()
  const country = /^[a-z]{2,3}(?:-[a-z]{3})?$/i.test(nationality.trim()) ? nationality.trim() : undefined
  const resource = kind === 'matches' ? (filter === 'result' ? 'results' : 'fixtures')
    : kind === 'leagues' ? 'competitions' : kind === 'teams' && filter ? 'competition-teams' : kind
  const feed = useFootball<FootballRow>(resource, {
    q, page, limit: 20,
    position: kind === 'players' ? filter : undefined,
    nationality: kind === 'players' ? country : undefined,
    type: kind === 'leagues' ? filter : undefined,
    competition_id: kind === 'teams' ? filter : undefined,
    upcoming: kind === 'matches' && filter === 'fixture' ? 1 : undefined,
    date: kind === 'matches' ? matchDate : undefined,
  })
  const filterOptions: readonly FilterOption[] = kind === 'teams'
    ? [...config.choices, ...competitions.rows.map((row) => [String(row.id), String(row.name)] as const)]
    : config.choices
  const filtered = Boolean(q || filter || matchDate || country)
  const reset = <Button variant="outline" onClick={() => { setQuery(''); setNationality(''); setMatchDate(''); setFilter('') }}>Clear filters</Button>
  return (
    <div className="space-y-5">
      <PageHeading title={config.title} description={config.description} action={<PageLink to={`/${kind}/preview`}>Preview {config.singular} {kind === 'matches' ? 'details' : 'profile'}</PageLink>} />
      <DataCard title={kind === 'matches' ? 'Fixtures and results' : `${config.title} directory`}>
        <div className="grid gap-3 border-b pb-4 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)]">
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-muted-foreground">
            Search {kind}
            <span className="relative block">
              <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4" />
              <Input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} maxLength={60} placeholder={`Search ${kind}`} className="h-10 bg-background pl-9 text-base sm:text-sm" />
            </span>
          </label>
          {showFilter && <FilterSelect label={config.filterLabel} options={filterOptions} value={filter} onChange={setFilter} />}
          {kind === 'players' && <label className="grid min-w-0 gap-1.5 text-xs font-medium text-muted-foreground">
            Nationality code
            <Input value={nationality} placeholder="e.g. ENG or FR" maxLength={6} onChange={(event) => {
              setNationality(event.currentTarget.value.toUpperCase())
              setPage(1)
            }} />
          </label>}
          {kind === 'matches' && <label className="grid min-w-0 gap-1.5 text-xs font-medium text-muted-foreground">
            Match date (HKT)
            <Input type="date" min="2000-01-01" value={matchDate} onChange={(event) => {
              setMatchDate(event.currentTarget.validity.valid ? event.currentTarget.value : '')
              setPage(1)
            }} />
          </label>}
        </div>
        <FootballFeedState {...feed}>
          {feed.rows.length ? (
            <ul className="divide-y">
              {feed.rows.map((row) => (
                <li key={String(row.id)}>
                  <Link to={`/${kind}/${row.id}`} className="flex items-center gap-3 rounded-md px-3 py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                    <Icon aria-hidden="true" className="size-5 shrink-0 text-primary-text" />
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-medium">{kind === 'matches' ? `${row.home} vs ${row.away}` : row.name}</span>
                      {kind === 'players' && <span className="block text-xs text-muted-foreground">
                        {[row.primary_position?.toString().toUpperCase(), row.nationality_code].filter(Boolean).join(' · ')}
                      </span>}
                      {kind === 'matches' && <span className="block text-xs text-muted-foreground">{scoreLabel({home_goals: typeof row.home_goals === 'number' ? row.home_goals : null, away_goals: typeof row.away_goals === 'number' ? row.away_goals : null})}</span>}
                      {kind === 'matches' && <span className="block text-xs text-muted-foreground">{formatFixtureTime(row.kickoff_at, row.match_date)}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState title={filtered ? 'No matching records' : `No ${kind} available`} action={filtered && reset} />}
        </FootballFeedState>
        {filtered && (feed.error || feed.loading || feed.rows.length > 0) && <div className="mt-2">{reset}</div>}
        {(page > 1 || feed.hasMore) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" disabled={page === 1 || feed.loading} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="text-sm">Page {page}</span>
            <Button variant="outline" disabled={!feed.hasMore || feed.loading} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
      </DataCard>
    </div>
  )
}
