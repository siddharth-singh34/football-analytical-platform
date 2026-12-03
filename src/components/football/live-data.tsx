import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { DataSkeleton, EmptyState } from './presentation'
import { StatTable } from './stat-table'
import { formatFixtureTime, formatFootballTime, scoreLabel } from '@/lib/football-display'
import { useFootball } from '@/hooks/use-football'
import type { Fixture, FootballRow } from '@/hooks/use-football'

export function FootballFeedState({ loading, error, retry, children }: {
  loading: boolean
  error?: string
  retry: () => void
  children?: ReactNode
}) {
  if (loading) return <DataSkeleton />
  if (error) return <EmptyState title={error} action={<Button type="button" variant="outline" onClick={retry}>Retry</Button>} />
  return children
}

export function SourceCredit({ source }: { source: string }) {
  if (source === 'openligadb') return <a href="https://www.openligadb.de/en/license" className="underline">OpenLigaDB (ODbL 1.0)</a>
  if (source === 'openfootball') return <a href="https://github.com/openfootball/football.json" className="underline">OpenFootball (CC0)</a>
  if (source === 'openfootballbase') return <a href="https://github.com/florentfougeres/OpenFootballBase-Data#license" className="underline">OpenFootballBase / Wikipedia (CC BY-SA 4.0)</a>
  if (source === 'wikipedia-squads') return <a href="https://en.wikipedia.org/wiki/Wikipedia:Copyrights" className="underline">Wikipedia contributors (CC BY-SA 4.0)</a>
  return <span>{source}</span>
}

export function LiveFixtures({ result = false, filters = {} }: {
  result?: boolean
  filters?: Record<string, string | number | undefined>
}) {
  const feed = useFootball<Fixture>(result ? 'results' : 'fixtures', { limit: 6, ...filters })
  return (
    <FootballFeedState {...feed}>
      {feed.rows.length ? (
        <ul className="divide-y">
          {feed.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <Link className="min-w-0 break-words rounded-sm text-sm font-medium hover:underline" to={`/matches/${row.id}`}>{row.home} vs {row.away}</Link>
              <div className="text-xs text-muted-foreground">
                {result && <span className="mr-2">{scoreLabel(row)}</span>}
                <span>{formatFixtureTime(row.kickoff_at, row.match_date)}</span>
              </div>
              <div className="w-full text-xs text-muted-foreground"><SourceCredit source={row.source} /></div>
            </li>
          ))}
        </ul>
      ) : <EmptyState title={result ? 'No results available' : 'No fixtures available'} />}
    </FootballFeedState>
  )
}

export function LiveTable({ resource, filters = {}, label, columns, empty, pageSize = 20 }: {
  resource: string
  filters?: Record<string, string | number | undefined>
  label: string
  columns: readonly (readonly [string, string])[]
  empty: string
  pageSize?: number
}) {
  const scope = JSON.stringify([resource, filters])
  const [cursor, setCursor] = useState({ scope, page: 1 })
  const page = cursor.scope === scope ? cursor.page : 1
  const feed = useFootball<FootballRow>(resource, { ...filters, limit: pageSize, page })
  return (
    <FootballFeedState {...feed}>
      <StatTable label={label} columns={columns} empty={empty} rows={feed.rows.map((row) =>
        Object.fromEntries(Object.entries(row).filter((entry): entry is [string, string | number] => entry[1] !== null))
      )} renderValue={(column, value, row) => {
        if (column === 'source' && typeof value === 'string') return value.split(' · ').map((source, index) =>
          <span key={source}>{index > 0 && ' · '}<SourceCredit source={source} /></span>)
        if (column === 'last_updated') return formatFootballTime(value, 'Unavailable')
        if (column === 'kickoff_at') return formatFixtureTime(value, row.match_date)
        if (column === 'match' && value && row.match_id) return <Link className="underline" to={`/matches/${row.match_id}`}>{value}</Link>
        if ((column === 'home' || column === 'away') && value && row.id) return <Link className="underline" to={`/matches/${row.id}`}>{value}</Link>
        if (column === 'player' && value && row.player_id) return <Link className="underline" to={`/players/${row.player_id}`}>{value}</Link>
        if (column === 'team' && value && row.team_id) return <Link className="underline" to={`/teams/${row.team_id}`}>{value}</Link>
          if (['attribution_url','assists_url','minutes_url','rate_goals_url','rate_assists_url'].includes(column) && typeof value === 'string' && /^https:\/\//.test(value)) return <a className="underline" href={value}>Source revision</a>
        return value
      }} />
      {(page > 1 || feed.hasMore) && <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={page === 1} onClick={() => setCursor({ scope, page: page - 1 })}>Previous</Button>
        <span className="text-xs text-muted-foreground">Page {page}</span>
        <Button type="button" variant="outline" disabled={!feed.hasMore} onClick={() => setCursor({ scope, page: page + 1 })}>Next</Button>
      </div>}
    </FootballFeedState>
  )
}
