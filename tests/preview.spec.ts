import { expect, test } from '@playwright/test'

const routes = [
  ['/', 'Football overview'], ['/players', 'Players'], ['/players/preview?tab=similar', 'Player profile'],
  ['/teams', 'Teams'], ['/teams/preview?tab=tactics', 'Team profile'],
  ['/matches', 'Matches'], ['/matches/preview?tab=shots', 'Match details'],
  ['/leagues', 'Leagues'], ['/leagues/preview', 'Competition profile'],
  ['/compare?tab=table', 'Player comparison'], ['/rankings', 'Custom rankings'],
  ['/scouting?tab=replacement', 'Scouting'], ['/data-sources', 'Data sources'], ['/settings', 'Settings'],
  ['/valuation', 'Valuation'], ['/players/preview?tab=financials', 'Player profile'], ['/compare?tab=financials', 'Player comparison'],
  ['/unknown-preview-route', 'Page not found'],
] as const

const viewports = [
  [320, 568], [375, 667], [390, 844], [640, 360], [768, 1024],
  [1024, 600], [1280, 800], [1440, 960], [1920, 1080],
] as const

for (const theme of ['dark', 'light']) {
  test(`${theme} layout fits all preview routes at the requested widths`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript((mode) => localStorage.setItem('football-analytics-theme', mode), theme)
    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height })
      for (const [route, title] of routes) {
        await page.goto(route)
        await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(title)
        const layout = await page.evaluate(() => ({
          fit: document.documentElement.scrollWidth <= innerWidth,
          theme: getComputedStyle(document.documentElement).colorScheme,
          font: getComputedStyle(document.body).fontFamily,
        }))
        expect(layout.fit, `${route} at ${width}x${height}`).toBe(true)
        expect(layout.theme).toBe(theme)
        expect(layout.font).toContain('Inter Variable')
        const pitch = page.getByRole('img', { name: /empty football pitch/i })
        if (route.includes('tactics') || route.includes('shots')) {
          await expect(pitch).toBeVisible()
          const box = await pitch.boundingBox()
          expect(box!.width).toBeLessThanOrEqual(width)
          expect(box!.width / box!.height).toBeCloseTo(110 / 72, 1)
        }
      }
    }
    expect(errors).toEqual([])
  })
}

test('desktop and mobile navigation, keyboard search, and existing player routes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Football overview' })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(main).toBeFocused()
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Players' }).click()
  await expect(main.getByRole('heading', { name: 'Players', exact: true })).toBeVisible()
  await expect(main).toBeFocused()
  await main.getByRole('searchbox').fill('test query')
  await main.getByLabel('Position', { exact: true }).selectOption('mf')
  await main.getByRole('button', { name: 'Clear filters' }).click()
  await expect(main.getByRole('searchbox')).toHaveValue('')
  await expect(main.getByLabel('Position', { exact: true })).toHaveValue('')
  await main.getByRole('link', { name: 'Preview player profile' }).click()
  await main.getByRole('tab', { name: 'Career' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(main.getByRole('tabpanel', { name: 'Matches' })).toBeVisible()

  await page.keyboard.press('Control+k')
  const search = page.getByRole('dialog', { name: 'Search pages' })
  await expect(search.getByRole('searchbox')).toBeFocused()
  await search.getByRole('searchbox').fill('xyz')
  await expect(search.getByRole('status')).toHaveText('Football record search is temporarily unavailable.')
  await search.getByRole('searchbox').fill('rank')
  await page.keyboard.press('Enter')
  await expect(main.getByRole('heading', { name: 'Custom rankings' })).toBeVisible()
  await expect(main).toBeFocused()

  await page.setViewportSize({ width: 375, height: 640 })
  const trigger = page.getByRole('button', { name: 'Open navigation' })
  await trigger.click()
  const drawer = page.getByRole('dialog', { name: 'Football Analytics' })
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await drawer.getByRole('link', { name: 'Matches' }).click()
  await expect(main.getByRole('heading', { name: 'Matches', exact: true })).toBeVisible()
  await expect(drawer).toBeHidden()
  await trigger.click()
  await page.setViewportSize({ width: 1280, height: 640 })
  await expect(drawer).toBeHidden()
})

