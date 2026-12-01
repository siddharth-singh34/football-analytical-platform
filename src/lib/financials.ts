export const financialMetrics = [
  'Weekly wages',
  'Annual salary',
  'Estimated career earnings',
  'Current market value',
  'Peak market value',
] as const

export type FinancialMetric = (typeof financialMetrics)[number]

export const currencyOptions = [
  ['EUR', 'EUR'], ['GBP', 'GBP'], ['USD', 'USD'],
] as const

export type MoneyObservation = {
  amount: number
  currency: string
  status: 'Reported' | 'Estimate'
}

export function formatMoney({ amount, currency }: MoneyObservation) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount)
}
