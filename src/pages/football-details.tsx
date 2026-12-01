import { useParams } from 'react-router'
import { useState } from 'react'
import { useFootball } from '@/hooks/use-football'
import type { FootballRow } from '@/hooks/use-football'
import { DataCard, EmptyState, PageHeading, PageLink, SectionTabs } from '@/components/football/presentation'
import { FilterSelect } from '@/components/football/filter-select'
import { FootballFeedState, LiveFixtures, LiveTable, SourceCredit } from '@/components/football/live-data'
import { PlayerFinancials } from '@/components/financials/player-financials'
import { formatFootballTime } from '@/lib/football-display'

type Kind = 'leagues' | 'teams' | 'players' | 'matches'
const resourceFor = { leagues: 'competitions', teams: 'teams', players: 'players', matches: 'fixtures' }
const sourceColumn = ['source','Provider'] as const
const teamColumns = [['team','Team'], ['played','Played'], ['goals_for','Goals for'], ['goals_against','Goals against'], ['clean_sheets','Clean sheets'], sourceColumn] as const

function LeagueDetails({ id }: { id: number }) {
  const feed = useFootball<FootballRow>('seasons', { competition_id: id })
  const [selected, setSelected] = useState('')
  const season = selected || String(feed.rows[0]?.id ?? '')
  return (
    <FootballFeedState {...feed}>
      {season ? (
        <div className="space-y-4">
          <div className="max-w-xs"><FilterSelect label="Season" value={season} onChange={setSelected}
            options={feed.rows.map((row) => [String(row.id), String(row.season_key)] as const)} /></div>
          <SectionTabs label="Competition views" sections={[
            { id: 'fixtures', label: 'Fixtures', content: <DataCard title="Fixtures"><LiveFixtures filters={{ season_id: season, upcoming: '1' }} /></DataCard> },
            { id: 'results', label: 'Results', content: <DataCard title="Results"><LiveFixtures result filters={{ season_id: season }} /></DataCard> },
            { id: 'standings', label: 'Standings', content: <DataCard title="Official standings"><LiveTable resource="standings" filters={{ season_id: season }} label="Official standings" columns={[[ 'rank','Rank' ],[ 'team','Team' ],[ 'points','Points' ],sourceColumn]} empty="No official standings available" /></DataCard> },
            { id: 'statistics', label: 'Team statistics', content: <DataCard title="Team statistics"><p className="mb-3 text-sm text-muted-foreground">Source totals may be partial and are not official standings.</p><LiveTable resource="team-statistics" filters={{ season_id: season }} label="Team statistics" columns={teamColumns} empty="No team statistics available" /></DataCard> },
          ]} />
        </div>
      ) : <EmptyState title="No seasons available" />}
    </FootballFeedState>
  )
}

export function FootballDetails({ kind }: { kind: Kind }) {
  const { id } = useParams()
  const valid = /^[1-9][0-9]{0,8}$/.test(id ?? '')
  const numeric = Number(id)
  const feed = useFootball<FootballRow>(resourceFor[kind], { id, limit: 1 }, valid)
  const row = feed.rows[0]
  const title = kind === 'matches' && row ? `${row.home} vs ${row.away}` : String(row?.name ?? 'Football details')
  return (
    <div className="space-y-4">
      <PageLink to={`/${kind}`}>Back to {kind}</PageLink>
      <PageHeading title={title} description={row && kind === 'matches' ? formatFootballTime(row.kickoff_at) : 'Explore available records and source attribution.'} />
      <FootballFeedState {...feed}>
        {row ? <>
          {row.source && <p className="text-xs text-muted-foreground">Data source <SourceCredit source={String(row.source)} /></p>}
          {kind === 'leagues' && <LeagueDetails key={numeric} id={numeric} />}
          {kind === 'teams' && <>
            <DataCard title="Recent results"><LiveFixtures result filters={{ team_id: numeric }} /></DataCard>
            <DataCard title="Season statistics"><LiveTable resource="team-statistics" filters={{ team_id: numeric }} label="Season statistics" columns={teamColumns} empty="No team statistics available" /></DataCard>
          </>}
          {kind === 'players' && <SectionTabs label="Player data views" sections={[
            { id: 'statistics', label: 'Statistics', content: <DataCard title="Player statistics"><LiveTable resource="player-statistics" filters={{ player_id: numeric }} label="Player statistics" columns={[[ 'season_id','Season ID' ],[ 'minutes','Minutes' ],[ 'goals','Goals' ],[ 'assists','Assists' ],sourceColumn]} empty="No player statistics available" /></DataCard> },
            { id: 'financials', label: 'Financials', content: <PlayerFinancials /> },
          ]} />}
          {kind === 'matches' && <>
            <DataCard title="Match score"><p>{row.home_goals === null || row.away_goals === null ? 'Score unavailable' : `${row.home_goals} - ${row.away_goals}`}</p></DataCard>
            <DataCard title="Goal events"><LiveTable resource="goal-events" filters={{ match_id: numeric }} label="Goal events" columns={[[ 'minute','Minute' ],[ 'added_minute','Added time' ],[ 'event_type','Type' ],[ 'detail','Details' ],sourceColumn]} empty="No goal events available" /></DataCard>
            <DataCard title="Match statistics"><LiveTable resource="match-team-statistics" filters={{ match_id: numeric }} label="Match statistics" columns={[[ 'team','Team' ],[ 'shots','Shots' ],[ 'possession_pct','Possession %' ],sourceColumn]} empty="No match statistics available" /></DataCard>
          </>}
        </> : <EmptyState title="Record unavailable" />}
      </FootballFeedState>
    </div>
  )
}
