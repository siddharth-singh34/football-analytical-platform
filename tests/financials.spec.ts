import { expect, test } from '@playwright/test'

test('player finance and valuation disclose missing figures while scenario inputs work', async ({ page }) => {
  await page.goto('/players/preview')
  await page.getByRole('tab', { name: 'Financials', exact: true }).click()
  const financials = page.getByRole('tabpanel', { name: 'Financials' })
  for (const text of ['Weekly wages', 'Annual salary', 'Estimated career earnings', 'Current market value', 'Peak market value']) {
    await expect(financials.getByRole('term').filter({ hasText: text, visible: true })).toBeVisible()
  }
  for (const title of ['Historical market value', 'Contract information', 'Salary history', 'Transfer history']) {
    await expect(financials.getByRole('heading', { name: title, exact: true })).toBeVisible()
  }
  await expect(financials.getByText('No market value history available')).toBeVisible()
  await financials.getByRole('link', { name: 'Financial data coverage' }).click()
  await expect(page).toHaveURL(/\/data-sources#financial-coverage$/)
  await expect(page.getByRole('heading', { name: 'Financial data coverage' })).toBeInViewport()
  for (const name of ['Financial data reliability', 'Financial licensing', 'Financial figure labels']) {
    await expect(page.getByRole('heading', { name })).toBeVisible()
  }

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Valuation' }).click()
  await expect(page.getByRole('heading', { name: 'Valuation', exact: true })).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Minutes played' }).fill('1200')
  await page.getByRole('spinbutton', { name: 'Goals' }).fill('4')
  await page.getByLabel('Valuation currency').selectOption('GBP')
  await expect(page.getByRole('heading', { name: 'Predicted valuation range' })).toBeVisible()
  await expect(page.getByText('Prediction unavailable', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Reset scenario' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Goals' })).toHaveValue('')
  await expect(page.getByLabel('Valuation currency')).toHaveValue('EUR')
})

test('finance comparison, ranking modes and scouting budgets preserve existing controls', async ({ page }) => {
  await page.goto('/compare')
  const financeTab = page.getByRole('tab', { name: 'Financials' })
  await financeTab.click()
  await expect(page.getByRole('table', { name: 'Financial comparison' })).toBeVisible()
  const wages = page.getByRole('checkbox', { name: 'Weekly wages' })
  await wages.uncheck()
  await page.getByRole('tab', { name: 'Radar chart' }).click()
  await financeTab.click()
  await expect(wages).not.toBeChecked()
  await page.getByRole('button', { name: 'Reset financial metrics' }).click()
  await expect(wages).toBeChecked()
  await expect(page.getByText('No financial figures available')).toBeVisible()

  await page.goto('/rankings')
  const model = page.getByLabel('Ranking model')
  await model.selectOption('value')
  await expect(page.getByRole('heading', { name: 'Value-for-money results' })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Market value' })).toBeVisible()
  await model.selectOption('wage')
  await expect(page.getByRole('columnheader', { name: 'Annual salary' })).toBeVisible()
  await expect(page.getByText('No verified financial data available for this ranking')).toBeVisible()
  await model.selectOption('performance')
  await expect(page.getByRole('heading', { name: 'Available player metrics (not ranked)' })).toBeVisible()

  await page.goto('/scouting')
  await page.getByLabel('Budget currency').selectOption('USD')
  await page.getByRole('spinbutton', { name: 'Maximum market value' }).fill('2000000')
  await page.getByRole('spinbutton', { name: 'Maximum annual salary' }).fill('100000')
  const transfer = page.getByRole('spinbutton', { name: 'Transfer fee budget' })
  await transfer.fill('500000')
  await page.getByRole('tab', { name: 'Young talent' }).click()
  await expect(transfer).toHaveValue('500000')
  await page.getByRole('button', { name: 'Clear financial filters' }).click()
  await expect(transfer).toHaveValue('')
})
