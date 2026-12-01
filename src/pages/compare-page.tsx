import { lazy, Suspense, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Plus, X } from 'lucide-react'
import { FinancialComparisonTable } from '@/components/financials/financial-comparison'
import { financialMetrics } from '@/lib/financials'
import type { FinancialMetric } from '@/lib/financials'
import type { FinancialComparison } from '@/components/financials/financial-comparison'
import { FilterSelect } from '@/components/football/filter-select'
import { DataCard, DataSkeleton, PageHeading, PageLink, SectionTabs } from '@/components/football/presentation'
import { StatTable } from '@/components/football/stat-table'
import { Button } from '@/components/ui/button'
import { positions } from '@/lib/analytics'
import { CompareEmpty } from '@/components/analytics/compare-empty'
import { metricGroups } from '@/lib/analytics'
import type { ComparisonRow } from '@/components/analytics/comparison-chart'

const ComparisonChart = lazy(() => import('@/components/analytics/comparison-chart'))
const unavailable: ComparisonRow[] = []
type PlayerOption = { id: string; label: string; position: string; competition: string; seasons: string[] }
const noPlayers: PlayerOption[] = []

const colors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)']
const defaultMetrics = ['Goals', 'Assists', 'Completed passes', 'Successful take-ons', 'Tackles won', 'Progressive passes']

