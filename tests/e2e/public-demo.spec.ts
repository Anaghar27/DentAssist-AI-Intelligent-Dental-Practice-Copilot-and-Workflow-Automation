import { expect, test } from '@playwright/test'
import { Pool } from 'pg'
import { assertLoopbackUrl, getLocalSupabase } from '../../scripts/lib/local-supabase'

test('visitor opens a demo from the public page and generates a fixture-only draft', async ({ page }) => {
  test.skip(process.env.DENTASSIST_TEST_DEMO !== '1', 'Requires the disposable anonymous Auth test stack.')
  const { databaseUrl } = getLocalSupabase()
  assertLoopbackUrl(databaseUrl!)
  const operator = new Pool({ connectionString: databaseUrl })
  try {
    await operator.query('update private.demo_control set enabled = true where singleton')
    await page.route('https://challenges.cloudflare.com/**', route => route.fulfill({
      contentType: 'text/javascript',
      body: 'window.turnstile = { render(_el, options) { options.callback("local-test-captcha"); return "test"; }, reset() {}, remove() {} };',
    }))
    await page.goto('http://127.0.0.1:41928/')
    await page.getByRole('main').getByRole('link', { name: 'Try the demo' }).click()
    await expect(page.getByRole('heading', { name: 'Try DentAssist AI' })).toBeVisible()
    await page.getByRole('button', { name: 'Open demo' }).click()
    await expect(page).toHaveURL('http://127.0.0.1:41928/dashboard')
    await page.getByRole('link', { name: 'New clinical draft' }).click()
    await page.getByRole('combobox', { name: 'Synthetic patient' }).selectOption({ index: 1 })
    await expect(page.getByLabel('Transcript TXT file')).toHaveCount(0)
    await page.getByRole('button', { name: 'Generate demo draft' }).click()
    await expect(page.getByTestId('verified-source')).toContainText('Cold sensitivity')
    await page.getByRole('link', { name: 'Dental knowledge' }).click()
    await expect(page.getByLabel('Question', { exact: true })).toHaveCount(0)
    await page.getByLabel('Demo question').selectOption('dry-mouth')
    await page.getByRole('button', { name: 'Find answer' }).click()
    await expect(page.getByText(/little saliva/).first()).toBeVisible()
    await page.getByRole('link', { name: 'Education drafts' }).click()
    await page.getByRole('button', { name: 'Preview simulated draft' }).click()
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
