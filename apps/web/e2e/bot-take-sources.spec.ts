import { expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, noOverflow } from './support/bots'

// The bots' taking of new sources by themselves (28.8): a checkbox on the page of a bot's sources, on at first and saved as a new version of the settings, and the
// service's one switch on the page Search of the admin area, which wins over the checkbox, keeps its choice and says so on the page. The switch is the service's one
// state, so this spec runs alone, and puts it back on at its end whatever happened.

const TEXT = {
  uk: {
    card: 'Нові джерела',
    box: 'Додавати нові джерела самому',
    save: 'Зберегти',
    saved: /Збережено/,
    adminCard: 'Додавання нових джерел',
    adminBox: 'Дозволити ботам додавати нові джерела самим',
    isOn: /^Увімкнено: боти додають нові джерела самі/,
    isOff: /^Вимкнено: жоден бот не додає нових джерел/
  },
  en: {
    card: 'New sources',
    box: 'Add new sources by itself',
    save: 'Save',
    saved: /Saved/,
    adminCard: 'Taking new sources',
    adminBox: 'Let the bots take new sources by themselves',
    isOn: /^On: bots add new sources by themselves/,
    isOff: /^Off: no bot adds a new source/
  }
} as const

interface SavedBot {
  version: number
  configuration: { sources: { outlets: { addByItself: boolean } } }
}

const botOf = async (page: Page, id: string): Promise<SavedBot> =>
  (await (await page.request.get(`/api/bots/${id}`)).json()) as SavedBot

const serviceTakes = async (page: Page): Promise<boolean> =>
  ((await (await page.request.get('/api/outlet-settings')).json()) as { botsTakeSources: boolean }).botsTakeSources

test.describe.configure({ mode: 'serial' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test(`the checkbox of a bot and the switch of the service, in ${language}`, async ({ browser, page }) => {
    test.slow()
    const admin = await browser.newContext()
    const adminPage = await admin.newPage()
    await adminOf(adminPage, language, ['outlets.manage'])
    try {
      await signedInAccount(page, language)
      const id = await makeBot(page, language)
      // On for a bot that is made, as it is for the bots that exist
      expect((await botOf(page, id)).configuration.sources.outlets.addByItself).toBe(true)

      await page.goto(`/${language}/app/bots/${id}/sources`)
      const card = page.getByRole('region', { name: text.card, exact: true })
      await expect(card.getByLabel(text.box)).toBeChecked()
      await noOverflow(page)

      // Switched off and saved: a new version of the settings, and only that setting changes
      const before = await botOf(page, id)
      await card.getByLabel(text.box).uncheck()
      await card.getByRole('button', { name: text.save, exact: true }).click()
      await expect(card.getByRole('status')).toContainText(text.saved)
      const off = await botOf(page, id)
      expect(off.version).toBe(before.version + 1)
      expect(off.configuration.sources.outlets.addByItself).toBe(false)

      // The service's switch is on at first, and an admin of the outlets turns it off
      expect(await serviceTakes(page)).toBe(true)
      await adminPage.goto(`/${language}/admin/search`)
      const switchCard = adminPage.getByRole('region', { name: text.adminCard, exact: true })
      await expect(switchCard.getByTestId('take-state')).toHaveText(text.isOn)
      await switchCard.getByLabel(text.adminBox).uncheck()
      await switchCard.getByRole('button', { name: text.save, exact: true }).click()
      await expect(switchCard.getByTestId('take-state')).toHaveText(text.isOff)
      await noOverflow(adminPage)
      expect(await serviceTakes(page)).toBe(false)

      // The bot's page says so, shows the bot's own choice as it was kept, and does not let it be changed
      await page.goto(`/${language}/app/bots/${id}/sources`)
      await expect(card.getByLabel(text.box)).toBeDisabled()
      await expect(card.getByLabel(text.box)).not.toBeChecked()
      await expect(card.getByTestId('service-off')).toBeVisible()
      await expect(card.getByRole('button', { name: text.save, exact: true })).toHaveCount(0)
      await noOverflow(page)
      expect((await botOf(page, id)).version).toBe(off.version)

      // Turned on again, the bot's own choice is as it was
      await switchCard.getByLabel(text.adminBox).check()
      await switchCard.getByRole('button', { name: text.save, exact: true }).click()
      await expect(switchCard.getByTestId('take-state')).toHaveText(text.isOn)
      await page.reload()
      await expect(card.getByLabel(text.box)).toBeEnabled()
      await expect(card.getByLabel(text.box)).not.toBeChecked()
      await expect(card.getByTestId('service-off')).toHaveCount(0)
    } finally {
      // Whatever happened, the service's switch is left on for the specs after this one
      await adminPage.request.put('/api/admin/outlet-settings', { data: { botsTakeSources: true } })
      await admin.close()
    }
  })
}
