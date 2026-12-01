import { EmptyState, PageLink } from '@/components/football/presentation'
import { StatTable } from '@/components/football/stat-table'
import { Button } from '@/components/ui/button'
import { financialMetrics } from '@/lib/financials'
import type { FinancialMetric, MoneyObservation } from '@/lib/financials'
import { FinancialFigure } from './financial-data'

export type FinancialComparison = {
  metric: FinancialMetric
  observations: Partial<Record<string, MoneyObservation>>
}

export function FinancialComparisonTable({ players, data = [], selected, onSelectedChange }: {
  players: { id: string; label: string }[]
  data?: FinancialComparison[]
  selected: FinancialMetric[]
  onSelectedChange: (metrics: FinancialMetric[]) => void
}) {
  const observations = new Map(data.map((entry) => [entry.metric, entry.observations]))
  const hasData = selected.some((metric) => players.some(({ id }) => observations.get(metric)?.[id]))
  const rows = hasData ? selected.map((metric) => ({
    metric,
    ...Object.fromEntries(players.map(({ id }) => [id, observations.get(metric)?.[id]?.amount ?? 'Unavailable'])),
  })) : []

  return (
    <div className="space-y-3">
      <fieldset className="grid gap-x-4 gap-y-1 rounded-lg border bg-background/50 px-3 pb-3 sm:grid-cols-2">
        <legend className="px-1 text-xs font-semibold">Financial metrics</legend>
        {financialMetrics.map((metric) => (
          <label key={metric} className="flex min-h-8 items-center gap-2 text-sm pointer-coarse:min-h-11">
            <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={selected.includes(metric)} onChange={() => {
              onSelectedChange(selected.includes(metric) ? selected.filter((value) => value !== metric) : [...selected, metric])
            }} />{metric}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{selected.length} financial metrics selected</p>
        <Button variant="ghost" onClick={() => onSelectedChange([...financialMetrics])}>Reset financial metrics</Button>
      </div>
      {selected.length ? (
        <StatTable
          label="Financial comparison"
          columns={[[ 'metric', 'Metric' ], ...players.map(({ id, label }) => [id, label] as const)]}
          rows={rows}
          empty="No financial figures available"
          renderValue={(column, value, row) => column === 'metric' ? value : <FinancialFigure observation={observations.get(row.metric as FinancialMetric)?.[column]} />}
        />
      ) : <EmptyState title="Select at least one financial metric" />}
      <p className="text-xs leading-relaxed text-muted-foreground">Financial figures are shown in the source currency with their reported or estimated status. Performance modes do not rescale these amounts.</p>
      <PageLink to="/data-sources#financial-coverage">Financial data coverage</PageLink>
    </div>
  )
}
