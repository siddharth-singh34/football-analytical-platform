import { FilterSelect } from '@/components/football/filter-select'
import { Input } from '@/components/ui/input'
import { positions } from '@/lib/analytics'

const filterGrid = 'grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4'

export function AnalyticsFilters({ league = false, minutes = false, position, onPositionChange }: {
  league?: boolean
  minutes?: boolean
  position?: string
  onPositionChange?: (value: string) => void
}) {
  return (
    <div className={filterGrid}>
      <FilterSelect label="Season" options={[[ '', 'All seasons' ]]} />
      <FilterSelect label={league ? 'League' : 'Competition'} options={[[ '', league ? 'All leagues' : 'All competitions' ]]} />
      <FilterSelect label="Position" options={positions} value={position} onChange={onPositionChange} />
      {minutes && <NumberFilter label="Minimum minutes" />}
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
