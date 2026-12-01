import { useState } from 'react'
import { DataCard, EmptyState, PageHeading, PageLink } from '@/components/football/presentation'
import { FilterSelect } from '@/components/football/filter-select'
import { NumberFilter, UnavailablePlayerSelect } from '@/components/analytics/filters'
import { Button } from '@/components/ui/button'
import { currencyOptions } from '@/lib/financials'

const scenarioFields = ['Minutes played', 'Goals', 'Assists', 'Starts'] as const
type ScenarioField = (typeof scenarioFields)[number]

export function ValuationPage() {
  const [scenario, setScenario] = useState<Partial<Record<ScenarioField, string>>>({})
  const [currency, setCurrency] = useState('EUR')

  function resetScenario() {
    setScenario({})
    setCurrency('EUR')
  }

  return (
    <div className="space-y-5">
      <PageHeading title="Valuation" description="Explore the inputs a future simulator could use to estimate a player's next-season market value." action={<PageLink to="/data-sources#financial-coverage">Financial data coverage</PageLink>} />
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <DataCard title="Next-season performance" action={<Button variant="outline" onClick={resetScenario}>Reset scenario</Button>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <UnavailablePlayerSelect label="Player" />
            <FilterSelect label="Valuation currency" options={currencyOptions} value={currency} onChange={setCurrency} />
            {scenarioFields.map((label) => (
              <NumberFilter key={label} label={label} value={scenario[label] ?? ''} onChange={(value) => setScenario((current) => ({ ...current, [label]: value }))} />
            ))}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">These are editable assumptions for the scenario. Actual performance records would come from a connected provider.</p>
        </DataCard>
        <DataCard title="Predicted valuation range" action={<span className="rounded-full border bg-muted px-2.5 py-1 text-xs text-muted-foreground">{currency}</span>}>
          <div className="rounded-lg border border-dashed bg-background/50">
            <EmptyState title="Prediction unavailable" description="The simulator needs a validated prediction model, recent player performance, and a dated market value baseline." />
          </div>
        </DataCard>
      </div>
      <DataCard title="Valuation methodology">
        <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
          <p>A future model would compare next-season assumptions with age, position, competition, contract context, and dated market value estimates. Model validation and input coverage would inform the uncertainty range.</p>
          <p>A predicted valuation would be labeled as an estimate. A transfer fee represents the terms of a specific deal and can differ from market value.</p>
        </div>
      </DataCard>
    </div>
  )
}
