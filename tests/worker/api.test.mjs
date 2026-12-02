import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
import worker, { queryFor } from '../../worker/index.mjs'

const env = { SUPABASE_URL: 'https://project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' }
const request = (path, options) => new Request('https://app.example/api/v1/' + path, options)

test('results enforce completed scored records and bounded deterministic pagination', () => {
  const query = queryFor(new URL(request('results?team_id=3&page=2&limit=5').url), 'results', env.SUPABASE_URL)
  const params = query.upstream.searchParams
  assert.equal(params.get('or'), '(home_id.eq.3,away_id.eq.3)')
  assert.equal(params.get('status'), 'eq.finished')
  assert.equal(params.get('home_goals'), 'not.is.null')
  assert.equal(params.get('offset'), '5')
  assert.equal(params.get('limit'), '6')
})

test('rejects unsupported routes, methods, duplicate parameters and injected search syntax', async () => {
  assert.equal((await worker.fetch(request('secret'), env)).status, 404)
  assert.equal((await worker.fetch(request('teams', { method: 'POST' }), env)).status, 405)
  for (const path of ['teams?limit=999', 'teams?page=1&page=2', 'teams?q=a*,id.eq.1', 'players?select=*']) {
    assert.equal((await worker.fetch(request(path), env)).status, 400)
  }
})

test('uses publishable key only, reports pagination and suppresses upstream errors', async () => {
  const fake = mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(typeof url, 'string')
    assert.equal(new URL(url).host, 'project.supabase.co')
    assert.equal(options.headers['Accept-Profile'], 'football_api')
    assert.equal(options.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY)
    assert.equal(options.redirect, 'manual')
    return Response.json([{ id: 1 }, { id: 2 }])
  })
  try {
    const result = await worker.fetch(request('teams?limit=1'), env)
    assert.deepEqual(await result.json(), {data:[{id:1}], page:1, limit:1, hasMore:true})
    fake.mock.mockImplementation(async () => new Response('private error text', { status: 500 }))
    const failed = await worker.fetch(request('teams'), env)
    assert.equal(failed.status, 502)
    assert.doesNotMatch(await failed.text(), /private error/)
    fake.mock.mockImplementation(async () => Response.json({ code: 'PGRST106', message: 'private schema details' }, { status: 406 }))
    const missingSchema = await worker.fetch(request('teams'), env)
    assert.deepEqual(await missingSchema.json(), { error: 'Football data temporarily unavailable', code: 'DATA_SCHEMA_UNAVAILABLE' })
  } finally { fake.mock.restore() }
})

test('search returns matching real player, team, and competition records', async () => {
  const paths = []
  const fake = mock.method(globalThis, 'fetch', async (url, options) => {
    paths.push(new URL(url).pathname)
    assert.equal(options.headers['Accept-Profile'], 'football_api')
    assert.equal(options.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY)
    const view = new URL(url).pathname.split('/').at(-1)
    return Response.json([{ id: paths.length, name: `${view} result` }])
  })
  try {
    const response = await worker.fetch(request('search?q=arsenal&limit=8'), env)
    assert.equal(response.status, 200)
    assert.deepEqual((await response.json()).data.map(({ type }) => type), ['player','team','league'])
    assert.equal(paths.length, 3)
  } finally { fake.mock.restore() }
})

test('retries a transient connection error with the same deadline', async () => {
  let signal
  let calls = 0
  const fake = mock.method(globalThis, 'fetch', async (_url, options) => {
    if (++calls === 1) {
      signal = options.signal
      throw new TypeError('Network connection lost')
    }
    assert.equal(options.signal, signal)
    return Response.json([{ id: 1 }])
  })
  try {
    assert.equal((await worker.fetch(request('teams'), env)).status, 200)
    assert.equal(calls, 2)
  } finally { fake.mock.restore() }
})

