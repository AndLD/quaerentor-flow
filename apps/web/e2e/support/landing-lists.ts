import { type APIRequestContext, expect, type Page } from '@playwright/test'
import { messages } from '../../src/i18n/messages'
import type { AccountLanguage } from './account'

interface Lists {
  readonly settings: { readonly shown: number; readonly reserve: number }
  readonly lists: readonly {
    readonly language: string
    readonly version: number
    readonly bots: readonly { readonly botId: string }[]
  }[]
}

/** The lists of the landing page as the API of an admin who may manage them says them. */
export async function landingLists(request: APIRequestContext): Promise<Lists> {
  const response = await request.get('/api/admin/bots-library/landing')
  expect(response.ok(), 'the lists of the landing page are read').toBe(true)
  return (await response.json()) as Lists
}

/** Saves the list of a language whole, as the page does, against the version that stands now. */
export async function setLandingList(
  request: APIRequestContext,
  language: string,
  botIds: readonly string[]
): Promise<void> {
  const version = (await landingLists(request)).lists.find((list) => list.language === language)?.version ?? 0
  const response = await request.put(`/api/admin/bots-library/landing/${language}`, {
    data: { version, bots: botIds }
  })
  expect(response.ok(), `the list of ${language} is saved`).toBe(true)
}

/** Empties every list that holds a bot: the specs that read the landing page find it as it was. */
export async function clearLandingLists(request: APIRequestContext): Promise<void> {
  for (const list of (await landingLists(request)).lists) {
    if (list.bots.length > 0) await setLandingList(request, list.language, [])
  }
}

/**
 * Makes the list of a language, bot by bot, in the admin's page, as an admin does: each act also ends the web server's kept copy of the landing page, which a save
 * through the API does not (it ends by itself within a minute). `uiLanguage` is the language of the page, and `listLanguage` the list that is chosen.
 */
export async function fillListInPage(
  page: Page,
  uiLanguage: AccountLanguage,
  listLanguage: string,
  names: readonly string[]
): Promise<void> {
  const text = messages[uiLanguage].AdminBotsLibrary.landingLists
  await page.goto(`/${uiLanguage}/admin/bots-library`)
  const card = page.getByRole('region', { name: text.title })
  await card.getByLabel(text.language).selectOption(listLanguage)
  // A bot that no list held was put in the list of its own language too, so the list may hold some of the bots already: the others are added, and the order is made by the buttons
  for (const name of names) {
    if ((await card.getByTestId('landing-bot').filter({ hasText: name }).count()) > 0) continue
    await card.getByLabel(text.add.searchLabel).fill(name)
    await card.getByRole('button', { name: text.add.search, exact: true }).click()
    await card.getByRole('button', { name: text.add.add.replace('{name}', name) }).click()
    await expect(card.getByTestId('landing-bot').filter({ hasText: name })).toHaveCount(1)
  }
  for (const [place, name] of names.entries()) {
    const rows = card.getByTestId('landing-bot')
    while ((await rows.nth(place).textContent())?.includes(name) !== true) {
      const at = (await rows.allTextContents()).findIndex((row) => row.includes(name))
      await card.getByRole('button', { name: text.up.replace('{name}', name) }).click()
      await expect(rows.nth(at - 1)).toContainText(name)
    }
  }
}

/** Takes every bot out of the lists of the languages given, in the admin's page (see `fillListInPage`), and then through the API of any that is left. */
export async function emptyListsInPage(
  page: Page,
  uiLanguage: AccountLanguage,
  listLanguages: readonly string[]
): Promise<void> {
  const text = messages[uiLanguage].AdminBotsLibrary.landingLists
  await page.goto(`/${uiLanguage}/admin/bots-library`)
  const card = page.getByRole('region', { name: text.title })
  for (const listLanguage of listLanguages) {
    await card.getByLabel(text.language).selectOption(listLanguage)
    while ((await card.getByTestId('landing-bot').count()) > 0) {
      const before = await card.getByTestId('landing-bot').count()
      await card.getByTestId('landing-bot').first().getByRole('button', { name: /./ }).last().click()
      await expect(card.getByTestId('landing-bot')).toHaveCount(before - 1)
    }
  }
  await clearLandingLists(page.request)
}
