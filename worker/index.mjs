const entities = {
  competitions: ['id.asc', ['id'], ['name']],
  seasons: ['start_year.desc,id.asc', ['id', 'competition_id', 'start_year']],
  teams: ['name.asc,id.asc', ['id'], ['name']],
  'competition-teams': ['name.asc,id.asc,source.asc', ['id','competition_id'], ['name']],
  squads: ['start_year.desc,season_id.asc,team_id.asc,player_id.asc,source.asc', ['player_id','team_id','season_id','competition_id'], ['player']],
  'team-seasons': ['start_year.desc,season_id.desc,team_id.asc', ['team_id','season_id']],
  sources: ['code.asc', []],
  players: ['name.asc,id.asc', ['id'], ['name']],
  'player-redirects': ['id.asc', ['id']],
  fixtures: ['match_date.asc.nullslast,kickoff_at.asc.nullslast,id.asc', ['id','season_id','competition_id','home_id','away_id'], ['home','away']],
  results: ['match_date.desc.nullslast,kickoff_at.desc.nullslast,id.desc', ['id','season_id','competition_id','home_id','away_id'], ['home','away']],
  standings: ['as_of.desc,rank.asc.nullslast,season_id.asc,team_id.asc,table_key.asc,source.asc', ['season_id','team_id']],
  'team-statistics': ['start_year.desc,season_id.desc,team_id.asc,source.asc', ['season_id','team_id','competition_id']],
  'player-statistics': ['start_year.desc,season_id.desc,player_id.asc,team_id.asc,source.asc', ['season_id','team_id','player_id','competition_id']],
  'player-match-log': ['match_date.desc.nullslast,kickoff_at.desc.nullslast,match_id.desc,player_id.asc,team.asc', ['player_id','season_id']],
  'match-team-statistics': ['match_id.desc,team_id.asc,source.asc', ['match_id','team_id']],
  'match-player-statistics': ['match_id.desc,player_id.asc,team_id.asc,source.asc', ['match_id','team_id','player_id']],
  'goal-events': ['match_id.desc,minute.asc.nullslast,added_minute.asc.nullslast,event_key.asc,source.asc', ['match_id','team_id','player_id']],
  timeline: ['minute.asc.nullslast,added_minute.asc.nullslast,event_key.asc,source.asc', ['match_id','team_id','player_id']],
  lineups: ['side.desc,lineup_role.desc.nullslast,player.asc,player_id.asc,source.asc', ['match_id','team_id','player_id']],
  'team-splits': ['season_id.desc,team_id.asc,side.asc,source.asc', ['team_id','season_id']],
  search: ['name.asc,id.asc', [], ['name']],
}

const common = { 'X-Content-Type-Options': 'nosniff' }
const error = (message, status, headers, code) =>
  Response.json({ error: message, code }, { status, headers: { ...common, 'Cache-Control': 'no-store', ...headers } })

