import { ArrowUpRight, ChartNoAxesColumnIncreasing, Scale, Target } from 'lucide-react'
import { Link } from 'react-router'
import { FootballChart } from '@/components/football/football-chart'
import { FootballPitch } from '@/components/football/football-pitch'
import { DataCard, PageLink } from '@/components/football/presentation'
import { FootballFeedState, LiveFixtures, LiveTable } from '@/components/football/live-data'
import { standingsColumns } from '@/lib/stat-columns'
import { useFootball } from '@/hooks/use-football'
import type { FootballRow } from '@/hooks/use-football'

const shortcuts = [
  { label: 'Compare', path: '/compare', icon: Scale },
  { label: 'Rankings', path: '/rankings', icon: ChartNoAxesColumnIncreasing },
  { label: 'Scouting', path: '/scouting', icon: Target },
]

function OverviewStandings() {
  const competition = useFootball<FootballRow>('competitions',{q:'Premier League',limit:1})
  const id = competition.rows[0]?.id
  const seasons = useFootball<FootballRow>('seasons',{competition_id:id ?? undefined,limit:1},Boolean(id))
  const season = seasons.rows[0]
  return <FootballFeedState {...competition}>
    <FootballFeedState {...seasons}>
      {season && <LiveTable resource="standings" filters={{season_id:season.id ?? undefined}}
        label="Premier League standings" columns={[...standingsColumns,['methodology','Method']]}
        empty="No Premier League standings available" />}
    </FootballFeedState>
  </FootballFeedState>
}

export function HomePage() {
  return (
    <div className="space-y-5">
      <section className="grid items-center gap-5 overflow-hidden rounded-xl border bg-card/85 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(13rem,18rem)]">
        <div>
          <p className="mb-2 text-xs font-semibold tracking-widest text-primary-text uppercase">Version 1 · Premier League</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Football overview</h1>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">Explore Premier League clubs, players and matches from 2020/21. Player statistics show verified observations only.</p>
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
        <DataCard title="Recent results" action={<PageLink to="/matches?status=result">View results</PageLink>}><LiveFixtures result /></DataCard>
        <DataCard title="Upcoming fixtures" action={<PageLink to="/matches?status=fixture">View fixtures</PageLink>}><LiveFixtures filters={{ upcoming: 1 }} /></DataCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <DataCard title="League standings" action={<PageLink to="/leagues">League dashboard</PageLink>}>
          <OverviewStandings />
        </DataCard>
        <DataCard title="Player season statistics" action={<PageLink to="/players">Browse players</PageLink>}><LiveTable resource="player-statistics" label="Player season statistics" columns={[[ "player","Player" ],[ "goals","Goals" ],[ "assists","Assists" ]]} empty="No player performance data available" /></DataCard>
      </div>

      <DataCard title="Performance trends"><FootballChart label="Overview performance trends" data={[]} /></DataCard>
    </div>
  )
}
