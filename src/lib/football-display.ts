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

const archiveDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'medium' })

export function formatFixtureTime(kickoff: unknown, day: unknown) {
  const date = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN
  return formatFootballTime(kickoff, Number.isFinite(date) ? `${archiveDate.format(date)} · time unavailable` : undefined)
}
