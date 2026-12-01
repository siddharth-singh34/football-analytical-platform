import { expect, test } from '@playwright/test'

test('populated charts resize and numeric table rows sort', async ({ page }) => {
  test.skip(Boolean(process.env.PLAYWRIGHT_PREVIEW), 'The test-only visualization fixture is served by Vite dev.')
  await page.goto('/tests/visual-fixture.html')
  const charts = page.locator('svg.recharts-surface')
  await expect(charts).toHaveCount(3)
  for (const width of [320, 375, 768, 1440, 390]) {
    await page.setViewportSize({ width, height: 700 })
    await expect.poll(async () => charts.evaluateAll((plots) => plots.map((plot) => Math.round(plot.getBoundingClientRect().width)))).toEqual(Array(3).fill(width - 32))
    await expect(page.locator('.recharts-radar-polygon').first()).toBeVisible()
    await expect(page.locator('.recharts-bar-rectangle').first()).toBeVisible()
    await expect(page.locator('.recharts-line-curve').first()).toBeVisible()
  }

  const table = page.getByRole('table', { name: 'Numeric sort fixture' })
  await table.getByRole('button', { name: 'Series A' }).click()
  await expect(table.locator('tbody tr').first()).toContainText('Axis C')
  await table.getByRole('button', { name: 'Series A' }).click()
  await expect(table.locator('tbody tr').first()).toContainText('Axis B')
})
