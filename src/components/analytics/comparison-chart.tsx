import {
  Bar, BarChart, CartesianGrid, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'

export type ComparisonRow = { metric: string; [slot: string]: string | number }
export type ComparisonSeries = { id: string; label: string; color: string }

export default function ComparisonChart({ rows, series, kind, percentile }: {
  rows: ComparisonRow[]
  series: ComparisonSeries[]
  kind: 'radar' | 'bars'
  percentile: boolean
}) {
  const axis = { fill: 'var(--muted-foreground)' }
  const tooltip = { background: 'var(--popover)', borderColor: 'var(--border)' }
  return (
    <div className="h-72 min-w-0 text-xs">
      <ResponsiveContainer width="100%" height="100%">
        {kind === 'radar' ? (
          <RadarChart data={rows} accessibilityLayer>
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis dataKey="metric" tick={axis} />
            <PolarRadiusAxis domain={percentile ? [0, 100] : [0, 'auto']} tick={axis} />
            {series.map(({ id, label, color }) => <Radar key={id} dataKey={id} name={label} fill={color} stroke={color} fillOpacity={0.12} isAnimationActive={false} />)}
            <Tooltip contentStyle={tooltip} />
          </RadarChart>
        ) : (
          <BarChart data={rows} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="metric" tick={axis} />
            <YAxis width={38} tick={axis} domain={percentile ? [0, 100] : [0, 'auto']} />
            {series.map(({ id, label, color }) => <Bar key={id} dataKey={id} name={label} fill={color} isAnimationActive={false} />)}
            <Tooltip contentStyle={tooltip} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}
