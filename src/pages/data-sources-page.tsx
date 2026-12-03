import { Database, RefreshCw } from 'lucide-react'
import { DataCard, PageHeading } from '@/components/football/presentation'
import { FinancialDataGuide } from '@/components/financials/financial-data'
import { LiveTable } from '@/components/football/live-data'


export function DataSourcesPage() {
  return (
    <div className="space-y-5">
      <PageHeading title="Data sources" description="Review provider connections, competition coverage, financial data, licensing, and synchronization." />
      <DataCard title="Provider connections">
        <div className="flex items-start gap-3 rounded-lg border bg-background/55 p-4">
          <Database className="mt-0.5 size-5 shrink-0 text-primary-text" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium">Football records and source attribution</p>
            <p className="mt-1 text-sm text-muted-foreground">V1 covers the Premier League from 2020/21. League assists and advanced metrics remain unavailable where a reusable source has not been verified.</p>
          </div>
        </div>

        <LiveTable resource="sources" label="Football providers" columns={[[ 'name','Provider' ],[ 'last_updated','Last import (HKT)' ],[ 'license_notes','Licensing' ]]} empty="No data providers connected" />
      </DataCard>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
        <DataCard title="Competition coverage">
          <LiveTable resource="competitions" label="Competition coverage" columns={[[ 'name','Competition' ],[ 'source','Provider' ]]} empty="No supported competitions confirmed" />
        </DataCard>
        <div className="min-w-0 space-y-4">
          <DataCard title="Synchronization">
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-muted-foreground">Status</dt><dd className="mt-1 flex items-center gap-2"><RefreshCw aria-hidden="true" className="size-4" /> Provider-specific</dd></div>
              <div><dt className="text-muted-foreground">Last updated</dt><dd className="mt-1">See provider import timestamps above</dd></div>
            </dl>
          </DataCard>
          <DataCard title="Licensing">
            <p className="text-sm leading-relaxed text-muted-foreground">OpenFootball records are CC0. Adapted squad and player statistics cite Wikipedia revisions under CC BY-SA 4.0. Wikidata identities are CC0.</p>
          </DataCard>
        </div>
      </div>
      <section id="financial-coverage" className="space-y-4 scroll-mt-20" aria-label="Financial data">
        <DataCard title="Financial data coverage" action={<span className="rounded-full border bg-muted px-2.5 py-1 text-xs text-muted-foreground">Disconnected</span>}>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {['Wages and salary history', 'Market value history', 'Contract terms', 'Transfer fees'].map((label) => (
              <div key={label} className="min-w-0 rounded-lg border bg-background/50 p-3">
                <dt className="text-xs font-medium">{label}</dt>
                <dd className="mt-1 text-sm text-muted-foreground">Unavailable</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">No financial provider is connected. Coverage by competition and season has yet to be confirmed.</p>
        </DataCard>
        <div className="grid min-w-0 gap-4 xl:grid-cols-2">
          <DataCard title="Financial data reliability">
            <p className="text-sm leading-relaxed text-muted-foreground">Reliability is unassessed. Reviews will record the source, observation date, currency, and whether compensation includes bonuses or other payments.</p>
          </DataCard>
          <DataCard title="Financial licensing">
            <p className="text-sm leading-relaxed text-muted-foreground">No financial dataset license is recorded. Display and redistribution rights must be checked before financial figures are published.</p>
          </DataCard>
        </div>
        <DataCard title="Financial figure labels"><FinancialDataGuide /></DataCard>
      </section>
    </div>
  )
}
