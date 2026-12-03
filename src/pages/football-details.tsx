import { Navigate, useParams } from 'react-router'
import { useState } from 'react'
import { useFootball } from '@/hooks/use-football'
import type { Fixture, FootballRow } from '@/hooks/use-football'
import { DataCard, EmptyState, PageHeading, PageLink, SectionTabs } from '@/components/football/presentation'
import { FilterSelect } from '@/components/football/filter-select'
import { FootballFeedState, LiveFixtures, LiveTable, SourceCredit } from '@/components/football/live-data'
import { FootballChart } from '@/components/football/football-chart'
import { EntityImage } from '@/components/football/entity-image'
import { PlayerFinancials } from '@/components/financials/player-financials'
import { formatFixtureTime } from '@/lib/football-display'

type Kind = 'leagues' | 'teams' | 'players' | 'matches'
type Match = Fixture & { home_id: number; away_id: number }

const resourceFor = { leagues: 'competitions', teams: 'teams', players: 'players', matches: 'fixtures' }
const source = ['source','Provider'] as const
const citation = ['attribution_url','Attribution'] as const
const teamColumns = [['team','Team'], ['played','Played'], ['goals_for','Goals for'], ['goals_against','Goals against'], ['clean_sheets','Clean sheets'], source] as const
const squadColumns = [['player','Player'], ['shirt_number','No.'], ['position','Position'], ['nationality_code','Nationality'], ['club_name','Listed club'], ['membership_method','Evidence'], source, citation] as const
const playerColumns = [
  ['player','Player'], ['team','Team'], ['competition','Competition'], ['season_label','Season'], ['appearances','Apps'], ['starts','Starts'], ['minutes','Minutes'],
  ['goals','Goals'], ['assists','Assists'], ['goals_per_90','Goals / 90'], ['assists_per_90','Assists / 90'],
  ['goals_percentile','Goal percentile'], ['assists_percentile','Assist percentile'], ['expected_goals','xG'],
  ['expected_assists','xA'], ['passes','Passes'], ['shots','Shots'], ['dribbles','Dribbles'], ['tackles','Tackles'], ['saves','Saves'],
  ['minutes_method','Minutes method'], ['methodology','Method'], source, ['last_updated','Updated (HKT)'], citation,
  ['assists_url','Assist source'], ['minutes_url','Minutes source'], ['rate_goals_url','Goals / 90 numerator source'], ['rate_assists_url','Assists / 90 numerator source'],
] as const
const matchLogColumns = [
  ['kickoff_at','Kickoff (HKT)'], ['match','Match'], ['competition','Competition'], ['season_label','Season'], ['score','Score'],
  ['minutes','Minutes'], ['events','Events'], ['minutes_method','Minutes method'], source,
] as const
const fixtureColumns = [['home','Home'],['home_goals','HG'],['away_goals','AG'],['away','Away'],['kickoff_at','Kickoff (HKT)'], source] as const
const standingsColumns = [
  ['rank','Rank'],['team','Team'],['played','Played'],['won','W'],['drawn','D'],['lost','L'],['goals_for','GF'],
  ['goals_against','GA'],['goal_difference','GD'],['points','Points'],['methodology','Method'], source,
] as const

function LeagueDetails({ id }: { id: number }) {
  const feed = useFootball<FootballRow>('seasons', { competition_id: id, limit: 50 })
  const [selected, setSelected] = useState('')
  const season = selected || String(feed.rows[0]?.id ?? '')
  return (
    <FootballFeedState {...feed}>
      {season ? (
        <div className="space-y-4">
          <div className="max-w-xs"><FilterSelect label="Season" value={season} onChange={setSelected}
            options={feed.rows.map((row) => [String(row.id), String(row.season_label ?? row.season_key)] as const)} /></div>
          <SectionTabs label="Competition views" sections={[
            { id: 'fixtures', label: 'Fixtures', content: <DataCard title="Fixture archive"><LiveTable resource="fixtures" filters={{season_id:season}} label="Season fixtures" columns={fixtureColumns} empty="No fixtures in this season archive" /></DataCard> },
            { id: 'results', label: 'Results', content: <DataCard title="Historical results"><LiveTable resource="results" filters={{season_id:season}} label="Season results" columns={fixtureColumns} empty="No scored results in this season archive" /></DataCard> },
            { id: 'standings', label: 'Standings', content: <DataCard title="Season standings"><p className="mb-3 text-sm text-muted-foreground">Calculated tables use available regular season results and sort by points, goal difference and goals scored. They can differ from official tables because of league tie breakers, deductions or missing results.</p><LiveTable resource="standings" filters={{season_id:season}} label="Season standings" columns={standingsColumns} empty="No official table or qualifying regular season schedule available" pageSize={30} /></DataCard> },
            { id: 'players', label: 'Player statistics', content: <LeagueLeaders season={season} /> },
            { id: 'statistics', label: 'Team statistics', content: <DataCard title="Team statistics"><p className="mb-3 text-sm text-muted-foreground">Totals reflect scored matches in the archive. Advanced fields depend on the source.</p><LiveTable resource="team-statistics" filters={{season_id:season}} label="Team statistics" columns={teamColumns} empty="No team statistics available" /></DataCard> },
          ]} />
        </div>
      ) : <EmptyState title="No seasons available" />}
    </FootballFeedState>
  )
}