export function ComparePage({ data = unavailable, players = noPlayers, financials }: { data?: ComparisonRow[]; players?: PlayerOption[]; financials?: FinancialComparison[] }) {
  const [search] = useSearchParams()
  const [position, setPosition] = useState('')
  const [competition, setCompetition] = useState('')
  const [picks, setPicks] = useState<Partial<Record<number, { player: string; season: string }>>>(() => {
    const candidate = search.get('player')
    return candidate && players.some(({ id }) => id === candidate) ? { 0: { player: candidate, season: '' } } : {}
  })
  const competitions = Array.from(new Set(players.map((player) => player.competition))).sort()
  const [slots, setSlots] = useState([0, 1])
  const [metrics, setMetrics] = useState(defaultMetrics)
  const [selectedFinancialMetrics, setSelectedFinancialMetrics] = useState<FinancialMetric[]>([...financialMetrics])
  const [scope, setScope] = useState('season')
  const [mode, setMode] = useState('total')
  const availableSlot = colors.findIndex((_, index) => !slots.includes(index))

  function toggleMetric(metric: string) {
    setMetrics((current) => current.includes(metric) ? current.filter((entry) => entry !== metric) : [...current, metric])
  }

  const rows = data.filter(({ metric }) => metrics.includes(metric))
  const series = slots.map((slot) => ({ id: String(slot), label: players.find(({ id }) => id === picks[slot]?.player)?.label ?? `Player ${slot + 1}`, color: colors[slot] }))

  function chart(kind: 'radar' | 'bars') {
    if (!rows.length) return <CompareEmpty title={empty} />
    return (
      <Suspense fallback={<DataSkeleton />}>
        <ComparisonChart rows={rows} series={series} kind={kind} percentile={mode === 'percentile'} />
      </Suspense>
    )
  }

  const columns = [['metric', 'Metric'], ...series.map(({ id, label }) => [id, label] as const)] as const
  const empty = metrics.length ? 'No player statistics available' : 'Select at least one metric'
  const scale = mode === 'percentile' ? 'Percentile' : mode === 'per90' ? 'Per 90' : 'Total'
  const showingFinancials = search.get('tab') === 'financials'
  const viewTitle = scope === 'career' ? 'Career' : scope === 'peak' ? 'Peak-season' : 'Season'

  return (
    <div className="space-y-5">
      <PageHeading title="Player comparison" description="Compare up to four players across seasons, careers, or peak seasons." action={<PageLink to="/data-sources">Data source status</PageLink>} />
      <DataCard title="Comparison setup">
        <div className="grid gap-3 sm:grid-cols-2">
          <FilterSelect label="Comparison scope" value={scope} onChange={setScope} options={[[ 'season', 'Season' ], [ 'career', 'Career' ], [ 'peak', 'Peak season' ]]} />
          <FilterSelect label="Statistics mode" value={mode} onChange={setMode} options={[[ 'total', 'Total' ], [ 'per90', 'Per 90' ], [ 'percentile', 'Percentile' ]]} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <FilterSelect label="Competition" options={[[ '', 'All competitions' ], ...competitions.map((name) => [name, name] as const)]} value={competition} onChange={setCompetition} />
          <FilterSelect label="Position" options={positions} value={position} onChange={setPosition} />
        </div>
      </DataCard>
      <DataCard title="Players" action={<Button variant="outline" disabled={availableSlot === -1} onClick={() => setSlots([...slots, availableSlot])}><Plus aria-hidden="true" /> Add player</Button>}>
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          {slots.map((slot) => {
            const current = picks[slot]
            const profile = players.find(({ id }) => id === current?.player)
            const eligible = players.filter((player) => (
              player.id === current?.player ||
              ((!position || position === player.position) && (!competition || competition === player.competition) &&
                !slots.some((other) => other !== slot && picks[other]?.player === player.id))
            ))
            return (
              <div key={slot} className="space-y-3 rounded-lg border bg-background/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-semibold"><span className="size-2.5 rounded-full" style={{ backgroundColor: colors[slot] }} />Player {slot + 1}</p>
                  {slots.length > 2 && <Button variant="ghost" size="icon-sm" aria-label={`Remove player ${slot + 1}`} onClick={() => {
                    setSlots(slots.filter((index) => index !== slot))
                    setPicks({ ...picks, [slot]: { player: '', season: '' } })
                  }}><X aria-hidden="true" /></Button>}
                </div>
                <FilterSelect label={`Player ${slot + 1} selection`} options={[[ '', eligible.length ? 'Select player' : 'No players available' ], ...eligible.map(({ id, label }) => [id, label] as const)]}
                  value={current?.player ?? ''} onChange={(player) => setPicks({ ...picks, [slot]: { player, season: '' } })} />
                {scope === 'season' && <FilterSelect label={`Player ${slot + 1} season`} options={[[ '', profile?.seasons.length ? 'Select season' : 'No seasons available' ], ...(profile?.seasons.map((year) => [year, year] as const) ?? [])]}
                  value={current?.season ?? ''} onChange={(season) => setPicks({ ...picks, [slot]: { player: current?.player ?? '', season } })} />}
              </div>
            )
          })}
        </div>
      </DataCard>
      <div className={showingFinancials ? "min-w-0" : "grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]"}>
        <DataCard title={showingFinancials ? "Financial comparison" : `${viewTitle} comparison / ${scale}`}>
          <SectionTabs label="Comparison views" sections={[
            { id: 'radar', label: 'Radar chart', content: chart('radar') },
            { id: 'financials', label: 'Financials', content: <FinancialComparisonTable players={series} data={financials} selected={selectedFinancialMetrics} onSelectedChange={setSelectedFinancialMetrics} /> },
            { id: 'bars', label: 'Bar chart', content: chart('bars') },
            { id: 'table', label: 'Statistical table', content: <StatTable columns={columns} rows={rows} label="Comparison statistics" empty={empty} renderValue={(column, value, row) => {
              const values = series.map(({ id }) => row[id]).filter((entry): entry is number => typeof entry === 'number')
              const best = column !== 'metric' && typeof value === 'number' && values.length > 1 && value === Math.max(...values)
              return best ? <span className="font-semibold text-primary-text">{value}<span className="sr-only"> (best)</span></span> : value
            }} /> },
          ]} />
        </DataCard>
        {!showingFinancials && (
          <DataCard title="Custom metrics" action={<Button variant="ghost" onClick={() => setMetrics(defaultMetrics)}>Reset</Button>}>
            <p className="mb-3 text-xs text-muted-foreground">{metrics.length} selected</p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              {metricGroups.map(({ label, metrics: options }) => (
                <fieldset key={label} className="space-y-1.5 rounded-lg border p-2.5">
                  <legend className="px-1 text-xs font-semibold">{label}</legend>
                  {options.map((metric) => (
                    <label key={metric} className="flex items-center gap-2 text-xs">
                      <input type="checkbox" className="size-4 accent-primary" checked={metrics.includes(metric)} onChange={() => toggleMetric(metric)} /> {metric}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
          </DataCard>
        )}
      </div>
    </div>
  )
}