test('comparison, ranking, scouting and persistent settings', async ({ page }) => {
  const main = page.getByRole('main')
  await page.goto('/compare')
  const addPlayer = main.getByRole('button', { name: 'Add player' })
  await addPlayer.click()
  await addPlayer.click()
  await expect(addPlayer).toBeDisabled()
  await main.getByRole('button', { name: 'Remove player 3' }).click()
  await expect(addPlayer).toBeEnabled()
  await main.getByLabel('Comparison scope').selectOption('peak')
  await main.getByLabel('Statistics mode').selectOption('per90')
  await expect(main.getByRole('heading', { name: 'Peak-season comparison / Per 90' })).toBeVisible()
  await main.getByRole('tab', { name: 'Statistical table' }).click()
  await expect(main.getByRole('table', { name: 'Comparison statistics' })).toBeVisible()
  await main.getByRole('checkbox', { name: 'Goals', exact: true }).uncheck()
  await expect(main.getByText('5 selected', { exact: true })).toBeVisible()

  await page.goto('/rankings')
  await main.getByLabel('Weight preset').selectOption('df')
  await expect(main.getByLabel('Position', { exact: true })).toHaveValue('df')
  await main.getByRole('slider', { name: 'Scoring weight' }).press('End')
  const weights = await main.locator('output').allTextContents()
  expect(weights.reduce((sum, weight) => sum + parseInt(weight, 10), 0)).toBe(100)
  for (const slider of await main.getByRole('slider').all()) await slider.press('Home')
  await expect(main.getByText('Set at least one positive weight to normalize the total.')).toBeVisible()
  await main.getByRole('button', { name: 'Reset weights' }).click()
  await expect(main.getByText('Normalized total: 100%')).toBeVisible()
  await main.getByRole('button', { name: 'Goals', exact: true }).click()
  await expect(main.getByRole('columnheader', { name: 'Goals' })).toHaveAttribute('aria-sort', 'ascending')

  await page.goto('/scouting')
  await main.getByRole('slider', { name: 'Minimum similarity' }).press('End')
  await expect(main.locator('output')).toHaveText('100%')
  await main.getByLabel('Maximum age').fill('21')
  await main.getByRole('tab', { name: 'Young talent' }).click()
  await expect(main.getByLabel('Maximum age')).toHaveValue('21')
  await expect(main.getByRole('tabpanel', { name: 'Young talent' })).toBeVisible()

  await page.goto('/settings')
  await main.getByLabel('Theme', { exact: true }).selectOption('light')
  await main.getByLabel('Display density').selectOption('compact')
  await page.reload()
  await expect(main.getByLabel('Theme', { exact: true })).toHaveValue('light')
  await expect(main.getByLabel('Display density')).toHaveValue('compact')
  await expect(page.locator('[data-density]')).toHaveAttribute('data-density', 'compact')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(main.getByLabel('Theme', { exact: true })).toHaveValue('dark')
})

test('touch targets and active tabs fit a narrow mobile viewport', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  try {
    const page = await context.newPage()
    await page.goto('/players/preview?tab=similar')
    const active = page.getByRole('tab', { name: 'Similar Players' })
    await expect(active).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('tablist').evaluate((list) => list.parentElement?.scrollIntoView({ block: 'center' }))
    await expect(active).toBeInViewport({ ratio: 1 })
    for (const control of [active, page.getByRole('button', { name: 'Open navigation' }), page.getByRole('button', { name: 'Search players, teams, leagues' })]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    await page.goto('/rankings')
    expect((await page.getByRole('slider', { name: 'Scoring weight' }).boundingBox())!.height).toBeGreaterThanOrEqual(44)
  } finally {
    await context.close()
  }
})

test('a failed page chunk offers recovery and leaves navigation usable', async ({ page }) => {
  await page.route('**/*football-previews*', (route) => route.abort())
  await page.goto('/players/preview')
  await expect(page.getByRole('heading', { name: 'Page unavailable' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to overview' }).click()
  await expect(page.getByRole('heading', { name: 'Football overview' })).toBeVisible()
})
