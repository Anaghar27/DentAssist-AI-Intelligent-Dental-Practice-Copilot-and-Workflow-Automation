import { expect, test, type Page } from '@playwright/test'
import { getDemoPassword } from '../../scripts/lib/local-supabase'
import { DEMO_STAFF } from '../../scripts/lib/demo-data'

const password = getDemoPassword()
const urlPattern = /\/clinical-notes\/[0-9a-f-]{36}$/

async function login(page: Page, role: string) {
  const staff = DEMO_STAFF.find(item => item.key === role)!
  await page.locator('#email').fill(staff.email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const roles = [
  { key: 'dentist', label: 'Dentist', clinical: true, insurance: false },
  { key: 'assistant', label: 'Dental assistant', clinical: true, insurance: false },
  { key: 'admin_staff', label: 'Administrative staff', clinical: false, insurance: true },
  { key: 'practice_admin', label: 'Practice administrator', clinical: true, insurance: true },
]
for (const role of roles) {
  for (const mobile of [false, true]) {
    test(`foundation smoke · ${role.key} · ${mobile ? 'mobile' : 'desktop'}`, async ({ page }) => {
      await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 })
      await page.goto('/dashboard')
      await expect(page).toHaveURL(/\/login\?redirect=/)
      await login(page, role.key)
      await expect(page).toHaveURL('/dashboard')
      await expect(page.getByTestId('current-user')).toContainText(role.label)
      const metrics = page.getByRole('region', { name: 'Practice metrics' }).locator('dl > dd:first-of-type')
      await expect(metrics).toHaveText(Array.from({ length: 5 }, () => /^\d+$/))
      const signOut = page.getByRole('button', { name: 'Sign out', exact: true })
      await expect(signOut).toBeInViewport()
      const toggle = page.getByTestId('mobile-nav-toggle')
      if (mobile) {
        await expect(toggle).toHaveAttribute('aria-expanded', 'false')
        await toggle.click()
        await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      }
      const navigation = page.getByRole('navigation', { name: 'Staff navigation' })
      await expect(navigation.getByText(/Clinical documentation/)).toHaveCount(Number(role.clinical))
      await expect(navigation.getByText(/Insurance processing/)).toHaveCount(Number(role.insurance))
      await navigation.getByRole('link', { name: 'Patients' }).click()
      if (mobile) await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      const list = page.getByTestId(mobile ? 'patient-cards' : 'patient-table')
      await expect(list.locator('a[href^="/patients/"]')).toHaveCount(20)
      await list.locator('a[href^="/patients/"]').first().click()
      await expect(page.getByTestId('patient-detail')).toBeVisible()
      await page.getByRole('link', { name: 'DentAssist AI', exact: true }).click()
      await expect(page).toHaveURL('/dashboard')
      await expect(page.getByTestId('current-user')).toContainText(role.label)
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await expect(signOut).toBeInViewport()
      await signOut.click()
      await expect(page).toHaveURL('/login')
      expect(await page.evaluate(async () => (await fetch('/api/auth/me')).status)).toBe(401)
      await expect(page.getByRole('link', { name: 'DentAssist AI', exact: true })).toHaveAttribute('href', '/')
    })
  }
}

test('foundation smoke · inactive staff denied', async ({ page }) => {
  await page.goto('/login')
  await login(page, 'inactive')
  await expect(page.getByTestId('login-error')).toContainText('does not have an active staff profile')
  expect(await page.evaluate(async () => (await fetch('/api/auth/me')).status)).toBe(401)
})

test('staff sign-in submits the password currently displayed after autofill', async ({ page }) => {
  await page.goto('/login')
  await page.locator('#email').fill('assistant@dentassist.test')
  const passwordField = page.locator('#password')
  await passwordField.fill('stale-synthetic-password')
  // Some autofill tools replace the field value without dispatching an input event.
  await passwordField.evaluate((input: HTMLInputElement, value) => {
    input.value = value
  }, password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL('/dashboard')
  await expect(page.getByTestId('current-user')).toContainText('Dental assistant')
})

async function openClinicalForm(page: Page, role = 'assistant') {
  await page.goto('/clinical-notes/new')
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await login(page, role)
  await expect(page).toHaveURL('/clinical-notes/new')
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption({ index: 1 })
}

test('clinical · sample picker, paste workflow, evidence and filtering', async ({ page }) => {
  await openClinicalForm(page)
  await page.getByRole('combobox', { name: 'Fictional sample', exact: true }).selectOption('clinical-001')
  await expect(page.getByLabel('Transcript', { exact: true })).toHaveValue(/Cold sensitivity/)
  await page.getByRole('button', { name: 'Generate draft' }).click()
  await expect(page).toHaveURL(urlPattern)
  await expect(page.getByTestId('pending-review')).toContainText('Pending review')
  await expect(page.getByTestId('verified-source')).toContainText('Cold sensitivity')
  await expect(page.getByText('Assessment not stated', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Source evidence' })).toBeVisible()
  await expect(page.getByText(/Simulated AI output/)).toBeVisible()
  await page.getByRole('link', { name: 'Clinical notes', exact: true }).click()
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('pending_review')
  await expect(page.getByText('SOAP draft', { exact: false }).first()).toBeVisible()
})

test('clinical · TXT upload on mobile and source comparison', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openClinicalForm(page, 'dentist')
  await page.getByRole('radio', { name: 'Upload TXT' }).check()
  await page.getByLabel('Transcript TXT file').setInputFiles('data/synthetic-transcripts/clinical-002.txt')
  await page.getByRole('button', { name: 'Generate draft' }).click()
  await expect(page).toHaveURL(urlPattern)
  await expect(page.getByTestId('verified-source')).toContainText('Irritated gums')
  await expect(page.getByRole('heading', { name: 'SOAP draft' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('clinical · the portfolio consultation is available for Maya Bennett', async ({ page }) => {
  await openClinicalForm(page)
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption({ label: 'DEMO-P001 · Maya Bennett' })
  await page.getByRole('combobox', { name: 'Fictional sample', exact: true }).selectOption('Maya Bennett (DEMO-P001)')
  await expect(page.getByLabel('Transcript', { exact: true })).toHaveValue(/Patient: Maya Bennett/)
  await page.getByRole('button', { name: 'Generate draft' }).click()
  await expect(page).toHaveURL(urlPattern)
  await expect(page.getByTestId('verified-source')).toContainText('No radiographs were taken today.')
  await expect(page.getByText('Assessment not stated', { exact: true }).first()).toBeVisible()
  await expect(page.getByTestId('pending-review')).toContainText('Pending review')
})

test('clinical · admin staff cannot open the clinical page or API', async ({ page }) => {
  await page.goto('/login')
  await login(page, 'admin_staff')
  await expect(page).toHaveURL('/dashboard')
  const response = await page.goto('/clinical-notes/new')
  expect(response?.status()).toBe(403)
  expect(await page.evaluate(async () => (await fetch('/api/clinical-notes')).status)).toBe(403)
})

test('clinical · unsupported file displays a safe error', async ({ page }) => {
  await openClinicalForm(page)
  await page.getByRole('radio', { name: 'Upload TXT' }).check()
  await page.getByLabel('Transcript TXT file').setInputFiles({ name: 'synthetic.pdf', mimeType: 'application/pdf', buffer: Buffer.from('fictional') })
  await page.getByRole('button', { name: 'Generate draft' }).click()
  await expect(page.getByRole('alert')).toContainText('Choose a UTF-8 .txt file.')
  await expect(page).toHaveURL('/clinical-notes/new')
})