function LeagueLeaders({ season }: { season: string }) {
  const [metric, setMetric] = useState('goals')
  return <DataCard title="Player statistics">
    <div className="mb-3 max-w-xs"><FilterSelect label="Leaderboard" value={metric} onChange={setMetric}
      options={[[ 'goals','Goals' ],[ 'assists','Assists' ],[ 'all','All published statistics' ]]} /></div>
    <p className="mb-3 text-sm text-muted-foreground">These leaders are based on the available player records. League wide coverage varies.</p>
    <LiveTable resource="player-statistics" filters={{ season_id:season, leader:metric==='all' ? undefined : metric }}
      label="Season player statistics" columns={playerColumns} empty="No verified observations for this season and metric" />
  </DataCard>
}

function TeamDetails({ id }: { id: number }) {
  const seasons = useFootball<FootballRow>('team-seasons', { team_id:id, limit:50 })
  const [selected, setSelected] = useState('')
  const season = selected || String(seasons.rows[0]?.season_id ?? '')
  const recent = useFootball<Match>('results', { team_id:id, limit:10, season_id:season }, Boolean(season))
  const chart = recent.rows.slice().reverse().flatMap((match) => {
    const goals = match.home_id === id ? match.home_goals : match.away_goals
    return goals === null ? [] : [{ label: match.home_id === id ? match.away : match.home, value:goals }]
  })
  const form = recent.rows.slice(0,5).map((match) => {
    if (match.home_goals === null || match.away_goals === null) return '—'
    const delta = (match.home_goals-match.away_goals)*(match.home_id === id ? 1 : -1)
    return delta > 0 ? 'W' : delta < 0 ? 'L' : 'D'
  })
  const filters = { team_id:id, season_id:season }
  return <FootballFeedState {...seasons}>
    {season ? <>
      <div className="max-w-xs"><FilterSelect label="Team season" value={season} onChange={setSelected}
        options={seasons.rows.map(row => [String(row.season_id), `${row.competition} · ${row.season_key}`] as const)} /></div>
      <SectionTabs label="Team views" sections={[
        { id:'overview',label:'Overview',content:<div className="grid gap-4 lg:grid-cols-2">
          <DataCard title="Recent form"><FootballFeedState {...recent}>
            {form.length ? <p className="mb-4 text-sm font-semibold" aria-label="Newest results first">{form.join(' · ')}</p> : null}
            <FootballChart label="Goals scored in last ten covered matches" data={chart} emptyTitle="No scored matches available" />
          </FootballFeedState></DataCard>
          <DataCard title="Home and away performance"><LiveTable resource="team-splits" filters={filters} label="Home and away performance"
            columns={[[ 'side','Venue' ],[ 'played','Played' ],[ 'won','W' ],[ 'drawn','D' ],[ 'lost','L' ],[ 'goals_for','GF' ],[ 'goals_against','GA' ],[ 'clean_sheets','CS' ],source]} empty="No scored matches for this team and season" /></DataCard>
        </div> },
        { id:'squad',label:'Squad',content:<DataCard title="Season squad"><p className="mb-3 text-sm text-muted-foreground">Squad snapshots may omit players who moved during the season.</p><LiveTable resource="squads" filters={filters} label="Season squad" columns={squadColumns} empty="No redistributable squad linked to this team and season" pageSize={30} /></DataCard> },
        { id:'matches',label:'Matches',content:<div className="grid gap-4 lg:grid-cols-2">
          <DataCard title="Upcoming fixtures"><LiveFixtures filters={{ ...filters, upcoming:1 }} /></DataCard>
          <DataCard title="Results"><LiveTable resource="results" filters={filters} label="Team results" columns={fixtureColumns} empty="No scored results for this team and season" /></DataCard>
        </div> },
        { id:'statistics',label:'Statistics',content:<DataCard title="Season attack and defence"><LiveTable resource="team-statistics" filters={filters}
          label="Season team statistics" columns={[...teamColumns,[ 'expected_goals','Expected goals' ],[ 'methodology','Method' ]]} empty="No season statistics available" /></DataCard> },
      ]}/>
    </> : <EmptyState title="No season records available" />}
  </FootballFeedState>
}

