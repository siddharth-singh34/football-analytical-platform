import { useState } from 'react'
import { FilterSelect } from '@/components/football/filter-select'
import { currencyOptions } from '@/lib/financials'
import { AnalyticsFilters, NumberFilter } from '@/components/analytics/filters'
import { DataCard, PageHeading, PageLink, SectionTabs } from '@/components/football/presentation'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatTable } from '@/components/football/stat-table'
import { useFootball } from '@/hooks/use-football'
import type { FootballRow } from '@/hooks/use-football'

const budgetFields = [
  ['marketValue', 'Maximum market value'],
  ['annualSalary', 'Maximum annual salary'],
  ['transferFee', 'Transfer fee budget'],
] as const
type BudgetField = (typeof budgetFields)[number][0]

type Candidate = {
  id: string
  player: string
  position: string
  club: string
  age: number
  minutes: number
  score?: number
  reason: string
  finances?: { currency: string } & Partial<Record<BudgetField, number>>
}

function CandidateTable({ title, candidates, empty, view }: {
  title: string
  candidates: Candidate[]
  empty: string
  view: 'similar' | 'replacement' | 'talent'
}) {
  const columns = [
    ['player', 'Player'], ['position', 'Position'], ['club', 'Club'],
    ...(view === 'talent' ? [['age', 'Age'] as const] : [['score', 'Similarity'] as const]),
    ['minutes', 'Minutes'], ['reason', 'Why this player'], ['id', 'Action'],
  ] as const
  const rows = candidates.map(({ id, player, position, club, age, minutes, score, reason }) => ({ id, player, position, club, age, minutes, reason, ...(score === undefined ? {} : { score }) }))
  return (
    <StatTable label={title} columns={columns} rows={rows} empty={empty} renderValue={(column, value) => {
      if (column === 'id') return <Button variant="outline" asChild><Link to={`/compare?${new URLSearchParams({ player: String(value) })}`}>Compare</Link></Button>
      if (column === 'score' && typeof value === 'number') return (
        <span className="flex items-center gap-2">
          <meter aria-label="Similarity score" min={0} max={100} value={value} className="h-2.5 w-12 accent-primary" />{value}%
        </span>
      )
      return value
    }} />
  )
}

const noCandidates: Candidate[] = []

