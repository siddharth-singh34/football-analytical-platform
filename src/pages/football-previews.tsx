import type { ReactNode } from 'react'
import { PlayerFinancials } from '@/components/financials/player-financials'
import { CalendarDays, ChevronLeft, Shield, Trophy, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { FilterSelect } from '@/components/football/filter-select'
import { FootballChart, PercentileBars } from '@/components/football/football-chart'
import { FootballPitch } from '@/components/football/football-pitch'
import { DataCard, PageLink, SectionTabs } from '@/components/football/presentation'
import { StatTable } from '@/components/football/stat-table'
import { standingsColumns } from '@/lib/stat-columns'

function PreviewHeader({ back, title, icon: Icon, image, children, actions }: {
  back: readonly [path: string, label: string]
  title: string
  icon: typeof Shield
  image?: { src: string; alt: string }
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <>
      <Button variant="ghost" asChild className="justify-self-start px-0 text-muted-foreground">
        <Link to={back[0]}><ChevronLeft aria-hidden="true" /> All {back[1]}</Link>
      </Button>
      <header className="flex flex-wrap items-center gap-4 rounded-xl border bg-card/85 p-4 sm:p-6">
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-sidebar-accent text-sidebar-accent-foreground sm:size-20">
          {image ? <img src={image.src} alt={image.alt} className="size-full object-contain" /> : <Icon aria-hidden="true" className="size-7" />}
        </span>
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-xs font-semibold text-primary-text">Layout preview</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          {children}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
    </>
  )
}

function ProfileFilters({ competition = false }: { competition?: boolean }) {
  return (
    <div className="grid w-full gap-3 sm:max-w-sm sm:grid-cols-2">
      <FilterSelect label="Season" options={[[ '', 'All seasons' ]]} />
      {competition && <FilterSelect label="Competition" options={[[ '', 'All competitions' ]]} />}
    </div>
  )
}

function MissingFields({ labels }: { labels: string[] }) {
  return (
    <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
      {labels.map((label) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-sm">Unavailable</dd>
        </div>
      ))}
    </dl>
  )
}

function TrendCard({ title, radar = false }: { title: string; radar?: boolean }) {
  return <DataCard title={title}><FootballChart label={title} data={[]} kind={radar ? 'radar' : 'trend'} /></DataCard>
}

function PitchCard({ title, message }: { title: string; message: string }) {
  return (
    <DataCard title={title}>
      <figure className="mx-auto max-w-xl">
        <FootballPitch label={`${title}, empty football pitch`} />
        <figcaption className="mt-2 text-xs text-muted-foreground">{message}</figcaption>
      </figure>
    </DataCard>
  )
}

const panelGrid = 'grid min-w-0 gap-4 xl:grid-cols-2'
const matchColumns = [['date', 'Date'], ['home', 'Home'], ['score', 'Score'], ['away', 'Away']] as const

function MatchTable({ title = 'Matches' }: { title?: string }) {
  return <DataCard title={title}><StatTable label={title} columns={matchColumns} empty="No matches available" /></DataCard>
}

export function PlayerPreview() {
  const statistics = (
    <div className={panelGrid}>
      <TrendCard title="Performance radar" radar />
      <DataCard title="Percentile comparison"><PercentileBars data={[]} /></DataCard>
    </div>
  )

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <PreviewHeader back={['/players', 'players']} title="Player profile" icon={UserRound} actions={
        <>
          <PageLink to="/compare">Compare player</PageLink>
          <PageLink to="?tab=similar">Find similar players</PageLink>
        </>
      }>
        <MissingFields labels={['Nationality', 'Position', 'Club']} />
      </PreviewHeader>
      <ProfileFilters competition />
      <SectionTabs label="Player profile views" sections={[
        { id: 'overview', label: 'Overview', content: <div className={panelGrid}><DataCard title="Key statistics" empty="No player statistics available" /><TrendCard title="Performance radar" radar /></div> },
        { id: 'statistics', label: 'Statistics', content: statistics },
        { id: 'career', label: 'Career', content: <div className={panelGrid}><TrendCard title="Career progression" /><DataCard title="Career history" empty="No career records available" /></div> },
        { id: 'matches', label: 'Matches', content: <MatchTable title="Player matches" /> },
        { id: 'financials', label: 'Financials', content: <PlayerFinancials /> },
        { id: 'similar', label: 'Similar Players', content: <DataCard title="Similar players" empty="Player metrics are required to find similar profiles" /> },
      ]} />
    </div>
  )
}

