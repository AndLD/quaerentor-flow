import { type ChildProcess, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { adminOf } from '../support/admin'
import { ADMIN_URL } from '../support/ports'

// A throwaway look at the page (not committed): screenshots of the states that the task names, to the scratchpad.
const OUT = '/private/tmp/claude-501/s/370398939824/scratchpad/look'
const FETCHER_ENTRY = join(__dirname, '..', '..', '..', 'runner', 'dist', 'fetcher-main.js')

test('looks', async ({ page }, info) => {
  test.setTimeout(180_000)
  const device = info.project.name.includes('phone') ? 'phone' : 'desktop'
  await adminOf(page, 'en', ['outside.manage', 'fetchers.manage'])
  await page.goto('/en/admin/outside-sources')
  const name = `look-${randomUUID().slice(0, 5)}`
  const adding = page.getByRole('form', { name: 'Add a fetching server' })
  await adding.getByRole('textbox', { name: /^Name/ }).fill(name)
  await adding.getByRole('textbox', { name: /^Address the main server asks it on/ }).fill('http://api:3001')
  await adding.getByRole('textbox', { name: /^Public address it goes out by/ }).fill('main')
  await adding.getByRole('button', { name: 'Add the server' }).click()
  await expect(adding.getByRole('alert')).toBeVisible()
  await page.screenshot({ path: `${OUT}/${device}-1-refused-address.png`, fullPage: true })
  await adding.getByRole('textbox', { name: /^Address the main server asks it on/ }).fill(`http://${name}:3003`)
  await adding.getByRole('button', { name: 'Add the server' }).click()
  const shown = page.getByRole('alertdialog', { name: `The secret of ${name}` })
  await expect(shown).toBeVisible()
  const secret = (await shown.locator('dd').first().innerText()).trim()
  await shown.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${OUT}/${device}-2-secret.png`, fullPage: true })
  await page.getByRole('button', { name: 'I have started it' }).click()
  const card = page.getByRole('region', { name, exact: true })
  await card.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(card.getByRole('status')).toBeVisible()
  await card.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${OUT}/${device}-3-no-answer.png`, fullPage: true })

  const child: ChildProcess = spawn(process.execPath, [FETCHER_ENTRY], {
    env: { ...process.env, FETCHER_SECRET: secret, FETCHER_PORT: '39177', FETCHER_HOST: '127.0.0.1', LOG_LEVEL: 'silent' },
    stdio: 'ignore'
  })
  try {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await page.request.post(`${ADMIN_URL}/?pointFetcher=${name}&address=${encodeURIComponent('http://127.0.0.1:39177')}`)
    await card.getByRole('button', { name: 'Check', exact: true }).click()
    await expect(card.getByRole('status')).toContainText('passed the check')
    const mine = page.getByRole('form', { name: 'What each server reads' }).locator('fieldset').filter({ has: page.locator('legend', { hasText: name }) })
    await mine.getByRole('radio', { name: 'Only the sources named' }).check()
    await mine.getByRole('checkbox', { name: 'Google News' }).check()
    await mine.getByRole('checkbox', { name: 'Stop reading them on the main server' }).check()
    await page.getByRole('form', { name: 'What each server reads' }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/${device}-4-form.png`, fullPage: true })
    // Another admin saves first: the save is refused for it
    await page.request.post(`/api/admin/fetching-servers/${name}/pause`, { data: { paused: true, confirmed: true } })
    await page.request.post(`/api/admin/fetching-servers/${name}/pause`, { data: { paused: false } })
    await page.getByRole('button', { name: 'Save all the servers at once' }).click()
    await expect(page.getByText('Another admin changed the servers since you opened this form.')).toBeVisible()
    await page.screenshot({ path: `${OUT}/${device}-5-refused-save.png`, fullPage: true })
    await page.getByRole('button', { name: 'Take their version and drop mine' }).click()
    await card.getByRole('button', { name: 'Pause', exact: true }).click()
    await expect(card.getByText('Paused: it takes no new request')).toBeVisible()
    await card.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/${device}-6-paused.png`, fullPage: true })
  } finally {
    child.kill('SIGTERM')
    await page.request.post(`/api/admin/fetching-servers/${name}/remove`, { data: { withoutWaiting: true } })
  }
})