export function ScoutingPage({ similar = noCandidates, replacements = noCandidates, talent = noCandidates }: {
  similar?: Candidate[]; replacements?: Candidate[]; talent?: Candidate[]
}) {
  const [threshold, setThreshold] = useState(70)
  const [target, setTarget] = useState('')
  const [currency, setCurrency] = useState('EUR')
  const [budgets, setBudgets] = useState<Partial<Record<BudgetField, string>>>({})
  const [position, setPosition] = useState('')
  const [competition, setCompetition] = useState('')
  const [season, setSeason] = useState('')
  const [minimumMinutes, setMinimumMinutes] = useState('')
  const [playerQuery, setPlayerQuery] = useState('')
  const players = useFootball<FootballRow>('players', { limit: 50, q: playerQuery.trim() || undefined, position: position || undefined })
  const eligible = useFootball<FootballRow>('player-statistics', {
    limit: 20,
    position: position || undefined,
    competition_id: competition || undefined,
    season_id: season || undefined,
    minimum_minutes: minimumMinutes || undefined,
  })

  function withinBudget({ finances }: Candidate) {
    return budgetFields.every(([field]) => {
      const limit = budgets[field]
      if (!limit) return true
      const amount = finances?.[field]
      return finances?.currency === currency && amount !== undefined && amount <= Number(limit)
    })
  }
  return (
    <div className="space-y-5">
      <PageHeading title="Scouting" description="Set criteria for finding similar players, evaluating replacement candidates, or discovering young talent." action={<PageLink to="/compare">Open player comparison</PageLink>} />
      <DataCard title="Scouting criteria">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="grid gap-1 text-sm">Find a target by name<Input type="search" maxLength={60}
            value={playerQuery} onChange={e => { setPlayerQuery(e.target.value); setTarget('') }} /></label>
          <FilterSelect label="Target player" value={target} onChange={setTarget}
            options={[[ '', players.rows.length ? 'Select a player' : 'No players available' ], ...players.rows.map((row) => [String(row.id), String(row.name)] as const)]} />
          <NumberFilter label="Maximum age" />
          <div className="min-w-0 sm:col-span-2">
            <label htmlFor="similarity-threshold" className="flex justify-between gap-2 text-xs font-medium text-muted-foreground">
              Minimum similarity <output htmlFor="similarity-threshold" className="text-primary-text">{threshold}%</output>
            </label>
            <input id="similarity-threshold" aria-label="Minimum similarity" type="range" min={0} max={100} value={threshold}
              onChange={(event) => setThreshold(event.currentTarget.valueAsNumber)} className="mt-3 w-full accent-primary" />
          </div>
        </div>
        <div className="mt-4"><AnalyticsFilters minutes position={position} onPositionChange={setPosition}
          competition={competition} onCompetitionChange={setCompetition} season={season} onSeasonChange={setSeason}
          minimumMinutes={minimumMinutes} onMinimumMinutesChange={setMinimumMinutes} /></div>
      </DataCard>
      <DataCard title="Financial filters" action={<Button variant="outline" onClick={() => setBudgets({})}>Clear financial filters</Button>}>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <FilterSelect label="Budget currency" options={currencyOptions} value={currency} onChange={setCurrency} />
          {budgetFields.map(([field, label]) => (
            <NumberFilter key={field} label={label} step={0.01} value={budgets[field] ?? ''} onChange={(value) => setBudgets((current) => ({ ...current, [field]: value }))} />
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Enter ceilings in the selected currency. The transfer fee budget excludes wages. When a ceiling is set, missing figures and other currencies cannot be matched.</p>
      </DataCard>
      <SectionTabs label="Scouting views" sections={[
        { id: 'similar', label: 'Similar players', content: <DataCard title="Similar players"><CandidateTable title="Similar players" view="similar" candidates={similar.filter((candidate) => (candidate.score ?? -1) >= threshold && withinBudget(candidate))} empty="No similar players available" /></DataCard> },
        { id: 'replacement', label: 'Replacements', content: <DataCard title="Replacement recommendations"><CandidateTable title="Replacement recommendations" view="replacement" candidates={replacements.filter((candidate) => (candidate.score ?? -1) >= threshold && withinBudget(candidate))} empty="A target player and verified football data are required for recommendations" /></DataCard> },
        { id: 'talent', label: 'Young talent', content: <DataCard title="Young talent discovery"><CandidateTable title="Young talent" view="talent" candidates={talent.filter(withinBudget)} empty="No young talent records available" /></DataCard> },
      ]} />
      <DataCard title="Available player data">
        <p className="mb-3 text-xs leading-relaxed text-muted-foreground">These records reflect the selected filters. Similarity scores and recommendations remain unavailable until a validated model and complete inputs exist.</p>
        {eligible.error ? <p role="status" className="py-4 text-sm text-muted-foreground">{eligible.error}</p> : <StatTable label="Filtered player statistics" rows={eligible.rows}
          columns={[[ 'player','Player' ],[ 'primary_position','Position' ],[ 'team','Team' ],[ 'season_id','Season' ],[ 'minutes','Minutes' ],[ 'goals','Goals' ],[ 'assists','Assists' ],[ 'source','Source' ]]}
          empty={eligible.loading ? 'Loading player data' : 'No player statistics match these filters'} />}
      </DataCard>
      <DataCard title="How to read similarity">
        <p className="text-sm leading-relaxed text-muted-foreground">The threshold defines the lowest similarity score to include once a scoring model and verified player data are available. Candidate scores will need context about the metrics used and how they were measured.</p>
      </DataCard>
    </div>
  )
}
