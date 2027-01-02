import { ALARM_KIND_IDS, ALARM_KINDS, ALARM_SEVERITY, alarmKindIsOnAtFirst } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'

// The alarm chat of the admin area (I-245), in the six languages, on the desktop and on the phone: every kind with its switch, a switch that holds, the
// question before a red kind is switched off, and who may open the page. The specs share one API, so a spec leaves the switches as it found them, and
// each spec of a language and a device takes a kind of its own; the chat of the e2e service is not set, so what a switch holds is read from the API.

const LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const satisfies readonly AccountLanguage[]
// A kind that is off at first is switched on by its first press, so the specs that switch off take kinds that are on
const YELLOW = ALARM_KINDS.filter(
  ({ id, severity }) => severity === ALARM_SEVERITY.Yellow && alarmKindIsOnAtFirst(id)
).map(({ id }) => id)
const RED = ALARM_KINDS.filter(({ severity }) => severity === ALARM_SEVERITY.Red).map(({ id }) => id)

interface Switches {
  readonly switches: { readonly kind: string; readonly enabled: boolean }[]
}

for (const [at, language] of LANGUAGES.entries()) {
  const words = messages[language]
  const own = YELLOW[at % YELLOW.length] ?? 'roles_changed'
  const red = RED[at % RED.length] ?? 'runner_down'

  test.describe(`the alarm chat of the admin area in ${language}`, () => {
    test('has every kind of the list with its switch, and nothing cut at the width of the device', async ({ page }) => {
      await adminOf(page, language, ['alarms.manage'])
      await page.goto(`/${language}/admin/alarm-chat`)

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.Admin.alarmChatPage.title)
      await expect(page.getByRole('switch')).toHaveCount(ALARM_KIND_IDS.length)
      for (const kind of ALARM_KIND_IDS) {
        await expect(page.getByTestId(`alarm-kind-${kind}`)).toContainText(words.AdminAlarmChat.kinds[kind].name)
      }
      expect(await fitsDevice(page)).toBe(true)
    })

    test('switches a kind off and on again, which the API holds, and tells who did it and when', async ({
      page,
      request
    }) => {
      await adminOf(page, language, ['alarms.manage', 'audit.view'])
      await page.goto(`/${language}/admin/alarm-chat`)
      const row = page.getByTestId(`alarm-kind-${own}`)

      await row.getByRole('switch').click()

      await expect(row.getByRole('switch')).not.toBeChecked()
      await expect(page.getByTestId(`alarm-kind-${own}-changed`)).not.toContainText(words.AdminAlarmChat.neverChanged)
      const off = (await (await page.request.get('/api/admin/alarm-switches')).json()) as Switches
      expect(off.switches.find(({ kind }) => kind === own)?.enabled).toBe(false)
      // The scripts outside the API read it with no session
      const open = await request.get('/api/alarm-switches')
      expect(open.status()).toBe(200)
      expect(((await open.json()) as { off: string[] }).off).toContain(own)

      await row.getByRole('switch').click()
      await expect(row.getByRole('switch')).toBeChecked()
      const on = (await (await page.request.get('/api/admin/alarm-switches')).json()) as Switches
      expect(on.switches.find(({ kind }) => kind === own)?.enabled).toBe(true)
      expect(await auditOf(page, own)).toBeGreaterThanOrEqual(2)
    })

    test('asks before a red kind is switched off, and says what the chat will not hear', async ({ page }) => {
      await adminOf(page, language, ['alarms.manage'])
      await page.goto(`/${language}/admin/alarm-chat`)
      const row = page.getByTestId(`alarm-kind-${red}`)

      await row.getByRole('switch').click()

      const question = row.getByRole('alertdialog')
      await expect(question).toContainText(words.AdminAlarmChat.kinds[red].tells)
      expect(await fitsDevice(page)).toBe(true)
      await question.getByRole('button', { name: words.AdminAlarmChat.cancel }).click()
      await expect(question).toHaveCount(0)
      await expect(row.getByRole('switch')).toBeChecked()

      await row.getByRole('switch').click()
      await question.getByRole('button', { name: words.AdminAlarmChat.confirm }).click()
      await expect(row.getByRole('switch')).not.toBeChecked()

      await row.getByRole('switch').click()
      await expect(row.getByRole('switch')).toBeChecked()
    })

    test('is not found for an admin without alarms.manage, whom the API refuses too', async ({ page }) => {
      await adminOf(page, language, ['users.view'])

      await page.goto(`/${language}/admin/alarm-chat`)

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.NotFound.title)
      expect((await page.request.get('/api/admin/alarm-switches')).status()).toBe(403)
      expect((await page.request.put(`/api/admin/alarm-switches/${own}`, { data: { enabled: false } })).status()).toBe(
        403
      )
    })
  })
}

/** How many entries of the audit log name the kind. */
async function auditOf(page: Page, kind: string): Promise<number> {
  const answer = await page.request.post('/api/admin/audit/search', {
    data: { action: 'alarm_switch.set', target: kind }
  })
  expect(answer.status()).toBe(200)
  return ((await answer.json()) as { entries: unknown[] }).entries.length
}
