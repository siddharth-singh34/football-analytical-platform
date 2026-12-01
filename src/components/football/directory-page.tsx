import { useState } from 'react'
import { CalendarDays, Search, Shield, Trophy, UsersRound } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DataCard, EmptyState, PageHeading, PageLink } from './presentation'

import { positions } from '@/lib/analytics'
import { FilterSelect } from './filter-select'
import type { FilterOption } from './filter-select'
type DirectoryKind = 'players' | 'teams' | 'matches' | 'leagues'
type DirectoryRecord = { id: string; title: string; subtitle?: string; filter: string }

const directories = {
  players: {
    title: 'Players', singular: 'player', icon: UsersRound, filterLabel: 'Position',
    description: 'Find players by name or position, then explore their profiles and performance.',
    choices: positions,
  },
  teams: {
    title: 'Teams', singular: 'team', icon: Shield, filterLabel: 'Competition',
    description: 'Browse clubs and find squad, results, and tactical information.',
    choices: [['', 'All competitions']],
  },
  matches: {
    title: 'Matches', singular: 'match', icon: CalendarDays, filterLabel: 'Match status',
    description: 'Browse upcoming fixtures and completed results.',
    choices: [['', 'All statuses'], ['fixture', 'Upcoming'], ['result', 'Completed']],
  },
  leagues: {
    title: 'Leagues', singular: 'league', icon: Trophy, filterLabel: 'Competition type',
    description: 'Browse football competitions, season tables, and statistical leaders.',
    choices: [['', 'All competition types'], ['league', 'League'], ['cup', 'Cup']],
  },
} satisfies Record<DirectoryKind, { title: string; singular: string; icon: typeof Shield; filterLabel: string; description: string; choices: readonly FilterOption[] }>

export function DirectoryPage({ kind, records = [] }: { kind: DirectoryKind; records?: DirectoryRecord[] }) {
  const config = directories[kind]
  const Icon = config.icon
  const [query, setQuery] = useState('')
  const [params, setParams] = useSearchParams()
  const filterKey = kind === 'matches' ? 'status' : 'filter'
  const filter = params.get(filterKey) ?? ''

  function setFilter(value: string) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (value) next.set(filterKey, value)
      else next.delete(filterKey)
      return next
    }, { replace: true })
  }
  const normalized = query.trim().toLowerCase()
  const results = records.filter((record) => (
    (!filter || record.filter === filter) &&
    [record.title, record.subtitle].some((value) => value?.toLowerCase().includes(normalized))
  ))
  const filtered = Boolean(normalized || filter)
  const filterOptions: readonly FilterOption[] = kind === 'teams'
    ? [config.choices[0], ...Array.from(new Set(records.map(({ filter }) => filter).filter(Boolean)), (value) => [value, value] as const)]
    : config.choices

  return (
    <div className="space-y-5">
      <PageHeading title={config.title} description={config.description} action={<PageLink to={`/${kind}/preview`}>Preview {config.singular} {kind === 'matches' ? 'details' : 'profile'}</PageLink>} />
      <DataCard title={kind === 'matches' ? 'Fixtures and results' : `${config.title} directory`}>
        <div className="grid gap-3 border-b pb-4 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)]">
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-muted-foreground">
            Search {kind}
            <span className="relative block">
              <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4" />
              <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${kind}`} className="h-10 bg-background pl-9 text-base sm:text-sm" />
            </span>
          </label>
          <FilterSelect label={config.filterLabel} options={filterOptions} value={filter} onChange={setFilter} />
        </div>
        {results.length > 0 ? (
          <ul className="divide-y">
            {results.map(({ id, title, subtitle }) => (
              <li key={id}>
                <Link to={`/${kind}/${encodeURIComponent(id)}`} className="flex items-center gap-3 rounded-md px-3 py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                  <Icon aria-hidden="true" className="size-5 text-primary-text" />
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium">{title}</span>
                    {subtitle && <span className="block break-words text-xs text-muted-foreground">{subtitle}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="py-6">
            <EmptyState
              title={filtered && records.length ? 'No matching records' : `No ${kind} available`}
              description={filtered && records.length ? 'Try a different search or clear the filters.' : 'This directory will populate when football data is available.'}
              action={filtered && <Button variant="outline" onClick={() => { setQuery(''); setFilter('') }}>Clear filters</Button>}
            />
          </div>
        )}
      </DataCard>
    </div>
  )
}
