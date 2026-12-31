import { test, expect } from '@playwright/test'
test('responsive landing and dashboard', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => {
    console.error(e.message)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.text().includes('Content Security Policy')) errors.push(m.text())
  })
  for (const width of [1440, 820, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 940 : 900 })
    await page.goto('/')
    await page.waitForTimeout(1600)
    await page.screenshot({ path: '.local/home' + width + '.png' })
    await expect(page.getByText('Campus water,')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.goto('/login')
  await page.getByRole('button', { name: 'Admin' }).click()
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('heading', { name: 'Campus overview' })).toBeVisible()
  await expect(page.locator('.leaflet-tile-loaded').first().or(page.locator('.mapfail'))).toBeVisible()
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 940 })
    await page.waitForTimeout(700)
    await page.screenshot({ path: '.local/admin' + width + '.png' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  expect(errors).toEqual([])
})
