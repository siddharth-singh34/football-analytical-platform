export function scoreLabel(row: { home_goals: number | null; away_goals: number | null }) {
  return row.home_goals === null || row.away_goals === null ? 'Score unavailable' : `${row.home_goals} - ${row.away_goals}`
}
