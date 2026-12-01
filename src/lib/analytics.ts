export const positions = [
  ['', 'All positions'], ['gk', 'Goalkeeper'], ['df', 'Defender'],
  ['mf', 'Midfielder'], ['fw', 'Forward'],
] as const

export const metricGroups = [
  { id: 'scoring', label: 'Scoring', metrics: ['Goals', 'Expected goals', 'Shots on target'] },
  { id: 'creativity', label: 'Creativity', metrics: ['Assists', 'Expected assists', 'Chances created'] },
  { id: 'passing', label: 'Passing', metrics: ['Completed passes', 'Pass completion %'] },
  { id: 'dribbling', label: 'Dribbling', metrics: ['Successful take-ons', 'Take-on success %'] },
  { id: 'defending', label: 'Defending', metrics: ['Tackles won', 'Interceptions'] },
  { id: 'progression', label: 'Progression', metrics: ['Progressive passes', 'Progressive carries'] },
] as const

export const rankingPresets = {
  balanced: { label: 'Balanced', weights: [20, 20, 20, 20, 20, 20] },
  gk: { label: 'Goalkeeper', weights: [0, 0, 30, 0, 55, 15] },
  df: { label: 'Defender', weights: [5, 5, 20, 5, 45, 20] },
  mf: { label: 'Midfielder', weights: [10, 20, 25, 10, 10, 25] },
  fw: { label: 'Forward', weights: [40, 20, 10, 15, 5, 10] },
} as const

export function normalizeWeights(weights: number[]) {
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  if (!total) return weights.map(() => 0)
  const exact = weights.map((weight) => 100 * weight / total)
  const rounded = exact.map(Math.floor)
  const remainder = 100 - rounded.reduce((sum, weight) => sum + weight, 0)
  exact.map((value, index) => ({ index, fraction: value - rounded[index] }))
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, remainder)
    .forEach(({ index }) => { rounded[index] += 1 })
  return rounded
}
