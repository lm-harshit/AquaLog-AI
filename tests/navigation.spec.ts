import { test, expect } from '@playwright/test'
test('map, risk, assistant and admin views', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/login')
  await page.getByRole('button', { name: 'Admin' }).click()
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.locator('main h1')).toHaveText('Campus overview')
  await page.goto('/map')
  await page.locator('select').last().selectOption('Heatmap')
  await expect(page.locator('canvas').first()).toBeVisible()
  await page.getByPlaceholder('Name or ID').fill('DRN-014')
  await page.locator('.scrollList button').first().click()
  await page.getByText('View full details').click()
  await expect(page.getByText(/Rule-based risk/)).toBeVisible()
  await page.goto('/aqua')
  await page.getByPlaceholder('Ask about a record…').fill('Why is DRN-014 high risk?')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(page.locator('.conversation')).toContainText('Normalized factors')
  for (const route of [
    'assets',
    'inspections',
    'analytics',
    'weather',
    'settings',
    'evaluation',
    'audit',
    'users',
    'profile',
    'issues',
  ]) {
    await page.goto('/' + route)
    await expect(page.locator('main')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280)
  }
  await page.getByRole('button', { name: 'Board' }).click()
  await expect(page.locator('.board')).toBeVisible()
  await page.getByRole('button', { name: 'Calendar' }).click()
  await expect(page.locator('.calendar')).toBeVisible()
  expect(errors).toEqual([])
})
