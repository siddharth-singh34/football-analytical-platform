import { createRoot } from 'react-dom/client'
import '@/index.css'
import ComparisonChart from '@/components/analytics/comparison-chart'
import RechartsPlot from '@/components/football/recharts-plot'
import { StatTable } from '@/components/football/stat-table'

const rows = [
  { metric: 'Axis A', first: 20, second: 30 },
  { metric: 'Axis B', first: 35, second: 5 },
  { metric: 'Axis C', first: 15, second: 25 },
]
const series = [
  { id: 'first', label: 'Series A', color: 'var(--chart-1)' },
  { id: 'second', label: 'Series B', color: 'var(--chart-2)' },
]

createRoot(document.getElementById('fixture')!).render(
  <main style={{ padding: 16 }}>
    <section aria-label="Radar fixture"><ComparisonChart rows={rows} series={series} kind="radar" percentile /></section>
    <section aria-label="Bar fixture"><ComparisonChart rows={rows} series={series} kind="bars" percentile /></section>
    <RechartsPlot label="Line fixture" data={rows.map(({ metric, first }) => ({ label: metric, value: first }))} />
    <StatTable label="Numeric sort fixture" rows={rows} columns={[[ 'metric', 'Axis' ], [ 'first', 'Series A' ], [ 'second', 'Series B' ]]} empty="No test values" />
  </main>,
)
