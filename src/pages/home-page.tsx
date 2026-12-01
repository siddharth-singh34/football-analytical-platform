import { ArrowUpRight, ChartNoAxesColumnIncreasing, Scale, Target } from 'lucide-react'
import { Link } from 'react-router'
import { FootballChart } from '@/components/football/football-chart'
import { FootballPitch } from '@/components/football/football-pitch'
import { DataCard, PageLink } from '@/components/football/presentation'
import { StatTable } from '@/components/football/stat-table'
import { standingsColumns } from '@/lib/stat-columns'

const shortcuts = [
  { label: 'Compare', path: '/compare', icon: Scale },
  { label: 'Rankings', path: '/rankings', icon: ChartNoAxesColumnIncreasing },
  { label: 'Scouting', path: '/scouting', icon: Target },
]

export function HomePage() {
  return (
    <div className="space-y-5">
      <section className="grid items-center gap-5 overflow-hidden rounded-xl border bg-card/85 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(13rem,18rem)]">
        <div>
          <p className="mb-2 text-xs font-semibold tracking-widest text-primary-text uppercase">Football Analytics</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Football overview</h1>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">Follow results, fixtures, league standings, and performance from one workspace.</p>
          <nav aria-label="Analytics shortcuts" className="mt-5 flex flex-wrap gap-2">
            {shortcuts.map(({ label, path, icon: Icon }) => (
              <Link key={path} to={path} className="flex items-center gap-2 rounded-lg border bg-background/80 px-3 py-2 text-sm font-medium transition-colors hover:border-primary/60 hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring">
                <Icon aria-hidden="true" className="size-4 text-primary-text" /> {label} <ArrowUpRight aria-hidden="true" className="size-3 text-muted-foreground" />
              </Link>
            ))}
          </nav>
        </div>
        <div className="hidden lg:block"><FootballPitch label="Football pitch illustration" /></div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <DataCard title="Recent results" empty="No recent results available" action={<PageLink to="/matches?status=result">View results</PageLink>} />
        <DataCard title="Upcoming fixtures" empty="No upcoming fixtures available" action={<PageLink to="/matches?status=fixture">View fixtures</PageLink>} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <DataCard title="League standings" action={<PageLink to="/leagues">Browse leagues</PageLink>}>
          <StatTable label="Overview league standings" columns={standingsColumns} empty="No league standings available" />
        </DataCard>
        <DataCard title="Top performers" empty="No player performance data available" action={<PageLink to="/players">Browse players</PageLink>} />
      </div>

      <DataCard title="Performance trends"><FootballChart label="Overview performance trends" data={[]} /></DataCard>
    </div>
  )
}
