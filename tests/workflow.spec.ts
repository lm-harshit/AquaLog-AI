import { test, expect, type Page } from '@playwright/test'
async function login(p: Page, name: string) {
  await p.goto('/login')
  await p.getByRole('button', { name, exact: true }).click()
  await p.getByRole('button', { name: 'Log in' }).click()
  await expect(p).toHaveURL(/dashboard/)
  await expect(p.locator('main h1')).toBeVisible()
}
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function draft(p: Page, description: string) {
  await p.goto('/report?asset=DRN-014')
  await p.locator('input[type=file]').first().setInputFiles('frontend/public/icon-192.png')
  await button(p, 'Continue').click()
  await p.locator('.leaflet-container').click({ position: { x: 155, y: 134 } })
  await button(p, 'Continue').click()
  await expect(p.getByText(/AI unavailable/)).toBeVisible()
  await p.getByLabel('Severity').selectOption('High')
  await p.getByLabel('Description').fill(description)
  await button(p, 'Continue').click()
}
test('student to admin to maintenance and verified closure', async ({ browser }) => {
  const student = await browser.newPage({ viewport: { width: 390, height: 850 } }),
    admin = await browser.newPage(),
    staff = await browser.newPage()
  await login(student, 'Student')
  await login(admin, 'Admin')
  await login(staff, 'Staff')
  const total = Number(
    await admin.locator('.kpis a').filter({ hasText: 'Total reports' }).locator('strong').innerText(),
  )
  await draft(student, 'Blocked drain beside the walkway')
  await button(student, 'Submit report').click()
  await expect(student.getByText('Report submitted')).toBeVisible()
  const id = (await student.getByText(/Tracking ID/).innerText()).split(' · ')[1]
  await student.getByText('Track report').click()
  await expect(student.locator('main h1')).toHaveText('Drain blockage')
  await expect(
    admin.locator('.kpis a').filter({ hasText: 'Total reports' }).locator('strong'),
  ).toHaveText(String(total + 1))
  await admin.getByLabel('Notifications').click()
  await admin.getByText(new RegExp(id + ' .*New report')).click()
  await admin.getByLabel('Maintenance staff').selectOption({ label: 'Kiran Das' })
  await admin.getByLabel('Deadline', { exact: true }).first().fill('2028-01-01')
  await button(admin, 'Assign work').click()
  await expect(admin.locator('main .heading').getByText('Assigned')).toBeVisible()
  await staff.getByLabel('Notifications').click()
  await staff
    .getByText(new RegExp(id + ' .*Assigned'))
    .first()
    .click()
  await button(staff, 'Accept task').click()
  await button(staff, 'Start work').click()
  await staff.locator('input[type=file]').nth(2).setInputFiles('frontend/public/icon-192.png')
  await staff.getByLabel('Maintenance notes').fill('Cleared and inspected the drain')
  await button(staff, 'Submit for verification').click()
  await expect(button(admin, 'Approve and Resolve')).toBeVisible()
  admin.once('dialog', (dialog) => dialog.accept())
  await button(admin, 'Approve and Resolve').click()
  await expect(student.locator('.heading').getByText('Resolved')).toBeVisible()
  await student.reload()
  await expect(student.getByText('Cleared and inspected the drain')).toBeVisible()
  await student.getByLabel('Notifications').click()
  await expect(student.getByText(new RegExp(id + ' .*Resolved')).first()).toBeVisible()
  await admin.goto('/assets/DRN-014')
  await expect(admin.getByText('Good', { exact: true }).first()).toBeVisible()
  await expect(admin.getByAltText('Asset QR code')).toBeVisible()
  await admin.goto('/reports')
  for (const type of ['CSV', 'Download PDF']) {
    const download = admin.waitForEvent('download')
    await button(admin, type).click()
    expect((await download).suggestedFilename()).toContain(type === 'CSV' ? '.csv' : '.pdf')
  }
  for (const page of [student, staff, admin]) await page.close()
})
test('offline reload, photo queue, retry and deduplication', async ({ page, context }) => {
  await login(page, 'Student')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect(page.locator('main h1')).toBeVisible()
  await context.setOffline(true)
  await draft(page, 'Offline inspection near the main gate')
  await button(page, 'Queue report').click()
  await expect(page.getByText(/Waiting to sync/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/Waiting to sync/)).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('All caught up.')).toBeVisible()
  await button(page, 'Sync now').click()
  const data = await page.evaluate(async () => await (await fetch('/api/data')).json())
  expect(
    data.issues.filter((i: { description: string }) => i.description.startsWith('Offline inspection')),
  ).toHaveLength(1)
})
