import { expect, test } from '@playwright/test'
import { Pool } from 'pg'
import { join } from 'node:path'
import { assertLoopbackUrl, getLocalSupabase } from '../../scripts/lib/local-supabase'

test('visitor opens a demo from the public page and generates a fixture-only draft', async ({ page }) => {
  test.skip(process.env.DENTASSIST_TEST_DEMO !== '1', 'Requires the disposable anonymous Auth test stack.')
  const demoUrl = `http://127.0.0.1:${Number(process.env.DENTASSIST_BROWSER_BASE_PORT ?? 41927) + 1}`
  const screenshots = process.env.DENTASSIST_SCREENSHOT_DIR
  const capture = async (name: string) => {
    if (screenshots) await page.screenshot({ path: join(screenshots, `public-demo-${name}.png`), fullPage: true })
  }
  const { databaseUrl } = getLocalSupabase()
  assertLoopbackUrl(databaseUrl!)
  const operator = new Pool({ connectionString: databaseUrl })
  try {
    await operator.query('update private.demo_control set enabled = true where singleton')
    await page.route('https://challenges.cloudflare.com/**', route => route.fulfill({
      contentType: 'text/javascript',
      body: 'window.turnstile = { render(_el, options) { options.callback("local-test-captcha"); return "test"; }, reset() {}, remove() {} };',
    }))
    await page.goto(`${demoUrl}/`)
    await page.getByRole('main').getByRole('link', { name: 'Start Demo' }).click()
    await expect(page.getByRole('heading', { name: 'Try DentAssist AI' })).toBeVisible()
    await expect(page.getByText('Dentist to generate and approve a clinical draft', { exact: false })).toBeVisible()
    await capture('welcome')
    await page.getByLabel('Staff role').selectOption('practice_admin')
    await page.getByRole('button', { name: 'Open demo' }).click()
    await expect(page).toHaveURL(`${demoUrl}/dashboard`)
    await page.getByRole('link', { name: 'New clinical draft' }).click()
    const clinicalPatient = page.getByRole('combobox', { name: 'Synthetic patient' })
    await clinicalPatient.selectOption({ index: 1 })
    await expect(clinicalPatient.locator('option:checked')).toHaveText(/DEMO-P9\d{2} · Maya Bennett/)
    const patient = await clinicalPatient.inputValue()
    expect(patient).toMatch(/^[a-f0-9-]{36}$/)
    await expect(page.getByLabel('Transcript TXT file')).toHaveCount(0)
    await page.getByRole('button', { name: 'Generate demo draft' }).click()
    await expect(page.getByTestId('verified-source')).toContainText('Cold sensitivity')
    await expect(page.getByText('Assessment not stated', { exact: true }).first()).toBeVisible()
    await capture('clinical')
    await page.getByRole('navigation', { name: 'Staff navigation' }).getByRole('link', { name: 'Insurance processing' }).click()
    await page.getByRole('link', { name: 'New insurance draft' }).click()
    const insurancePatient = page.getByRole('combobox', { name: 'Synthetic patient' })
    await expect(insurancePatient.getByRole('option', { name: /Maya Bennett/ })).toHaveAttribute('value', patient)
    await insurancePatient.selectOption({ value: patient })
    await expect(insurancePatient.locator('option:checked')).toHaveText(/DEMO-P9\d{2} · Maya Bennett/)
    await expect(page.getByLabel('Insurance PDF')).toHaveCount(0)
    await page.getByRole('button', { name: 'Generate demo draft' }).click()
    await expect(page.getByRole('definition').filter({ hasText: /^Cedar Harbor PPO$/ })).toBeVisible()
    await expect(page.getByRole('row', { name: /Annual maximum/ })).toContainText('$1,500.00')
    await expect(page.getByRole('row', { name: /Annual maximum/ })).toContainText('$1,000.00')
    await page.getByRole('button', { name: /inNetwork.annualMaximumCents/ }).last().click()
    await expect(page.locator('mark')).toHaveText('Annual maximum $1,500 $1,000')
    await capture('insurance')
    await page.getByRole('button', { name: 'Approve', exact: true }).click()
    const decision = page.getByRole('dialog', { name: 'Confirm review decision' })
    for (const warning of await decision.getByRole('checkbox').all()) await warning.check()
    await decision.getByRole('button', { name: 'Confirm approve' }).click()
    await expect(page.getByRole('heading', { name: 'Approved staff snapshot' })).toBeVisible()
    await capture('review')
    await page.goto(`${demoUrl}/dashboard`)
    const metrics = page.getByRole('region', { name: 'Practice metrics' })
    await expect(metrics.locator('dl').filter({ hasText: 'Documents processed' }).locator('dd').first()).toHaveText('2')
    await expect(metrics.locator('dl').filter({ hasText: 'Pending reviews' }).locator('dd').first()).toHaveText('1')
    await expect(metrics.locator('dl').filter({ hasText: 'Approved outputs' }).locator('dd').first()).toHaveText('1')
    await capture('dashboard')
    await page.getByRole('link', { name: 'Dental knowledge' }).click()
    await expect(page.getByLabel('Question', { exact: true })).toHaveCount(0)
    await page.getByLabel('Demo question').selectOption('dry-mouth')
    await page.getByRole('button', { name: 'Find answer' }).click()
    await expect(page.getByText(/little saliva/).first()).toBeVisible()
    await page.getByRole('link', { name: 'Education drafts' }).click()
    await page.getByRole('button', { name: 'Generate draft preview' }).click()
    await expect(page.getByRole('heading', { name: 'Brushing and cleaning between teeth' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Publish article' })).toHaveCount(0)
  }
  finally {
    try {
      await operator.query('update private.demo_control set enabled = false where singleton')
    }
    finally {
      await operator.end()
    }
  }
})
