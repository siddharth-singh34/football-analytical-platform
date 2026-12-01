import { formatMoney } from '@/lib/financials'
import type { MoneyObservation } from '@/lib/financials'

export function FinancialFigure({ observation }: { observation?: MoneyObservation }) {
  if (!observation) return <span className="text-muted-foreground">Unavailable</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="tabular-nums">{formatMoney(observation)} {observation.currency}</span>
      <span className="rounded-full border bg-muted px-2 py-0.5 text-xs text-muted-foreground">{observation.status}</span>
    </span>
  )
}

export function FinancialDataGuide() {
  return (
    <dl className="grid gap-3 text-xs sm:grid-cols-3">
      <div className="min-w-0 rounded-lg border bg-background/50 p-3">
        <dt className="font-semibold">Reported</dt>
        <dd className="mt-1 text-muted-foreground">A named source published the figure. Source and date provide its context.</dd>
      </div>
      <div className="min-w-0 rounded-lg border bg-background/50 p-3">
        <dt className="font-semibold">Estimate</dt>
        <dd className="mt-1 text-muted-foreground">A valuation or derived figure. Its assumptions and method affect reliability.</dd>
      </div>
      <div className="min-w-0 rounded-lg border bg-background/50 p-3">
        <dt className="font-semibold">Unavailable</dt>
        <dd className="mt-1 text-muted-foreground">There is no usable figure for this field. No zero is assumed.</dd>
      </div>
    </dl>
  )
}