test('search rejects short, repeated, and unsupported query parameters', async () => {
  for (const path of ['search?q=a', 'search?q=arsenal&q=chelsea', 'search?q=arsenal&offset=2']) {
    assert.equal((await worker.fetch(request(path), env)).status, 400)
  }
})

test('player statistics can be filtered by player ID', () => {
  const query = queryFor(new URL(request('player-statistics?player_id=82').url), 'player-statistics', env.SUPABASE_URL)
  assert.equal(query.upstream.searchParams.get('player_id'), 'eq.82')
})

test('match dates use the view’s Hong Kong day or sourced archive date', () => {
  for (const entity of ['fixtures', 'results']) {
    const query = queryFor(new URL(request(`${entity}?date=2026-07-19`).url), entity, env.SUPABASE_URL)
    assert.equal(query.upstream.searchParams.get('match_date'), 'eq.2026-07-19')
    assert.equal(query.upstream.searchParams.has('kickoff_at'), false)
  }
  const upcoming = queryFor(new URL(request('fixtures?upcoming=1&date=2026-07-19').url), 'fixtures', env.SUPABASE_URL)
  assert.equal(upcoming.upstream.searchParams.getAll('kickoff_at').length, 1)
  assert.throws(() => queryFor(new URL(request('fixtures?date=2026-02-30').url), 'fixtures', env.SUPABASE_URL))
})

test('match logs require a player and return source-attributed dates and linked IDs', async () => {
  assert.equal((await worker.fetch(request('player-match-log'), env)).status, 400)
  assert.equal((await worker.fetch(request('player-redirects'), env)).status, 400)
  const record = {player_id:82,match_id:20,competition:'Premier League',season_label:'2025/26',
    minutes:72,events:'66′ Goal',source:'openfootball'}
  const fake = mock.method(globalThis,'fetch',async (url) => {
    const target = new URL(url)
    assert.equal(target.pathname,'/rest/v1/player_match_log')
    assert.equal(target.searchParams.get('player_id'),'eq.82')
    assert.equal(target.searchParams.get('season_id'),'eq.9')
    assert.match(target.searchParams.get('order'),/^match_date\.desc/)
    return Response.json([record])
  })
  try {
    const response = await worker.fetch(request('player-match-log?player_id=82&season_id=9'),env)
    assert.deepEqual((await response.json()).data,[record])
  } finally { fake.mock.restore() }
})

test('head-to-head includes both home and away and leaderboards require a season', () => {
  const matches = queryFor(new URL(request('results?team_id=8&opponent_id=19').url), 'results', env.SUPABASE_URL)
  assert.equal(matches.upstream.searchParams.get('or'), '(and(home_id.eq.8,away_id.eq.19),and(home_id.eq.19,away_id.eq.8))')
  assert.throws(() => queryFor(new URL(request('results?opponent_id=19').url), 'results', env.SUPABASE_URL))
  assert.throws(() => queryFor(new URL(request('player-statistics?leader=goals').url), 'player-statistics', env.SUPABASE_URL))
  const leaders = queryFor(new URL(request('player-statistics?season_id=7&leader=assists').url), 'player-statistics', env.SUPABASE_URL)
  assert.match(leaders.upstream.searchParams.get('order'), /^assists\.desc/)
  assert.equal(leaders.upstream.searchParams.get('assists'), 'not.is.null')
})

test('statistics filters are bounded and permit a zero-minute threshold', () => {
  const query = queryFor(new URL(request('player-statistics?competition_id=10&position=mf&minimum_minutes=0').url), 'player-statistics', env.SUPABASE_URL)
  assert.equal(query.upstream.searchParams.get('competition_id'), 'eq.10')
  assert.equal(query.upstream.searchParams.get('primary_position'), 'ilike.mf')
  assert.equal(query.upstream.searchParams.get('minutes'), 'gte.0')
  assert.throws(() => queryFor(new URL(request('player-statistics?minimum_minutes=999999').url), 'player-statistics', env.SUPABASE_URL))
})
