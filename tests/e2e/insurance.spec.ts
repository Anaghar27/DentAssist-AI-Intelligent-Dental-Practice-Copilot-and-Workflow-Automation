import { expect, test, type Page } from '@playwright/test'
import { getDemoPassword } from '../../scripts/lib/local-supabase'
import { DEMO_STAFF } from '../../scripts/lib/demo-data'

async function login(page: Page, role: string) {
  const account = DEMO_STAFF.find(item => item.key === role)!
  await page.locator('#email').fill(account.email)
  await page.locator('#password').fill(getDemoPassword())
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('insurance · admin uploads PDF, compares page evidence, and reopens persisted draft on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/insurance/new')
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await login(page, 'admin_staff')
  await expect(page).toHaveURL('/insurance/new')
  const dashboard = await page.context().newPage()
  await dashboard.goto('/dashboard')
  const pending = dashboard.getByRole('region', { name: 'Practice metrics' })
    .locator('dl').filter({ hasText: 'Pending reviews' }).locator('dd').first()
  await expect(pending).toHaveText(/^\d+$/)
  const before = Number(await pending.innerText())
  await page.bringToFront()
  await page.getByRole('combobox', { name: 'Synthetic patient' }).selectOption({ index: 1 })
  await page.getByLabel('Insurance PDF').setInputFiles('data/synthetic-insurance/multipage.pdf')
  await page.getByRole('button', { name: 'Extract insurance draft' }).click()
  await expect(page).toHaveURL(/\/insurance\/[a-f0-9-]{36}$/)
  await expect(page.getByText('Pending review', { exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Out-of-network', exact: true })).toBeVisible()
  await expect(page.getByRole('row', { name: /Preventive/ })).toContainText('75%')
  await expect(page.getByRole('listitem').filter({ hasText: 'A page did not contain readable text.' })).toBeVisible()
  await page.getByRole('button', { name: /outOfNetwork.preventivePct/ }).click()
  await expect(page.getByLabel('Source page')).toHaveValue('2')
  await expect(page.locator('mark')).toHaveText('Out-of-network preventive: 75%')
  await expect(page.getByRole('heading', { name: 'Approved staff snapshot' })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const id = page.url().split('/').at(-1)
  await page.reload()
  await expect(page.getByText('Multiple Pages Demo', { exact: true })).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'Insurance processing', exact: true }).click()
  await expect(page.locator(`a[href="/insurance/${id}"]`)).toContainText('multipage.pdf')
  await dashboard.bringToFront()
  await expect(pending).toHaveText(String(before + 1), { timeout: 20_000 })
})

test('insurance · practice administrator sees a safe error for an image-only PDF', async ({ page }) => {
  await page.goto('/insurance/new')
  await login(page, 'practice_admin')
  await expect(page).toHaveURL('/insurance/new')
  await page.getByRole('combobox', { name: 'Synthetic patient' }).selectOption({ index: 1 })
  await page.getByLabel('Insurance PDF').setInputFiles('data/synthetic-insurance/image-only.pdf')
  await page.getByRole('button', { name: 'Extract insurance draft' }).click()
  await expect(page.getByRole('alert')).toContainText('could not be read as text')
  await expect(page).toHaveURL('/insurance/new')
})

test('insurance · the portfolio benefit summary is linked to Maya Bennett', async ({ page }) => {
  await page.goto('/insurance/new')
  await login(page, 'admin_staff')
  await expect(page).toHaveURL('/insurance/new')
  await page.getByRole('combobox', { name: 'Synthetic patient' }).selectOption({ label: 'DEMO-P001 · Maya Bennett' })
  await page.getByLabel('Insurance PDF').setInputFiles('data/demo/cedar-harbor-benefits.pdf')
  await page.getByRole('button', { name: 'Extract insurance draft' }).click()
  await expect(page).toHaveURL(/\/insurance\/[a-f0-9-]{36}$/)
  await expect(page.getByText(/DEMO-P001 · Maya Bennett · cedar-harbor-benefits\.pdf/)).toBeVisible()
  await expect(page.getByText('Cedar Harbor PPO', { exact: true })).toBeVisible()
  await expect(page.getByRole('row', { name: /Annual maximum/ })).toContainText('$1,500.00')
  await expect(page.getByRole('row', { name: /Annual maximum/ })).toContainText('$1,000.00')
})

test('insurance · clinical-only staff cannot open insurance pages or list API', async ({ page }) => {
  await page.goto('/login')
  await login(page, 'assistant')
  await expect(page).toHaveURL('/dashboard')
  await expect(page.getByRole('navigation', { name: 'Staff navigation' }).getByText('Insurance processing')).toHaveCount(0)
  expect((await page.goto('/insurance/new'))?.status()).toBe(403)
  expect(await page.evaluate(async () => (await fetch('/api/insurance')).status)).toBe(403)
})