export function TeamPreview() {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <PreviewHeader back={['/teams', 'teams']} title="Team profile" icon={Shield}>
        <MissingFields labels={['Country', 'Competition', 'Stadium', 'Founded']} />
      </PreviewHeader>
      <ProfileFilters />
      <SectionTabs label="Team profile views" sections={[
        { id: 'overview', label: 'Overview', content: <div className={panelGrid}><DataCard title="Club information" empty="No club information available" /><TrendCard title="Performance trend" /></div> },
        { id: 'squad', label: 'Squad', content: <DataCard title="First-team squad"><StatTable label="Squad" columns={[[ 'number', 'No.' ], [ 'name', 'Player' ], [ 'position', 'Position' ], [ 'nationality', 'Nationality' ]]} empty="No squad records available" /></DataCard> },
        { id: 'matches', label: 'Matches', content: <MatchTable title="Team fixtures and results" /> },
        { id: 'statistics', label: 'Statistics', content: <div className="grid min-w-0 grid-cols-1 gap-4"><DataCard title="Season statistics" empty="No season statistics available" /><div className={panelGrid}><DataCard title="Home performance" empty="No home performance data available" /><DataCard title="Away performance" empty="No away performance data available" /></div></div> },
        { id: 'tactics', label: 'Tactics', content: <div className={panelGrid}><DataCard title="Formations" empty="No formations available" /><PitchCard title="Tactical pitch" message="Player positions will appear here when formation data is available." /></div> },
        { id: 'history', label: 'History', content: <DataCard title="Club history" empty="No club history available" /> },
      ]} />
    </div>
  )
}

export function MatchPreview() {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <PreviewHeader back={['/matches', 'matches']} title="Match details" icon={CalendarDays} />
      <div aria-label="Match score unavailable" className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border bg-card/85 p-4 text-center text-sm font-semibold sm:p-6">
        <span>Home team</span>
        <span className="rounded-lg border bg-background px-3 py-2 text-xs text-muted-foreground">Score unavailable</span>
        <span>Away team</span>
      </div>
      <SectionTabs label="Match detail views" sections={[
        { id: 'overview', label: 'Overview', content: <div className={panelGrid}><DataCard title="Match information" empty="No kick-off, venue, or competition information available" /><DataCard title="Match timeline" empty="No match events available" /></div> },
        { id: 'lineups', label: 'Lineups', content: <div className={panelGrid}><PitchCard title="Starting lineups" message="Starting positions will appear when lineup data is available." /><DataCard title="Substitutes" empty="No substitutes available" /></div> },
        { id: 'statistics', label: 'Statistics', content: <DataCard title="Match statistics"><StatTable label="Match statistics" columns={[[ 'metric', 'Metric' ], [ 'home', 'Home' ], [ 'away', 'Away' ]]} empty="No match statistics available" /></DataCard> },
        { id: 'shots', label: 'Shot Map', content: <PitchCard title="Shot map" message="Shot locations will appear when event data is available." /> },
        { id: 'head-to-head', label: 'Head-to-Head', content: <MatchTable title="Previous meetings" /> },
      ]} />
    </div>
  )
}

export function LeaguePreview() {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <PreviewHeader back={['/leagues', 'leagues']} title="Competition profile" icon={Trophy} />
      <ProfileFilters />
      <SectionTabs label="Competition views" sections={[
        { id: 'standings', label: 'Standings', content: <DataCard title="League standings"><StatTable label="League standings" columns={standingsColumns} empty="No league standings available" /></DataCard> },
        { id: 'fixtures', label: 'Fixtures', content: <MatchTable title="Competition fixtures" /> },
        { id: 'player-stats', label: 'Player Stats', content: <DataCard title="Player statistics"><StatTable label="Player statistics" columns={[[ 'player', 'Player' ], [ 'club', 'Club' ], [ 'minutes', 'Minutes' ], [ 'goals', 'Goals' ], [ 'assists', 'Assists' ]]} empty="No player statistics available" /></DataCard> },
        { id: 'team-stats', label: 'Team Stats', content: <DataCard title="Team statistics"><StatTable label="Team statistics" columns={[[ 'team', 'Team' ], [ 'played', 'Played' ], [ 'goals', 'Goals for' ], [ 'conceded', 'Goals against' ]]} empty="No team statistics available" /></DataCard> },
        { id: 'history', label: 'History', content: <DataCard title="Competition history" empty="No competition history available" /> },
      ]} />
    </div>
  )
}
