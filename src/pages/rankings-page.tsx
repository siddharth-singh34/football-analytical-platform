import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { FilterSelect } from '@/components/football/filter-select'
import { DataCard, EmptyState, PageHeading, PageLink } from '@/components/football/presentation'
import { StatTable } from '@/components/football/stat-table'
import { Button } from '@/components/ui/button'
import { AnalyticsFilters } from '@/components/analytics/filters'
import { metricGroups, normalizeWeights, rankingPresets } from '@/lib/analytics'

type Preset = keyof typeof rankingPresets

const rankingOptions = [['performance', 'Performance'], ['value', 'Value for money'], ['wage', 'Wage efficiency']] as const
type RankingModel = (typeof rankingOptions)[number][0]
const financialModels = {
  value: {
    column: ['marketValue', 'Market value'],
    title: 'Value-for-money results',
    method: 'This view is intended to compare weighted performance with estimated market value. The estimates would need a consistent currency and observation date.',
  },
  wage: {
    column: ['salary', 'Annual salary'],
    title: 'Wage efficiency results',
    method: 'This view is intended to compare weighted performance with annual salary. Reported and estimated wages would be labeled, and the comparison would require a consistent currency and salary period.',
  },
} as const

export function RankingsPage() {
  const [model, setModel] = useState<RankingModel>('performance')
  const financial = model === 'performance' ? undefined : financialModels[model]
  const [preset, setPreset] = useState<Preset | 'custom'>('balanced')
  const [position, setPosition] = useState('')
  const [weights, setWeights] = useState<number[]>([...rankingPresets.balanced.weights])
  const normalized = normalizeWeights(weights)
  const total = normalized.reduce((sum, weight) => sum + weight, 0)

  function applyPreset(value: Preset) {
    setPreset(value)
    setWeights([...rankingPresets[value].weights])
    setPosition(value === 'balanced' ? '' : value)
  }

  return (
    <div className="space-y-5">
      <PageHeading title="Custom rankings" description="Set the importance of each metric group and define the pool of eligible players." />
      <DataCard title="Eligibility and ranking">
        <div className="mb-3 max-w-xs">
          <FilterSelect label="Ranking model" options={rankingOptions} value={model} onChange={(value) => setModel(value as RankingModel)} />
        </div>
        <AnalyticsFilters league minutes position={position} onPositionChange={setPosition} />
      </DataCard>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <DataCard title="Metric weights" action={<Button variant="outline" onClick={() => { setPreset('balanced'); setWeights([...rankingPresets.balanced.weights]) }}><RotateCcw aria-hidden="true" /> Reset weights</Button>}>
          <FilterSelect label="Weight preset" value={preset} options={[
            ...Object.entries(rankingPresets).map(([id, { label }]) => [id, label] as const),
            ...(preset === 'custom' ? [['custom', 'Custom'] as const] : []),
          ]} onChange={(value) => { if (value !== 'custom') applyPreset(value as Preset) }} />
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            {metricGroups.map(({ id, label }, index) => (
              <div key={id} className="rounded-lg border bg-background/45 p-3">
                <label htmlFor={`weight-${id}`} className="flex justify-between gap-2 text-sm font-medium">
                  {label} <output htmlFor={`weight-${id}`} className="text-primary-text">{normalized[index]}%</output>
                </label>
                <input id={`weight-${id}`} aria-label={`${label} weight`} type="range" min={0} max={100} value={weights[index]}
                  onChange={(event) => {
                    const value = event.currentTarget.valueAsNumber
                    setWeights(weights.map((weight, i) => i === index ? value : weight))
                    setPreset('custom')
                  }} className="mt-2 w-full accent-primary" />
              </div>
            ))}
          </div>
          <p role="status" className="mt-3 text-xs text-muted-foreground">
            {total ? `Normalized total: ${total}%` : 'Set at least one positive weight to normalize the total.'}
          </p>
        </DataCard>
        <div className="min-w-0 space-y-4">
          <DataCard title={financial?.title ?? "Ranking results"}>
            <StatTable label="Ranking results" columns={[[ 'rank', 'Rank' ], [ 'player', 'Player' ], [ 'position', 'Position' ], [ 'minutes', 'Minutes' ], ...(financial ? [financial.column, ['status', 'Figure status'] as const] : []), [ 'score', 'Score' ]]} empty={financial ? 'No verified financial data available for this ranking' : 'No ranking results available'} />
          </DataCard>
          <DataCard title="Scoring methodology">
            <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p>Each slider sets a relative weight. Its share equals the slider value divided by the sum of all slider values. Displayed whole percentages are allocated to sum to 100% when at least one weight is positive.</p>
              {financial && <p>{financial.method}</p>}
              <p>Season, league, position and minimum minutes define the eligible player pool. Player scoring and metric-to-category aggregation will require verified data and a defined scoring model.</p>
            </div>
          </DataCard>
        </div>
      </div>
      <EmptyState title="Football data is unavailable" action={<PageLink to="/data-sources">View data sources</PageLink>} />
    </div>
  )
}
