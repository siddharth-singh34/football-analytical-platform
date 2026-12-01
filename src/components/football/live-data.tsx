import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { DataSkeleton, EmptyState } from './presentation'
import { StatTable } from './stat-table'
import { formatFootballTime, scoreLabel } from '@/lib/football-display'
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
                <span>{formatFootballTime(row.kickoff_at)}</span>
              </div>
              <div className="w-full text-xs text-muted-foreground"><SourceCredit source={row.source} /></div>
            </li>
          ))}
        </ul>
      ) : <EmptyState title={result ? 'No results available' : 'No fixtures available'} />}
    </FootballFeedState>
  )
}

export function LiveTable({ resource, filters = {}, label, columns, empty }: {
  resource: string
  filters?: Record<string, string | number | undefined>
  label: string
  columns: readonly (readonly [string, string])[]
  empty: string
}) {
  const feed = useFootball<FootballRow>(resource, { limit: 20, ...filters })
  return (
    <FootballFeedState {...feed}>
      <StatTable label={label} columns={columns} empty={empty} rows={feed.rows.map((row) =>
        Object.fromEntries(Object.entries(row).filter((entry): entry is [string, string | number] => entry[1] !== null))
      )} renderValue={(column, value) => {
        if (column === 'source' && typeof value === 'string') return <SourceCredit source={value} />
        if (column === 'last_updated') return formatFootballTime(value, 'Unavailable')
        return value
      }} />
    </FootballFeedState>
  )
}