function PlayerDetails({ id, row }: { id:number; row:FootballRow }) {
  const roster = useFootball<FootballRow>('squads',{player_id:id,limit:50})
  const [season, setSeason] = useState('')
  const stats = useFootball<FootballRow>('player-statistics',{player_id:id,limit:50})
  const activity = [...roster.rows,...stats.rows].sort((a,b) => Number(b.start_year)-Number(a.start_year))
  const seasonOptions = new Map(activity.map(item => {
    const label = item.season_label ?? item.season_key
    return [String(item.season_id), item.competition ? `${item.competition} · ${label}` : String(label)]
  }))
  const recent = activity.find(item => item.team)
  const birth = typeof row.born_on === 'string' ? row.born_on : ''
  const today = new Intl.DateTimeFormat('sv-SE',{ timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date())
  const age = birth ? Number(today.slice(0,4)) - Number(birth.slice(0,4)) - Number(today.slice(5)<birth.slice(5)) : null
  const positions: Record<string,string> = { gk:'Goalkeeper', df:'Defender', mf:'Midfielder', fw:'Forward' }
  const position = typeof row.primary_position==='string' ? positions[row.primary_position] ?? row.primary_position : null
  const profile = [
    ['Age', age], ['Nationality',row.nationality_code], ['Position',position],
    ['Listed club',recent?.team], ['Height',row.height_cm ? `${row.height_cm} cm` : null],
  ] as const
  return <>
    <DataCard title="Player profile">
      <div className="flex flex-wrap items-start gap-4">
        <EntityImage kind="players" row={row} />
        <div className="min-w-0 flex-1 basis-48">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {profile.map(([label,value]) => <div className="min-w-0 break-words" key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm">{value ?? 'Unavailable'}</dd></div>)}
          </dl>
          {recent && <p className="mt-3 text-xs text-muted-foreground">Club snapshot: {recent.season_label ?? recent.season_key}. Transfers may have occurred since publication.</p>}
          {row.height_cm && row.height_url && <a className="mt-2 inline-block text-xs underline" href={String(row.height_url)}>Height source: {row.height_source}</a>}
        </div>
      </div>
    </DataCard>
    <SectionTabs label="Player data views" sections={[
      { id:'statistics',label:'Statistics',content:<DataCard title="Player statistics">
        {seasonOptions.size > 1 && <div className="mb-3 max-w-xs">
          <FilterSelect label="Player season" value={season} onChange={setSeason}
            options={[[ '', 'All seasons' ], ...seasonOptions]} />
        </div>}
        <p className="mb-3 text-sm text-muted-foreground">Per 90 values require recorded minutes. Percentiles require at least 20 players in the same position, season and source with at least 450 minutes.</p>
        <LiveTable resource="player-statistics" filters={{player_id:id,season_id:season || undefined}} label="Player statistics" columns={playerColumns} empty="No published player statistics available" />
      </DataCard> },
      { id:'matches',label:'Match log',content:<DataCard title="Player match log">
        <LiveTable resource="player-match-log" filters={{player_id:id}} label="Player match log" columns={matchLogColumns} empty="No verified match appearances or events available" />
      </DataCard> },
      { id:'squads',label:'Squad history',content:<DataCard title="Squad history"><LiveTable resource="squads" filters={{player_id:id}} label="Squad history" columns={[[ 'season_label','Season' ],[ 'competition','Competition' ],[ 'team','Team' ],...squadColumns.slice(1)]} empty="No verified squad entries available" /></DataCard> },
      { id:'financials',label:'Financials',content:<PlayerFinancials/> },
    ]}/>
  </>
}

function HeadToHead({ home, away }: { home:number; away:number }) {
  const filters = { team_id:home, opponent_id:away }
  const feed = useFootball<Match>('results',{...filters,limit:50},Boolean(home&&away))
  let homeWins = 0
  let awayWins = 0
  let draws = 0
  for (const item of feed.rows) {
    if (item.home_goals === null || item.away_goals === null) continue
    const delta = (item.home_goals-item.away_goals)*(item.home_id===home?1:-1)
    if (delta>0) homeWins++
    else if (delta<0) awayWins++
    else draws++
  }
  return <DataCard title="Head-to-head">
    <FootballFeedState {...feed}>
      {feed.rows.length ? <p className="mb-3 text-sm">{homeWins} home team wins · {draws} draws · {awayWins} away team wins. Based on {feed.hasMore ? 'the latest ' : ''}{feed.rows.length} archived {feed.rows.length===1 ? 'meeting' : 'meetings'} with a score. Shoot-out outcomes are excluded.</p> : null}
    </FootballFeedState>
    <LiveTable resource="results" filters={filters} label="Head-to-head results" columns={fixtureColumns} empty="No archived meetings between these teams" />
  </DataCard>
}

function MatchDetails({ id,row }: { id:number; row:FootballRow }) {
  const match = { match_id:id }
  return <>
    <DataCard title="Match score"><p>{row.home_goals == null || row.away_goals == null ? 'Score unavailable' : `${row.home_goals} - ${row.away_goals}`}</p></DataCard>
    <SectionTabs label="Match analysis" sections={[
      { id:'overview',label:'Overview',content:<DataCard title="Goal events"><LiveTable resource="goal-events" filters={match} label="Goal events" columns={[[ 'minute','Minute' ],[ 'added_minute','Added time' ],[ 'event_type','Type' ],[ 'detail','Details' ],source]} empty="No goal events available" /></DataCard> },
      { id:'timeline',label:'Timeline',content:<DataCard title="Match timeline"><LiveTable resource="timeline" filters={match} label="Match timeline" columns={[[ 'minute','Minute' ],[ 'added_minute','Added time' ],[ 'event_type','Event' ],[ 'team','Team' ],[ 'detail','Details' ],source]} empty="No timeline events available" /></DataCard> },
      { id:'lineups',label:'Lineups',content:<DataCard title="Lineups"><p className="mb-3 text-sm text-muted-foreground">Shirt numbers and positions may come from the same tournament's squad list.</p><LiveTable resource="lineups" filters={match} label="Match lineups" columns={[[ 'team','Team' ],[ 'player','Player' ],[ 'lineup_role','Role' ],[ 'shirt_number','Squad No.' ],[ 'position','Listed position' ],source]} empty="No licensed lineup recorded" pageSize={50}/></DataCard> },
      { id:'statistics',label:'Statistics',content:<div className="space-y-4">
        <DataCard title="Team match statistics"><LiveTable resource="match-team-statistics" filters={match} label="Match statistics" columns={[[ 'team','Team' ],[ 'formation','Formation' ],[ 'shots','Shots' ],[ 'possession_pct','Possession %' ],[ 'expected_goals','xG' ],source]} empty="No team match statistics or formations available" /></DataCard>
        <DataCard title="Player match statistics"><LiveTable resource="match-player-statistics" filters={match} label="Player match statistics" columns={[[ 'player','Player' ],[ 'team','Team' ],[ 'minutes','Minutes' ],[ 'minutes_method','Minutes method' ],[ 'goals','Goals' ],[ 'assists','Assists' ],source]} empty="No licensed player match statistics available" /></DataCard>
      </div> },
      { id:'shots',label:'Shot map',content:<DataCard title="Shot map" empty="No licensed shot coordinates are available for this match" /> },
      { id:'h2h',label:'Head-to-head',content:<HeadToHead home={Number(row.home_id)} away={Number(row.away_id)} /> },
    ]}/>
  </>
}

export function FootballDetails({ kind }: { kind: Kind }) {
  const { id } = useParams()
  const valid = /^[1-9][0-9]{0,8}$/.test(id ?? '')
  const numeric = Number(id)
  const feed = useFootball<FootballRow>(resourceFor[kind], { id, limit: 1 }, valid)
  const row = feed.rows[0]
  const redirect = useFootball<FootballRow>('player-redirects', { id, limit:1 },
    kind === 'players' && valid && !row && !feed.loading && !feed.error)
  if (redirect.rows[0]?.player_id) return <Navigate replace to={`/players/${redirect.rows[0].player_id}`} />
  const title = kind === 'matches' && row ? `${row.home} vs ${row.away}` : String(row?.name ?? 'Football details')
  return (
    <div className="space-y-4">
      <PageLink to={`/${kind}`}>Back to {kind}</PageLink>
      <PageHeading title={title} description={row && kind === 'matches' ? formatFixtureTime(row.kickoff_at,row.match_date) : 'Explore available records and source attribution.'} />
      <FootballFeedState {...feed}>
        {row ? <>
          {(kind === 'teams' || kind === 'leagues') && <EntityImage kind={kind} row={row} />}
          {row.source && <p className="text-xs text-muted-foreground">Data source <SourceCredit source={String(row.source)} /></p>}
          {kind === 'leagues' && <LeagueDetails key={numeric} id={numeric} />}
          {kind === 'teams' && <TeamDetails key={numeric} id={numeric} />}
          {kind === 'players' && <PlayerDetails key={numeric} id={numeric} row={row} />}
          {kind === 'matches' && <MatchDetails id={numeric} row={row} />}
        </> : <FootballFeedState {...redirect}><EmptyState title="Record unavailable" /></FootballFeedState>}
      </FootballFeedState>
    </div>
  )
}
