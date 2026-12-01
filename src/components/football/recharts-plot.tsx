import {
  CartesianGrid, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis,
  Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import type { FootballChartProps } from './football-chart'

const tooltipStyle = { background: 'var(--popover)', borderColor: 'var(--border)' }
const axisText = { fill: 'var(--muted-foreground)' }

export default function RechartsPlot({ data, kind, label }: FootballChartProps) {
  return (
    <div role="group" aria-label={label} className="h-56 min-w-0 text-xs">
      <ResponsiveContainer width="100%" height="100%">
        {kind === 'radar' ? (
          <RadarChart data={data} accessibilityLayer>
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis dataKey="label" tick={axisText} />
            <PolarRadiusAxis domain={[0, 100]} />
            <Radar dataKey="value" stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.2} isAnimationActive={false} />
            <Tooltip contentStyle={tooltipStyle} />
          </RadarChart>
        ) : (
          <LineChart data={data} accessibilityLayer>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" tick={axisText} />
            <YAxis width={38} tick={axisText} />
            <Line dataKey="value" stroke="var(--primary)" strokeWidth={2} isAnimationActive={false} />
            <Tooltip contentStyle={tooltipStyle} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}
