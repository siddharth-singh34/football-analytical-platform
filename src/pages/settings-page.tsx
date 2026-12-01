import { FilterSelect } from '@/components/football/filter-select'
import { DataCard, PageHeading } from '@/components/football/presentation'
import { Button } from '@/components/ui/button'
import { useOutletContext } from 'react-router'
import type { DisplayPreferences } from '@/hooks/use-theme'

export function SettingsPage() {
  const { theme, setTheme, density, setDensity } = useOutletContext<DisplayPreferences>()
  return (
    <div className="space-y-5">
      <PageHeading title="Settings" description="Customize how the workspace looks. Your preferences are saved in this browser." />
      <DataCard title="Appearance">
        <div className="grid gap-4 sm:grid-cols-2">
          <FilterSelect label="Theme" value={theme} onChange={(value) => setTheme(value === 'light' ? 'light' : 'dark')} options={[[ 'dark', 'Dark' ], [ 'light', 'Light' ]]} />
          <FilterSelect label="Display density" value={density} onChange={(value) => setDensity(value === 'compact' ? 'compact' : 'comfortable')} options={[[ 'comfortable', 'Comfortable' ], [ 'compact', 'Compact' ]]} />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Compact density reduces workspace and table spacing.</p>
      </DataCard>
      <Button variant="outline" onClick={() => { setTheme('dark'); setDensity('comfortable') }}>Reset display preferences</Button>
    </div>
  )
}
