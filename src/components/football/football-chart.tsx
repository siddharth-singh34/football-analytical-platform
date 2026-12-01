import { lazy, Suspense } from 'react'
import { DataSkeleton, EmptyState } from './presentation'

const RechartsPlot = lazy(() => import('./recharts-plot'))

type ChartPoint = { label: string; value: number }

export type FootballChartProps = {
  data: ChartPoint[]
  kind?: 'trend' | 'radar'
  label: string
  emptyTitle?: string
}

export function FootballChart({ data, kind = 'trend', label, emptyTitle }: FootballChartProps) {
  if (data.length === 0) {
    return (
      <div className="grid min-h-44 place-items-center rounded-lg border border-dashed bg-background/50">
        <EmptyState title={emptyTitle ?? (kind === 'radar' ? 'No radar metrics available' : 'No trend data available')} />
      </div>
    )
  }

  return (
    <Suspense fallback={<DataSkeleton />}>
      <RechartsPlot data={data} kind={kind} label={label} />
    </Suspense>
  )
}

export function PercentileBars({ data }: { data: ChartPoint[] }) {
  if (!data.length) return <EmptyState title="No percentile values available" />
  return (
    <ul className="space-y-3">
      {data.map(({ label, value }) => (
        <li key={label}>
          <div className="mb-1 flex justify-between gap-2 text-xs"><span>{label}</span><span>{value}</span></div>
          <meter aria-label={label} min={0} max={100} value={value} className="block h-3 w-full accent-primary" />
        </li>
      ))}
    </ul>
  )
}
