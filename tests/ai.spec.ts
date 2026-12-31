import { test, expect, type Page } from '@playwright/test'
import { reportNames } from '../shared/intelligence'
test.use({
  serviceWorkers: 'block',
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})
const find = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const suggestion = {
  suggestedTitle: 'Blocked inlet',
  severity: 'High',
  description: 'Visible plastic on the grate',
  category: 'Drain blockage',
  visibleObservations: ['Leaves'],
  recommendedActions: ['Review from a safe place'],
  uncertainties: [],
  relevantImage: true,
  humanReviewRequired: true,
}
async function session(page: Page, role: string) {
  let pending = '',
    first = true
  await page.route('**/api/data', async (route) => {
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({ response })
    const data = await response.json()
    data.ai = true
    data.service = { provider: 'Groq', configured: true, state: 'Configured', voice: true }
    for (const issue of data.issues)
      if (issue.status === 'Pending Verification') {
        issue.photos = ['before']
        issue.after = ['after']
        pending = issue.code
        break
      }
    await route.fulfill({ response, json: data })
  })
  await page.route('**/api/photos/*', (route) => route.fulfill({ path: 'frontend/public/icon-192.png' }))
  await page.route('**/api/ai/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname.slice(8)
    if (path === 'ask') return route.continue()
    let json: unknown = {}
    if (path === 'analyze') {
      if (first) {
        first = false
        return route.fulfill({ status: 429, json: { error: 'Rate limited. Retry.' } })
      }
      json = { id: 'a'.repeat(24), model: 'Vision fixture', result: suggestion }
    }
    if (path === 'voice') {
      expect(req.postDataBuffer()?.includes(Buffer.from('RIFF'))).toBe(true)
      json = {
        transcript: 'A drain near the hostel',
        fields: { ...suggestion, suggestedTitle: 'Hostel drainage', location: 'Girls hostel' },
        matches: ['DRN-014'],
      }
    }
    if (path === 'reports')
      json =
        req.method() === 'GET'
          ? []
          : {
              title: req.postDataJSON().title,
              table: [
                ['ID', 'Status'],
                ['TEST', 'Pending'],
              ],
              at: new Date().toISOString(),
              model: 'Test fixture',
              summary: 'Verified sample summary',
            }
    if (path === 'risk' || path === 'guidance')
      json = { model: 'Test fixture', sections: { Precautions: ['Stay outside drains.'] } }
    if (path.startsWith('compare/')) json = []
    if (path === 'compare') {
      expect(req.postDataJSON()).toMatchObject({ consent: true, before: 'before', after: 'after' })
      json = {
        model: 'Test fixture',
        at: new Date().toISOString(),
        result: {
          imagesComparable: true,
          sameLocationAssessment: 'Looks similar',
          beforeObservations: ['Plastic'],
          afterObservations: ['Clear'],
          visibleImprovements: ['Less debris'],
          remainingIssues: [],
          workAssessment: 'Apparently completed',
          recommendedDecision: 'Recommend approval',
          reasoningSummary: 'Surface is clear',
          uncertainties: ['Check on site'],
        },
      }
    }
    if (path === 'status') json = { provider: 'Groq', state: 'Connected' }
    return route.fulfill({ json })
  })
  await page.goto('/login')
  await find(page, role).click()
  if (role === 'Staff') await page.getByLabel('Email').fill('staff2@aqualog.test')
  await find(page, 'Log in').click()
  await expect(page.locator('main h1')).toBeVisible()
  page.on('dialog', (dialog) => dialog.accept())
  return pending
}
test('AI form fixtures, retry, microphone, transcription and semantic review', async ({ page }) => {
  await session(page, 'Student')
  await page.setViewportSize({ width: 390, height: 850 })
  await page.goto('/report?asset=DRN-014')
  await page.locator('input[type=file]').first().setInputFiles('frontend/public/icon-192.png')
  await find(page, 'Analyze with AI').click()
  await find(page, 'Retry').click()
  await expect(page.getByText(/AI-generated suggestion/)).toBeVisible()
  await find(page, 'Continue').click()
  await find(page, 'Continue').click()
  await expect(page.getByLabel('Complaint title')).toHaveValue('Blocked inlet')
  await expect(page.getByLabel('Severity')).toHaveValue('High')
  await find(page, 'Record complaint').click()
  await expect(find(page, 'Stop recording')).toBeVisible()
  await page.waitForTimeout(1300)
  await find(page, 'Stop recording').click()
  await find(page, 'Transcribe and fill report').click()
  await expect(page.getByText('A drain near the hostel')).toBeVisible()
  await expect(page.getByLabel('Complaint title')).toHaveValue('Hostel drainage')
  await page.getByLabel('Match a campus asset').selectOption('DRN-014')
  await page.getByLabel('Compare redacted text').check()
  await page.route('**/api/duplicates', (route) =>
    route.fulfill({
      json: [
        {
          code: 'AQ-TEST',
          description: 'Reported litter',
          metres: 12,
          reason: 'AI similarity · same obstruction',
          category: 'Drain blockage',
          createdAt: new Date().toISOString(),
          status: 'Submitted',
        },
      ],
    }),
  )
  await find(page, 'Continue').click()
  await expect(page.getByText(/AI similarity/)).toBeVisible()
  await expect(find(page, 'Submit report')).toBeEnabled()
  await expect(find(page, 'Support with evidence')).toBeEnabled()
})
test('admin comparison and AI report controls with fixture responses', async ({ page }) => {
  const pending = await session(page, 'Admin')
  await page.goto('/issues/' + pending)
  await find(page, 'Expand Before').click()
  await find(page, 'Close photo').click()
  await find(page, 'Compare Before & After with AI').click()
  await expect(page.getByText('Recommend approval')).toBeVisible()
  await expect(find(page, 'Approve and Resolve')).toBeEnabled()
  await expect(find(page, 'Reject and Reassign')).toBeVisible()
  await expect(find(page, 'Request Additional Evidence')).toBeVisible()
  await page.screenshot({ path: '.local/ai-review.png', fullPage: true })
  await page.goto('/reports')
  for (const title of reportNames) {
    await find(page, 'Generate ' + title).click()
    await expect(page.getByRole('heading', { name: 'DEMO - ' + title })).toBeVisible()
  }
  await find(page, 'Regenerate').click()
  await expect(page.getByText('Verified sample summary')).toBeVisible()
  for (const label of ['Save AI report PDF', 'Export source CSV']) {
    const download = page.waitForEvent('download')
    await find(page, label).click()
    expect(await (await download).failure()).toBeNull()
  }
  await page.goto('/assets/DRN-014')
  await find(page, 'Explain Risk with AI').click()
  await expect(page.getByText('Stay outside drains.')).toBeVisible()
  await page.goto('/aqua')
  await page.getByTitle('Check provider availability').click()
  await expect(page.getByText(/Connected/)).toBeVisible()
  await find(page, 'New conversation').click()
  await find(page, 'Critical assets').click()
  await expect(page.locator('.conversation a').first()).toBeVisible()
  await find(page, 'Clear conversation').click()
  await expect(page.locator('.conversation')).toBeEmpty()
})
test('maintenance dashboard uses the selected assigned task with fixture guidance', async ({ page }) => {
  await session(page, 'Staff')
  await find(page, 'Get AI Maintenance Guidance').click()
  await expect(page.getByText('Stay outside drains.')).toBeVisible()
})
test('draft keeps matching photo review and manual corrections, removing or replacing invalidates it', async ({
  page,
}) => {
  await session(page, 'Student')
  await page.goto('/report?asset=DRN-014')
  const upload = page.locator('input[type=file]').first()
  const next = () => find(page, 'Continue').click()
  const back = () => find(page, 'Back').click()
  await upload.setInputFiles('frontend/public/icon-192.png')
  await find(page, 'Analyze with AI').click()
  await find(page, 'Retry').click()
  await expect(page.getByText(/AI-generated suggestion/)).toBeVisible()
  await next()
  await next()
  await page.getByLabel('Complaint title').fill('My correction')
  await page.getByLabel('Severity').selectOption('Critical')
  await find(page, 'Save draft').click()
  await page.getByRole('link', { name: 'Edit', exact: true }).first().click()
  await expect(page.getByText(/AI-generated suggestion/)).toBeVisible()
  await find(page, 'Remove').click()
  await next()
  await next()
  await expect(page.getByLabel('Complaint title')).toHaveValue('My correction')
  await expect(page.getByLabel('Description')).toHaveValue('')
  await expect(page.getByLabel('Severity')).toHaveValue('Critical')
  await back()
  await back()
  await upload.setInputFiles('frontend/public/icon-512.png')
  await page.route('**/api/ai/analyze', (route) =>
    route.fulfill({
      json: { id: 'b'.repeat(24), model: 'Fixture', result: { ...suggestion, relevantImage: false } },
    }),
  )
  await find(page, 'Analyze with AI').click()
  await expect(page.getByText(/does not appear relevant/)).toBeVisible()
  await next()
  await next()
  await expect(page.getByLabel('Category')).toHaveValue('Other')
  await expect(page.getByLabel('Severity')).toHaveValue('Critical')
  await page.getByLabel('Description').fill('Manual report')
  const posted = page.waitForRequest('**/api/duplicates')
  await next()
  expect((await posted).postDataJSON().analysisId).toBeUndefined()
})
test('late photo response cannot overwrite replacement evidence', async ({ page }) => {
  await session(page, 'Student')
  await page.goto('/report?asset=DRN-014')
  let release!: () => void
  const gate = new Promise<void>((r) => {
    release = r
  })
  await page.route('**/api/ai/analyze', async (route) => {
    await gate
    await route
      .fulfill({ json: { id: 'a'.repeat(24), model: 'Old', result: suggestion } })
      .catch(() => {})
  })
  const input = page.locator('input[type=file]').first()
  await input.setInputFiles('frontend/public/icon-192.png')
  const sent = page.waitForRequest('**/api/ai/analyze')
  await find(page, 'Analyze with AI').click()
  await sent
  await find(page, 'Remove').click()
  await input.setInputFiles('frontend/public/icon-512.png')
  release()
  await find(page, 'Continue').click()
  await find(page, 'Continue').click()
  await expect(page.getByLabel('Complaint title')).toHaveValue('')
  await expect(page.getByLabel('Description')).toHaveValue('')
  await expect(page.getByText(/AI-generated suggestion/)).toHaveCount(0)
})
test('draft with changed photo bytes rejects the old review even with the same filename', async ({
  page,
}) => {
  await session(page, 'Student')
  await page.goto('/report?asset=DRN-014')
  await page.locator('input[type=file]').first().setInputFiles('frontend/public/icon-192.png')
  await find(page, 'Analyze with AI').click()
  await find(page, 'Retry').click()
  await expect(page.getByText(/AI-generated suggestion/)).toBeVisible()
  await find(page, 'Save draft').click()
  const edit = page.getByRole('link', { name: 'Edit', exact: true }).first()
  const id = await edit.evaluate((link: HTMLAnchorElement) => new URL(link.href).searchParams.get('draft'))
  if (!id) throw Error('Expected a saved draft link')
  await page.evaluate(
    (key) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('AquaLog')
        open.onsuccess = () => {
          const db = open.result,
            tx = db.transaction('jobs', 'readwrite'),
            store = tx.objectStore('jobs')
          const get = store.get(key)
          get.onsuccess = () => {
            const job = get.result,
              file = job.files[0]
            job.files = [
              new File([new Uint8Array(file.size)], file.name, {
                type: file.type,
                lastModified: file.lastModified,
              }),
            ]
            store.put(job)
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
    id,
  )
  await edit.click()
  await expect(find(page, 'Analyze with AI')).toBeVisible()
  await expect(page.getByText(/AI-generated suggestion/)).toHaveCount(0)
  await find(page, 'Continue').click()
  await find(page, 'Continue').click()
  await expect(page.getByLabel('Complaint title')).toHaveValue('')
  await expect(page.getByLabel('Description')).toHaveValue('')
})
