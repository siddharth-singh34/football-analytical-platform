export function scoreLabel(row: { home_goals: number | null; away_goals: number | null }) {
  return row.home_goals === null || row.away_goals === null ? 'Score unavailable' : `${row.home_goals} - ${row.away_goals}`
}
const hongKongDateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Hong_Kong',
  dateStyle: 'medium',
  timeStyle: 'short',
})

export function formatFootballTime(value: unknown, fallback = 'Kickoff unavailable') {
  if (typeof value !== 'string') return fallback
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? `${hongKongDateTime.format(timestamp)} HKT` : fallback
}
