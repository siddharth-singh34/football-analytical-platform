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
import { Input } from '@/components/ui/input'
import { positions } from '@/lib/analytics'
import { CompareEmpty } from '@/components/analytics/compare-empty'
import { metricGroups } from '@/lib/analytics'
import type { ComparisonRow } from '@/components/analytics/comparison-chart'
import { useFootball } from '@/hooks/use-football'
import type { FootballRow } from '@/hooks/use-football'

const ComparisonChart = lazy(() => import('@/components/analytics/comparison-chart'))
const unavailable: ComparisonRow[] = []
type PlayerOption = { id: string; label: string; position: string; competition: string; seasons: string[] }
const noPlayers: PlayerOption[] = []

const colors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)']
const defaultMetrics = ['Goals', 'Assists', 'Completed passes', 'Successful take-ons', 'Tackles won', 'Progressive passes']

export function ComparePage({ data = unavailable, players: suppliedPlayers = noPlayers, financials }: { data?: ComparisonRow[]; players?: PlayerOption[]; financials?: FinancialComparison[] }) {
  const [search] = useSearchParams()
  const [position, setPosition] = useState('')
  const [competition, setCompetition] = useState('')
  const [picks, setPicks] = useState<Partial<Record<number, { player: string; season: string }>>>(() => {
    const candidate = search.get('player')
    return candidate && /^[1-9][0-9]{0,8}$/.test(candidate) ? { 0: { player: candidate, season: '' } } : {}
  })
  const [slots, setSlots] = useState([0, 1])
  const [metrics, setMetrics] = useState(defaultMetrics)
  const [selectedFinancialMetrics, setSelectedFinancialMetrics] = useState<FinancialMetric[]>([...financialMetrics])
  const [scope, setScope] = useState('season')
  const [mode, setMode] = useState('total')
  const [playerQuery, setPlayerQuery] = useState('')
  const [chosen, setChosen] = useState<Record<string, PlayerOption>>({})
  const directory = useFootball<FootballRow>('players', { limit: 50, position: position || undefined, q: playerQuery.trim() || undefined })
  const competitionFeed = useFootball<FootballRow>('competitions', { limit: 50 })
  const pool = useFootball<FootballRow>('player-statistics', { limit: 50, position: position || undefined, competition_id: competition || undefined })
  const seasonFeed = useFootball<FootballRow>('seasons', { limit: 50, competition_id: competition || undefined })
  const statFeeds = [
    useFootball<FootballRow>('player-statistics', { player_id: Number(picks[0]?.player) || undefined, competition_id: competition || undefined, position: position || undefined, limit: 50 }, Boolean(picks[0]?.player)),
    useFootball<FootballRow>('player-statistics', { player_id: Number(picks[1]?.player) || undefined, competition_id: competition || undefined, position: position || undefined, limit: 50 }, Boolean(picks[1]?.player)),
    useFootball<FootballRow>('player-statistics', { player_id: Number(picks[2]?.player) || undefined, competition_id: competition || undefined, position: position || undefined, limit: 50 }, Boolean(picks[2]?.player)),
    useFootball<FootballRow>('player-statistics', { player_id: Number(picks[3]?.player) || undefined, competition_id: competition || undefined, position: position || undefined, limit: 50 }, Boolean(picks[3]?.player)),
  ]
  const players = suppliedPlayers.length ? suppliedPlayers : directory.rows.map((row) => ({
    id: String(row.id), label: String(row.name), position: String(row.primary_position ?? ''), competition: '', seasons: [],
  }))
  const poolPlayers = new Set(pool.rows.map((row) => String(row.player_id)))
  const selectablePlayers = competition ? players.filter(({ id }) => poolPlayers.has(id)) : players
  const competitions = competitionFeed.rows.map((row) => [String(row.id), String(row.name)] as const)
  const availableSlot = colors.findIndex((_, index) => !slots.includes(index))

  function toggleMetric(metric: string) {
    setMetrics((current) => current.includes(metric) ? current.filter((entry) => entry !== metric) : [...current, metric])
  }

  const selectedStatRows: (FootballRow & { selected_player: string; selected_slot: string })[] = slots.flatMap((slot) => statFeeds[slot].rows
    .filter((entry) => !picks[slot]?.season || String(entry.season_id) === picks[slot]?.season)
    .map((entry) => ({ ...entry, selected_player: players.find(({ id }) => id === picks[slot]?.player)?.label ?? String(entry.player ?? ''), selected_slot: String(slot) })))
  const fieldForMetric: Record<string, string> = {
    Goals: 'goals', Assists: 'assists', Passes: 'passes', Shots: 'shots', Tackles: 'tackles', Saves: 'saves',
    'Expected goals': 'expected_goals', 'Expected assists': 'expected_assists',
  }
  const liveRows = scope !== 'season' ? [] : metrics.filter((metric) => fieldForMetric[metric]).map((metric) => {
    const row: ComparisonRow = { metric }
    slots.forEach((slot) => {
      const candidates = selectedStatRows.filter((item) => item.selected_slot === String(slot))
      if (new Set(candidates.map(item => `${item.season_id}/${item.team_id}`)).size !== 1) return
      const field = fieldForMetric[metric]
      const values = new Set(candidates.flatMap(item => {
        const value = mode === 'percentile' ? item[`${field}_percentile`]
          : mode === 'per90' ? item[`${field}_per_90`] ?? (
            typeof item[field] === 'number' && typeof item.minutes === 'number' && item.minutes > 0
              ? item[field] * 90 / item.minutes : null) : item[field]
        return typeof value === 'number' ? [value] : []
      }))
      if (values.size === 1) row[String(slot)] = [...values][0]
    })
    return row
  }).filter((row) => slots.filter((slot) => typeof row[String(slot)] === 'number').length > 1)
  const rows = data.length ? data.filter(({ metric }) => metrics.includes(metric)) : liveRows
  const series = slots.map((slot) => ({ id: String(slot), label: chosen[picks[slot]?.player ?? '']?.label ?? players.find(({ id }) => id === picks[slot]?.player)?.label ?? String(statFeeds[slot].rows[0]?.player ?? `Player ${slot + 1}`), color: colors[slot] }))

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
          {competitions.length > 1 && <FilterSelect label="Competition" options={[[ '', 'All competitions' ], ...competitions]} value={competition} onChange={setCompetition} />}
          <FilterSelect label="Position" options={positions} value={position} onChange={setPosition} />
        </div>
      </DataCard>
      <DataCard title="Players" action={<Button variant="outline" disabled={availableSlot === -1} onClick={() => setSlots([...slots, availableSlot])}><Plus aria-hidden="true" /> Add player</Button>}>
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          {!suppliedPlayers.length && <label className="grid gap-1 text-sm sm:col-span-2">Find a player by name
            <Input type="search" maxLength={60} value={playerQuery} onChange={e => setPlayerQuery(e.target.value)} />
          </label>}
          {slots.map((slot) => {
            const current = picks[slot]
            const eligible = selectablePlayers.filter((player) => (
              player.id === current?.player ||
              ((!position || position === player.position) && (!competition || poolPlayers.has(player.id)) &&
                !slots.some((other) => other !== slot && picks[other]?.player === player.id))
            ))
            if (current?.player && !eligible.some(p => p.id === current.player)) {
              eligible.push({id:current.player,label:series.find(s => s.id === String(slot))!.label,position:'',competition:'',seasons:[]})
            }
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
                  value={current?.player ?? ''} onChange={(player) => {
                    const selected = eligible.find(p => p.id === player)
                    if (selected) setChosen({...chosen,[player]:selected})
                    setPicks({ ...picks, [slot]: { player, season: '' } })
                  }} />
                {scope === 'season' && <FilterSelect label={`Player ${slot + 1} season`} options={[[ '', seasonFeed.rows.length ? 'All seasons' : 'No seasons available' ], ...seasonFeed.rows.map((row) => [String(row.id), String(row.season_label ?? row.season_key)] as const)]}
                  value={current?.season ?? ''} onChange={(season) => setPicks({ ...picks, [slot]: { player: current?.player ?? '', season } })} />}
              </div>
            )
          })}
        </div>
      </DataCard>
      <DataCard title="Selected players' source statistics">
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">Source rows are shown individually. Multiple club or provider rows are not combined, and percentile comparisons require a verified player cohort.</p>
        <StatTable label="Selected player statistics" rows={selectedStatRows} columns={[[ 'selected_player','Player' ],[ 'season_id','Season ID' ],[ 'team','Team' ],[ 'minutes','Minutes' ],[ 'goals','Goals' ],[ 'assists','Assists' ],[ 'passes','Passes' ],[ 'shots','Shots' ],[ 'expected_goals','xG' ],[ 'expected_assists','xA' ],[ 'source','Source' ]]} empty={slots.some((slot) => picks[slot]?.player) ? 'No statistics available for the selected players' : 'Select players to view verified source statistics'} />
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
