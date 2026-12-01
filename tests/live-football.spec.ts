import { expect, test } from '@playwright/test'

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
  await page.getByRole('button', { name: /Search players, teams, leagues/ }).click()
  await page.getByRole('searchbox', { name: 'Find a page' }).fill('Alex')
  const record = page.getByRole('link', { name: /Alex Example player/ })
  await record.waitFor()
  await record.click()
  await expect(page.getByRole('heading', { name: 'Alex Example' })).toBeVisible()
})
