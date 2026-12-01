import { Database, RefreshCw } from 'lucide-react'
import { DataCard, PageHeading } from '@/components/football/presentation'
import { FinancialDataGuide } from '@/components/financials/financial-data'
import { StatTable } from '@/components/football/stat-table'

export function DataSourcesPage() {
  return (
    <div className="space-y-5">
      <PageHeading title="Data sources" description="Review provider connections, competition coverage, financial data, licensing, and synchronization." />
      <DataCard title="Provider connections" action={<span className="rounded-full border bg-muted px-2.5 py-1 text-xs text-muted-foreground">Disconnected</span>}>
        <div className="flex items-start gap-3 rounded-lg border bg-background/55 p-4">
          <Database className="mt-0.5 size-5 shrink-0 text-primary-text" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium">No data providers connected</p>
            <p className="mt-1 text-sm text-muted-foreground">Football records and analytics depend on a verified data source.</p>
          </div>
        </div>
      </DataCard>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
        <DataCard title="Competition coverage">
          <StatTable label="Competition coverage" columns={[[ 'competition', 'Competition' ], [ 'seasons', 'Seasons' ], [ 'provider', 'Provider' ]]} empty="No supported competitions confirmed" />
        </DataCard>
        <div className="min-w-0 space-y-4">
          <DataCard title="Synchronization">
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-muted-foreground">Status</dt><dd className="mt-1 flex items-center gap-2"><RefreshCw aria-hidden="true" className="size-4" /> Inactive</dd></div>
              <div><dt className="text-muted-foreground">Last updated</dt><dd className="mt-1">Never synchronized</dd></div>
            </dl>
          </DataCard>
          <DataCard title="Licensing">
            <p className="text-sm leading-relaxed text-muted-foreground">No provider license is recorded. Usage and redistribution terms will be listed for each connected dataset.</p>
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
