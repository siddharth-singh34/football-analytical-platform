import { useState } from 'react'
import { FilterSelect } from '@/components/football/filter-select'
import { Input } from '@/components/ui/input'
import { positions } from '@/lib/analytics'
import { useFootball } from '@/hooks/use-football'
import type { FootballRow } from '@/hooks/use-football'

const filterGrid = 'grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4'

export function AnalyticsFilters({ league = false, minutes = false, position, onPositionChange,
  competition, onCompetitionChange, season, onSeasonChange, minimumMinutes, onMinimumMinutesChange,
}: {
  league?: boolean
  minutes?: boolean
  position?: string
  onPositionChange?: (value: string) => void
  competition?: string
  onCompetitionChange?: (value: string) => void
  season?: string
  onSeasonChange?: (value: string) => void
  minimumMinutes?: string
  onMinimumMinutesChange?: (value: string) => void
}) {
  const [localCompetition, setLocalCompetition] = useState('')
  const [localSeason, setLocalSeason] = useState('')
  const [localPosition, setLocalPosition] = useState('')
  const [localMinutes, setLocalMinutes] = useState('')
  const competitions = useFootball<FootballRow>('competitions', { limit: 50 })
  const selectedCompetition = competition ?? localCompetition
  const competitionOptions = competitions.rows.map((row) => [String(row.id), String(row.name)] as const)
  const seasonFeed = useFootball<FootballRow>('seasons', {
    limit: 50,
    competition_id: selectedCompetition || undefined,
  })
  return (
    <div className={filterGrid}>
      <FilterSelect label="Season" options={[[ '', 'All seasons' ], ...seasonFeed.rows.map((row) => [String(row.id), String(row.season_label ?? row.season_key)] as const)]}
        value={season ?? localSeason} onChange={(value) => { (onSeasonChange ?? setLocalSeason)(value) }} />
      {competitionOptions.length > 1 && <FilterSelect label={league ? 'League' : 'Competition'} options={[[ '', league ? 'All leagues' : 'All competitions' ], ...competitionOptions]}
        value={selectedCompetition} onChange={(value) => { (onCompetitionChange ?? setLocalCompetition)(value); (onSeasonChange ?? setLocalSeason)('') }} />}
      <FilterSelect label="Position" options={positions} value={position ?? localPosition} onChange={onPositionChange ?? setLocalPosition} />
      {minutes && <NumberFilter label="Minimum minutes" value={minimumMinutes ?? localMinutes} onChange={onMinimumMinutesChange ?? setLocalMinutes} />}
    </div>
  )
}

export function NumberFilter({ label, value, onChange, step = 1 }: {
  label: string
  value?: string
  onChange?: (value: string) => void
  step?: number
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-xs font-medium text-muted-foreground">
      {label}
      <Input type="number" min={0} step={step} value={value} onChange={(event) => onChange?.(event.currentTarget.value)} placeholder="Any" className="h-10 bg-background text-base sm:text-sm" />
    </label>
  )
}

export function UnavailablePlayerSelect({ label }: { label: string }) {
  return <FilterSelect label={label} options={[[ '', 'No players available' ]]} />
}
