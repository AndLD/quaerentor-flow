import { type ChildProcess, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { adminOf } from './support/admin'
import type { Language } from './support/account'
import { fitsDevice } from './support/device-width'
import { ADMIN_URL } from './support/ports'
import { messages } from '../src/i18n/messages'

// The fetching servers of the admin area (task 28.10): the page adds a server and shows its secret once, the server passes its check, one form saves what the servers
// read, a pause, a new secret and a taking away. The fetching server is the real one, the built `fetcher-main.js` started here with the secret that the page showed. What the servers
// read is the service's one state, so the spec runs alone, last, in its chain.

const FETCHER_ENTRY = join(__dirname, '..', '..', 'runner', 'dist', 'fetcher-main.js')

/** A port that nobody holds, for the fetching server of a test. */
const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => {
        resolve(port)
      })
    })
  })

const nameOf = (): string => `e2e-${randomUUID().slice(0, 8)}`

// The two languages change the same state: one after the other
test.describe.configure({ mode: 'serial' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = messages[language].AdminOutsideSources.manage
  const sources = messages[language].AdminOutsideSources.names

  test.describe(`the fetching servers of the admin area in ${language}`, () => {
    const started: ChildProcess[] = []

    test.afterEach(() => {
      for (const child of started.splice(0)) child.kill('SIGTERM')
    })

    const card = (page: Page, name: string): Locator => page.getByRole('region', { name, exact: true })
    const form = (page: Page): Locator => page.getByRole('form', { name: text.reads.formLabel })
    const fieldset = (page: Page, name: string): Locator =>
      form(page)
        .locator('fieldset')
        .filter({ has: page.locator('legend', { hasText: name }) })

    /** Adds a server by the page and says the secret that it showed. */
    async function add(page: Page, name: string): Promise<string> {
      const adding = page.getByRole('form', { name: text.add.formLabel })
      await adding.getByRole('textbox', { name: new RegExp(`^${text.add.name}`) }).fill(name)
      await adding.getByRole('textbox', { name: new RegExp(`^${text.add.address}`) }).fill(`http://${name}:3003`)
      await adding.getByRole('textbox', { name: new RegExp(`^${text.add.publicAddress}`) }).fill('main')
      await adding.getByRole('button', { name: text.add.submit }).click()
      const shown = page.getByRole('alertdialog', { name: text.secret.title.replace('{name}', name) })
      await expect(shown).toBeVisible()
      const secret = (await shown.locator('dd').first().innerText()).trim()
      expect(secret.length).toBeGreaterThanOrEqual(32)
      return secret
    }

    /** Starts the fetching server with its secret and points the row of the list at it: the page refuses the address of this very machine, which is where it listens. */
    async function start(page: Page, name: string, secret: string): Promise<void> {
      const port = await freePort()
      const child = spawn(process.execPath, [FETCHER_ENTRY], {
        env: {
          ...process.env,
          FETCHER_SECRET: secret,
          FETCHER_PORT: String(port),
          FETCHER_HOST: '127.0.0.1',
          LOG_LEVEL: 'silent'
        },
        stdio: 'ignore'
      })
      started.push(child)
      for (let waited = 0; waited < 50; waited += 1) {
        const open = await fetch(`http://127.0.0.1:${String(port)}/v1/ready`).then(
          () => true,
          () => false
        )
        if (open) break
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      const pointed = await page.request.post(
        `${ADMIN_URL}/?pointFetcher=${encodeURIComponent(name)}&address=${encodeURIComponent(`http://127.0.0.1:${String(port)}`)}`
      )
      expect(pointed.status()).toBe(204)
    }

    test('is for fetchers.manage alone: the others read the table, and the API refuses them', async ({ page }) => {
      await adminOf(page, language, ['outside.manage'])
      await page.goto(`/${language}/admin/outside-sources`)
      await expect(
        page.getByRole('table', { name: messages[language].AdminOutsideSources.fetchers.title })
      ).toBeVisible()
      await expect(form(page)).toHaveCount(0)
      await expect(page.getByRole('form', { name: text.add.formLabel })).toHaveCount(0)
      for (const [method, path] of [
        ['get', '/api/admin/fetching-servers'],
        ['put', '/api/admin/fetching-servers/rules'],
        ['post', '/api/admin/fetching-servers/x/check']
      ] as const) {
        expect((await page.request[method](path, method === 'get' ? {} : { data: {} })).status()).toBe(403)
      }
    })

    test('adds a server, checks it, gives it a source that the main server gives up in the same save, takes it back in the next, pauses it, and takes it away', async ({
      page
    }) => {
      await adminOf(page, language, ['outside.manage', 'fetchers.manage', 'audit.view'])
      const name = nameOf()
      await page.goto(`/${language}/admin/outside-sources`)
      expect(await fitsDevice(page)).toBe(true)

      // A name that is the main server's own is refused, with the reason
      const adding = page.getByRole('form', { name: text.add.formLabel })
      await adding.getByRole('textbox', { name: new RegExp(`^${text.add.name}`) }).fill(name)
      await adding.getByRole('textbox', { name: new RegExp(`^${text.add.address}`) }).fill('http://api:3001')
      await adding.getByRole('textbox', { name: new RegExp(`^${text.add.publicAddress}`) }).fill('main')
      await adding.getByRole('button', { name: text.add.submit }).click()
      await expect(adding.getByRole('alert')).toHaveText(text.add.problems['address-main'])
      await adding.getByRole('textbox', { name: new RegExp(`^${text.add.address}`) }).fill('http://127.0.0.1:3003')
      await adding.getByRole('button', { name: text.add.submit }).click()
      await expect(adding.getByRole('alert')).toHaveText(text.add.problems['address-machine'])

      // A good one: its secret is shown once, and it takes nothing until it is checked
      const secret = await add(page, name)
      expect(await fitsDevice(page)).toBe(true)
      await page.getByRole('button', { name: text.secret.done }).click()
      await expect(page.getByText(secret)).toHaveCount(0)
      await expect(card(page, name).getByText(text.server.notChecked)).toBeVisible()
      await expect(fieldset(page, name).getByText(text.reads.checkFirst)).toBeVisible()

      // It does not answer yet: nothing listens at its address
      await card(page, name).getByRole('button', { name: text.server.checkButton, exact: true }).click()
      await expect(card(page, name).getByRole('status')).toContainText(text.server.check['no-answer'])

      await start(page, name, secret)
      await card(page, name).getByRole('button', { name: text.server.checkButton, exact: true }).click()
      await expect(card(page, name).getByRole('status')).toContainText(text.server.check.ok)
      await expect(card(page, name).getByText(text.server.checked)).toBeVisible()

      // One save: the new server reads Google News, and the main server gives it up
      const mine = fieldset(page, name)
      await mine.getByRole('radio', { name: text.reads.mode.only }).check()
      await mine.getByRole('checkbox', { name: sources['google-news'] }).check()
      await mine.getByRole('checkbox', { name: text.reads.stopOnMain }).check()
      const table = form(page).getByRole('table', { name: text.reads.tableLabel })
      await expect(table).toContainText(name)
      expect(await fitsDevice(page)).toBe(true)
      await form(page).getByRole('button', { name: text.reads.save }).click()
      await expect(form(page).getByRole('button', { name: text.reads.save })).toBeDisabled()
      const saved = (await (await page.request.get('/api/admin/fetching-servers')).json()) as {
        servers: { name: string; reads: unknown }[]
      }
      expect(saved.servers.map(({ name: each, reads }) => [each, reads])).toEqual(
        expect.arrayContaining([
          ['main', { kind: 'except', sources: ['google-news'] }],
          [name, { kind: 'only', sources: ['google-news'] }]
        ])
      )

      // A source left with no server is refused, with its name, before anything is sent
      await mine.getByRole('radio', { name: text.reads.mode.only }).check()
      await mine.getByRole('checkbox', { name: sources['google-news'] }).uncheck()
      await expect(form(page).getByRole('alert')).toContainText(sources['google-news'])
      await expect(form(page).getByRole('button', { name: text.reads.save })).toBeDisabled()
      await form(page).getByRole('button', { name: text.reads.undo }).click()

      // The next save gives it back to the main server
      await mine.getByRole('checkbox', { name: text.reads.stopOnMain }).uncheck()
      await form(page).getByRole('button', { name: text.reads.save }).click()
      await expect(form(page).getByRole('button', { name: text.reads.save })).toBeDisabled()
      const back = (await (await page.request.get('/api/admin/fetching-servers')).json()) as {
        servers: { name: string; reads: unknown }[]
      }
      expect(back.servers.find(({ name: each }) => each === 'main')?.reads).toEqual({ kind: 'all' })

      // A pause is never refused, and says how many requests it has left
      await card(page, name).getByRole('button', { name: text.server.pause, exact: true }).click()
      await expect(card(page, name).getByText(text.server.paused)).toBeVisible()
      await expect(card(page, name).getByRole('button', { name: text.server.resume, exact: true })).toBeVisible()
      await card(page, name).getByRole('button', { name: text.server.resume, exact: true }).click()
      await expect(card(page, name).getByRole('button', { name: text.server.pause, exact: true })).toBeVisible()

      // A new secret, asked first and shown once
      await card(page, name).getByRole('button', { name: text.server.newSecret, exact: true }).click()
      await card(page, name)
        .getByRole('alertdialog')
        .getByRole('button', { name: text.server.giveSecret, exact: true })
        .click()
      await expect(page.getByRole('alertdialog', { name: text.secret.title.replace('{name}', name) })).toBeVisible()
      await page.getByRole('button', { name: text.secret.done }).click()
      // It holds from the next request: the server, which has the old one, no longer passes
      await card(page, name).getByRole('button', { name: text.server.checkButton, exact: true }).click()
      await expect(card(page, name).getByRole('status')).toContainText(text.server.check['wrong-secret'])

      // Taken away
      await card(page, name).getByRole('button', { name: text.server.remove, exact: true }).click()
      await card(page, name)
        .getByRole('alertdialog')
        .getByRole('button', { name: text.server.removeYes, exact: true })
        .click()
      await expect(card(page, name)).toHaveCount(0)
      expect(await fitsDevice(page)).toBe(true)

      const audited = await page.request.post('/api/admin/audit/search', { data: { target: name } })
      expect(audited.ok()).toBe(true)
      const log = JSON.stringify(await audited.json())
      for (const action of ['fetcher.add', 'fetcher.check', 'fetcher.pause', 'fetcher.secret', 'fetcher.remove']) {
        expect(log).toContain(action)
      }
      expect(log).not.toContain(secret)
      const reads = await page.request.post('/api/admin/audit/search', { data: {} })
      expect(JSON.stringify(await reads.json())).toContain('fetcher.reads')
    })
  })
}
