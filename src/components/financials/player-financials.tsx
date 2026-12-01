import { FootballChart } from '@/components/football/football-chart'
import { DataCard, PageLink } from '@/components/football/presentation'
import { StatTable } from '@/components/football/stat-table'
import { financialMetrics } from '@/lib/financials'
import type { FinancialMetric, MoneyObservation } from '@/lib/financials'
import { FinancialDataGuide, FinancialFigure } from './financial-data'

const salaryColumns = [
  ['season', 'Season'], ['club', 'Club'], ['weekly', 'Weekly wages'], ['annual', 'Annual salary'],
  ['currency', 'Currency'], ['status', 'Figure status'], ['source', 'Source'],
] as const
const transferColumns = [
  ['date', 'Date'], ['from', 'From'], ['to', 'To'], ['type', 'Transfer type'],
  ['fee', 'Transfer fee'], ['currency', 'Currency'], ['status', 'Figure status'], ['source', 'Source'],
] as const

export function PlayerFinancials({ figures = {} }: { figures?: Partial<Record<FinancialMetric, MoneyObservation>> }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <DataCard title="Wages and market value" action={<PageLink to="/data-sources#financial-coverage">Financial data coverage</PageLink>}>
        <dl className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {financialMetrics.map((metric) => (
            <div key={metric} className="min-w-0 rounded-lg border bg-background/50 p-3">
              <dt className="text-xs font-medium">{metric}</dt>
              <dd className="mt-1 text-sm font-semibold"><FinancialFigure observation={figures[metric]} /></dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Wages and earnings reflect compensation. Market value is an estimate and transfer fees reflect individual transactions.</p>
      </DataCard>
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <DataCard title="Historical market value">
          <FootballChart label="Historical market value" data={[]} emptyTitle="No market value history available" />
        </DataCard>
        <DataCard title="Contract information">
          <dl className="grid gap-3 sm:grid-cols-2">
            {['Club', 'Contract start', 'Contract expiry', 'Option terms'].map((field) => (
              <div key={field} className="min-w-0 rounded-lg border bg-background/50 p-3">
                <dt className="text-xs font-medium">{field}</dt>
                <dd className="mt-1 text-sm text-muted-foreground">Unavailable</dd>
              </div>
            ))}
          </dl>
        </DataCard>
      </div>
      <DataCard title="Salary history"><StatTable label="Salary history" columns={salaryColumns} empty="No salary history available" /></DataCard>
      <DataCard title="Transfer history"><StatTable label="Transfer history" columns={transferColumns} empty="No transfer history available" /></DataCard>
      <DataCard title="How to read financial figures"><FinancialDataGuide /></DataCard>
    </div>
  )
}