export function queryFor(url, entity, host) {
  const [order, ids, search] = entities[entity]
  const numeric = (str, maximum) => /^[1-9][0-9]{0,8}$/.test(str) && Number(str) <= maximum
  for (const key of new Set(url.searchParams.keys())) {
    if (url.searchParams.getAll(key).length !== 1) throw new Error('Repeated filter')
  }
  const page = url.searchParams.get('page') ?? '1'
  const limit = url.searchParams.get('limit') ?? '20'
  if (!numeric(page, 2000) || !numeric(limit, 50)) throw new Error('Invalid pagination')
  if (entity === 'player-match-log' && !numeric(url.searchParams.get('player_id'),999999999)) throw new Error('Player is required')
  if (entity === 'player-redirects' && !numeric(url.searchParams.get('id'),999999999)) throw new Error('Player is required')

  const view = entity === 'results' ? 'fixtures' : entity.replaceAll('-', '_')
  const upstream = new URL(`/rest/v1/${view}`, host)
  const params = upstream.searchParams
  params.set('order', order)
  params.set('limit', String(Number(limit) + 1))
  params.set('offset', String((Number(page) - 1) * Number(limit)))

  for (const [key, value] of url.searchParams) {
    if (['page', 'limit'].includes(key)) continue
    if (ids.includes(key) && numeric(value, 999999999)) params.set(key, 'eq.' + value)
    else if (key === 'q' && search && /^[\p{L}\p{N} .'-]{1,60}$/u.test(value.trim())) {
      const token = '*' + value.trim() + '*'
      if (search.length === 1) params.set(search[0], 'ilike.' + token)
      else params.set('or', '(' + search.map(column => column + '.ilike.' + token).join(',') + ')')
    } else if (key === 'team_id' && ['fixtures','results'].includes(entity) && numeric(value, 999999999) && !url.searchParams.has('q')) {
      const opponent = url.searchParams.get('opponent_id')
      if (opponent && !numeric(opponent, 999999999)) throw new Error('Invalid opponent')
      params.set('or', opponent
        ? `(and(home_id.eq.${value},away_id.eq.${opponent}),and(home_id.eq.${opponent},away_id.eq.${value}))`
        : `(home_id.eq.${value},away_id.eq.${value})`)
    } else if (key === 'opponent_id' && ['fixtures','results'].includes(entity) && numeric(value, 999999999) &&
               url.searchParams.has('team_id') && !url.searchParams.has('q')) {
      continue
    } else if (key === 'leader' && entity === 'player-statistics' && ['goals','assists'].includes(value) &&
               numeric(url.searchParams.get('season_id'), 999999999)) {
      params.set('order', `${value}.desc.nullslast,${order}`)
      params.set(value, 'not.is.null')
    } else if (key === 'position' && entity === 'squads' && /^(gk|df|mf|fw)$/.test(value)) {
      params.set('position', 'eq.' + value)
    } else if (key === 'nationality' && entity === 'players' && /^[a-z]{2,3}(?:-[a-z]{3})?$/i.test(value)) {
      params.set('nationality_code', 'ilike.' + value)
    } else if (key === 'position' && entity === 'players' && /^(gk|df|mf|fw)$/.test(value)) {
      params.set('primary_position', 'ilike.' + value)
    } else if (key === 'position' && entity === 'player-statistics' && /^(gk|df|mf|fw)$/.test(value)) {
      params.set('primary_position', 'ilike.' + value)
    } else if (key === 'minimum_minutes' && entity === 'player-statistics' && /^(0|[1-9][0-9]{0,5})$/.test(value) && Number(value) <= 200000) {
      params.set('minutes', 'gte.' + value)
    } else if (key === 'type' && entity === 'competitions' && /^(league|cup)$/.test(value)) {
      params.set('competition_type', 'eq.' + value)
    } else if (key === 'status' && entity === 'fixtures' && ['scheduled','finished','unknown','postponed','cancelled'].includes(value)) {
      params.set('status', 'eq.' + value)
    } else if (key === 'position' && entity === 'players' && /^[a-z]{2,16}$/i.test(value)) {
      params.set('primary_position', 'ilike.' + value)
    } else if (key === 'type' && entity === 'competitions' && ['league','cup'].includes(value)) {
      params.set('competition_type', 'eq.' + value)
    } else if (key === 'date' && ['fixtures','results'].includes(entity)) {
      const day = new Date(value + 'T00:00:00Z')
      if (!/^[2-9][0-9]{3}-\d{2}-\d{2}$/.test(value) ||
          !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) {
        throw new Error('Invalid match date')
      }
      // The database projects kickoffs to Hong Kong dates and retains date-only archive entries.
      params.set('match_date', 'eq.' + value)
    } else if (key === 'upcoming' && entity === 'fixtures' && value === '1') {
      if (!url.searchParams.has('status')) params.set('status', 'in.(scheduled,timed,unknown)')
      params.append('kickoff_at', 'gte.' + new Date(Math.floor(Date.now()/300000)*300000).toISOString())
    } else throw new Error('Invalid filter')
  }
  if (entity === 'results') {
    params.set('status', 'eq.finished')
    params.set('home_goals', 'not.is.null')
    params.set('away_goals', 'not.is.null')
  }
  return { upstream, limit: Number(limit), page: Number(page) }
}

async function fetchRows(query, env) {
  const signal = AbortSignal.timeout(7000)
  const headers = {
    apikey: env.SUPABASE_PUBLISHABLE_KEY.trim(),
    'Accept-Profile': 'football_api',
    Accept: 'application/json',
  }
  let response
  // Retry only failed connections on these read-only requests, within one deadline.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      // Never forward the key to a redirect target.
      response = await fetch(query.upstream.href, { redirect: 'manual', signal, headers })
      break
    } catch {
      if (signal.aborted) break
    }
  }
  if (!response) {
    throw Object.assign(new Error('Could not contact the data gateway'), { code: 'DATA_GATEWAY_UNREACHABLE' })
  }
  if (!response.ok) {
    const failure = new Error('Upstream query failed')
    failure.status = response.status
    const details = await response.json().catch(() => null)
    if (details?.code === 'PGRST106') failure.code = 'DATA_SCHEMA_UNAVAILABLE'
    else if (details?.code === '42501') failure.code = 'DATA_ACCESS_DENIED'
    else if (response.status === 401 || response.status === 403) failure.code = 'DATA_GATEWAY_REJECTED'
    else if (response.status === 429) failure.code = 'DATA_RATE_LIMITED'
    else failure.code = 'DATA_UPSTREAM_ERROR'
    throw failure
  }
  const rows = await response.json().catch(() => null)
  if (!Array.isArray(rows)) {
    throw Object.assign(new Error('Invalid upstream response'), { code: 'DATA_INVALID_RESPONSE' })
  }
  return rows
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    if (request.method !== 'GET') return error('Method not allowed', 405, { Allow: 'GET' })
    const entity = /^\/api\/v1\/([a-z-]+)$/.exec(url.pathname)?.[1]
    const isSearch = entity === 'search'
    if (!entity || !Object.hasOwn(entities, entity)) return error('Endpoint not found', 404)
    if (url.search.length > 512) return error('Invalid filters', 400)
    if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(env.SUPABASE_URL ?? '') ||
        !env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')) return error('Football data service is not configured', 503)
    let query
    try {
      if (isSearch) {
        const q = url.searchParams.get('q')?.trim() ?? ''
        const limit = url.searchParams.get('limit') ?? '8'
        if ([...url.searchParams.keys()].some((key) => !['q','limit'].includes(key) || url.searchParams.getAll(key).length !== 1) ||
            !/^[\p{L}\p{N} .'-]{2,60}$/u.test(q) || !/^[1-9]$/.test(limit)) throw new Error('Invalid search')
        query = { search: q, limit: Number(limit) }
      } else {
        query = queryFor(url, entity, env.SUPABASE_URL)
      }
    } catch {
      return error('Invalid search, filters or pagination', 400)
    }

    url.searchParams.sort()
    const cache = globalThis.caches?.default
    const cacheUrl = new URL(url)
    cacheUrl.searchParams.set('_scope', 'public-v1')
    const key = new Request(cacheUrl, { method: 'GET' })
    try {
      const hit = await cache?.match(key)
      if (hit) return hit
    } catch {
      // Cache errors must not hide the upstream response.
    }
    try {
      let rows
      if (isSearch) {
        const groups = await Promise.all(['players','teams','competitions'].map(async (kind) => {
          const searchUrl = new URL(request.url)
          searchUrl.search = new URLSearchParams({ q: query.search, limit: String(Math.min(query.limit, 4)) }).toString()
          const items = await fetchRows(queryFor(searchUrl, kind, env.SUPABASE_URL), env)
          const type = kind === 'competitions' ? 'league' : kind.slice(0, -1)
          return items.map(({ id, name }) => ({ id, name, type }))
        }))
        rows = groups.flat().slice(0, query.limit)
      } else {
        rows = await fetchRows(query, env)
      }
      const ttl = isSearch ? 60 : ['fixtures','results','goal-events'].includes(entity) ? 90 : 300
      const output = Response.json({
        data: rows.slice(0, query.limit), page: query.page ?? 1, limit: query.limit, hasMore: rows.length > query.limit,
      }, { headers: { ...common, 'Cache-Control': `public, max-age=${ttl}` } })
      if (cache && ctx) ctx.waitUntil(cache.put(key, output.clone()).catch(() => undefined))
      return output
    } catch (failure) {
      return error('Football data temporarily unavailable', failure?.status === 429 ? 503 : 502,
        undefined, failure?.code ?? 'DATA_RESPONSE_UNAVAILABLE')
    }
  },
}
