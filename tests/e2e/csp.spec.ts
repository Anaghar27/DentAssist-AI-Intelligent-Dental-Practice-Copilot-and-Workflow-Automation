import { expect, test } from '@playwright/test'

test('enforced CSP blocks unknown scripts and frames while Nuxt navigation works', async ({ page }) => {
  const response = await page.goto('/login')
  const policy = (await response?.allHeaders())?.['content-security-policy']
  expect(policy).toContain('\'sha256-')
  const blocked = await page.evaluate(async () => {
    const blocked = new Set<string>()
    document.addEventListener('securitypolicyviolation', event => blocked.add(event.effectiveDirective))
    const script = document.createElement('script')
    script.textContent = 'document.documentElement.dataset.unsafeScriptRan = "true"'
    document.head.append(script)
    const frame = document.createElement('iframe')
    frame.src = 'https://example.invalid/'
    document.body.append(frame)
    await new Promise(resolve => setTimeout(resolve, 200))
    return { directives: [...blocked], scriptRan: document.documentElement.dataset.unsafeScriptRan }
  })
  expect(blocked.directives).toEqual(expect.arrayContaining(['script-src-elem', 'frame-src']))
  expect(blocked.scriptRan).toBeUndefined()
  await page.getByRole('link', { name: 'Education library' }).click()
  await expect(page).toHaveURL('/education')
})
