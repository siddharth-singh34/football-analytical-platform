import { expect, test } from '@playwright/test'

test('single-league navigation and analytics omit redundant competition controls', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.fulfill({ json: {
    data: route.request().url().includes('/competitions?') ? [{id: 7, name: 'Premier League'}] : [],
    hasMore: false,
  } }))
  await page.goto('/')
  await expect(page.getByText('Version 1 · Premier League')).toBeVisible()
  for (const path of ['/teams','/leagues','/compare','/rankings','/scouting']) {
    await page.goto(path)
    await expect(page.getByRole('heading', {level: 1})).toBeVisible()
    await expect(page.getByRole('combobox', {name: /^(League|Competition|Competition type)$/})).toHaveCount(0)
  }
})

test('live results navigate to source-attributed match, and unavailable scores stay unknown', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    let data: Record<string, string | number | null>[] = []
    if (url.pathname.endsWith('/results')) data = [
      { id: 12, home: 'Home club', away: 'Away club', home_goals:0, away_goals:1, kickoff_at:'2026-07-18T16:30:00Z', source:'openligadb' },
    ]
    if (url.pathname.endsWith('/fixtures') && url.searchParams.get('id') === '12') data = [
      { id:12, home:'Home club', away:'Away club', home_goals:null, away_goals:null, kickoff_at:null, source:'openligadb' },
    ]
    if (url.pathname.endsWith('/goal-events')) data = [
      { minute:90, added_minute:3, event_type:'goal', detail:'Scorer', source:'openligadb' },
    ]
    await route.fulfill({ json:{ data, hasMore:false } })
  })
  await page.goto('/')
  await expect(page.getByText('0 - 1', { exact:true })).toBeVisible()
  await expect(page.getByText(/19 Jul 2026.*00:30 HKT/)).toBeVisible()
  await page.getByRole('link', { name:'Home club vs Away club' }).click()
  await expect(page.getByRole('heading', { name:'Home club vs Away club' })).toBeVisible()
  await expect(page.getByText('Score unavailable', { exact:true })).toBeVisible()
  await expect(page.getByRole('link', { name:'OpenLigaDB (ODbL 1.0)' })).toBeVisible()
  await expect(page.getByText('Scorer', { exact:true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('directory sends bounded search and page requests and supports retry', async ({ page }) => {
  let fail = true
  await page.route('**/api/v1/teams?*', async (route) => {
    if (fail) return route.fulfill({ status:502 })
    const params = new URL(route.request().url()).searchParams
    const second = params.get('page') === '2'
    const query = params.get('q')
    await route.fulfill({ json:{
      data:[{ id:second ? 2:1, name:second ? 'Second club' : query ? 'Search club' : 'First club' }],
      hasMore:!second&&!query,
    } })
  })
  await page.goto('/teams')
  await expect(page.getByText('Football data is temporarily unavailable.')).toBeVisible()
  fail = false
  await page.getByRole('button', { name:'Retry' }).click()
  await expect(page.getByRole('link', { name:'First club' })).toBeVisible()
  await page.getByRole('button', { name:'Next' }).click()
  await expect(page.getByRole('link', { name:'Second club' })).toBeVisible()
  await page.getByRole('searchbox', { name:'Search teams' }).fill('Club')
  await expect(page.getByRole('link', { name:'Search club' })).toBeVisible()
})

test('global search opens a database player profile', async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    let data: Record<string, string | number | null>[] = []
    if (url.pathname.endsWith('/search')) data = [{ id: 21, name: 'Alex Example', type: 'player' }]
    if (url.pathname.endsWith('/players')) data = [{ id: 21, name: 'Alex Example', primary_position: 'fw', source: 'openfootball' }]
    await route.fulfill({ json: { data, hasMore: false } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: /Search Premier League records/ }).click()
  await page.getByRole('searchbox', { name: 'Find a page' }).fill('Alex')
  const record = page.getByRole('link', { name: /Alex Example player/ })
  await record.waitFor()
  await record.click()
  await expect(page.getByRole('heading', { name: 'Alex Example' })).toBeVisible()
})

test('player profile shows source-attributed assists and falls back when a licensed photo fails', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const photo = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Example.jpg/250px-Example.jpg'
  await page.route(photo, route => route.abort())
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    let data: Record<string, string | number | null>[] = []
    if (url.pathname.endsWith('/players')) data = [{
      id: 21, name: 'Example Player', height_cm: 181, primary_position: 'fw',
      image_url: photo, file_page: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
      license_url: 'https://creativecommons.org/licenses/by-sa/4.0/', license_name: 'CC BY-SA 4.0',
    }]
    if (url.pathname.endsWith('/squads')) data = [
      { player_id: 21, season_id: 4, season_label: '2024/25', competition: 'Example League', club_name: 'Example Club' },
      { player_id: 21, season_id: 3, season_label: '2020/21', competition: 'Example League', club_name: 'Former Club' },
    ]
    if (url.pathname.endsWith('/competitions')) data = [{ id: 2, name: 'Example Cup' }]
    if (url.pathname.endsWith('/player-statistics') && url.searchParams.get('season_id') === '4') data = [{
      player_id: 21, player: 'Example Player', season_label: '2024/25', competition:'Example League', goals: null, assists: 4,
      minutes: 360, assists_per_90: 1, last_updated: '2026-07-18T16:30:00Z',
      assists_url: 'https://en.wikipedia.org/wiki/UEFA_Euro_2024_statistics?oldid=1368094475',
    }]
    if (url.pathname.endsWith('/player-match-log')) data = [{
      match_id:12, match:'Example Club vs Visiting Club', season_label:'2024/25', competition:'Example League',
      minutes:72, match_date:'2025-03-15', events:'66′ Goal', source:'openfootball',
    }]
    if (url.pathname.endsWith('/fixtures')) data = [{ id:12, home:'Example Club', away:'Visiting Club' }]
    await route.fulfill({ json: { data, hasMore: false } })
  })
  await page.goto('/players/21')
  await expect(page.getByText('181 cm')).toBeVisible()
  await expect(page.locator('main figure svg')).toBeVisible()
  await expect(page.locator('main figure img')).toHaveCount(0)
  await page.getByLabel('Player season').selectOption('4')
  const statistics = page.getByRole('table', { name: 'Player statistics' })
  await expect(statistics.getByRole('cell', { name: '4', exact: true })).toBeVisible()
  await expect(statistics.getByRole('cell', { name: '2024/25', exact: true })).toBeVisible()
  await expect(statistics.getByRole('cell', { name: 'Example League' })).toBeVisible()
  await expect(statistics.getByRole('cell', { name: /19 Jul 2026.*00:30 HKT/ })).toBeVisible()
  await expect(statistics.getByRole('link', { name: 'Source revision' })).toHaveAttribute('href', /oldid=1368094475/)
  await expect(statistics.getByRole('cell', { name: '—', exact: true }).first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('tab',{name:'Match log'}).click()
  const log = page.getByRole('table',{name:'Player match log'})
  await expect(log.getByRole('cell',{name:'66′ Goal'})).toBeVisible()
  await expect(log.getByRole('cell',{name:'72',exact:true})).toBeVisible()
  await expect(log.getByRole('cell',{name:/15 Mar 2025.*time unavailable/})).toBeVisible()
  await log.getByRole('link',{name:'Example Club vs Visiting Club'}).click()
  await expect(page).toHaveURL(/\/matches\/12$/)
})
