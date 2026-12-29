import { expect, type Page } from '@playwright/test'
import { randomInt } from 'node:crypto'
import { ADMIN_URL } from './ports'

/** A Telegram id that no other run of the specs holds: ten digits, as a real one has. */
export const newTelegramId = (): string => String(7_000_000_000 + randomInt(0, 999_999_999))

/** A reader as the service's bot would have made them by Start, seeded in the specs' store; their id. */
export async function seedReader(
  page: Page,
  reader: { state?: string; nickname: string; name: string; language?: string; wantsBack?: boolean }
): Promise<string> {
  const id = newTelegramId()
  const query = new URLSearchParams({
    seedReader: id,
    nickname: reader.nickname,
    name: reader.name,
    state: reader.state ?? 'active',
    language: reader.language ?? 'uk',
    wantsBack: String(reader.wantsBack ?? false)
  })
  expect((await page.request.post(`${ADMIN_URL}/?${query.toString()}`)).status()).toBe(204)
  return id
}

/** The chat of an account of this email, joined to the service's bot though no invitation was pressed; its id. */
export async function joinChat(page: Page, email: string, name: string): Promise<string> {
  const id = newTelegramId()
  const query = new URLSearchParams({ joinChat: email, chatId: id, name })
  expect((await page.request.post(`${ADMIN_URL}/?${query.toString()}`)).status()).toBe(204)
  return id
}

/** The service's Telegram bot of the specs (`apps/api/test/e2e/support/backend.mjs`), which the address of a link in Telegram names. */
export const SERVICE_BOT = 'flow_e2e_bot'

/** A working invitation link of the readers of a bot, made as the admin's page makes one (27.3): in a language, for a bot or for the service; its code. */
export async function makeReaderLink(page: Page, language: string, botId?: string): Promise<string> {
  const made = await page.request.post(
    `${ADMIN_URL}/?readerLink=${language}${botId === undefined ? '' : `&bot=${botId}`}`
  )
  if (!made.ok()) throw new Error(`The making of a test link failed: ${String(made.status())}`)
  return ((await made.json()) as { code: string }).code
}

/** Cancels the link of a code: nobody new comes in by it. */
export async function cancelReaderLink(page: Page, code: string): Promise<void> {
  const cancelled = await page.request.post(`${ADMIN_URL}/?cancelReaderLink=${code}`)
  if (!cancelled.ok()) throw new Error(`The cancelling of a test link failed: ${String(cancelled.status())}`)
}

/** What Telegram's own address of a link is: the plain one, which opens the app where there is one. */
export const telegramAddressOf = (code: string): string => `https://t.me/${SERVICE_BOT}?start=${code}`

/** The chats that the service's Telegram bot has sent a message to, in the order of the sends (I-238). */
export const chatsSentTo = async (page: Page): Promise<string[]> =>
  (await (
    await page.request.get(`${ADMIN_URL}/?sentChats=${encodeURIComponent('555:service-bot-of-the-specs')}`)
  ).json()) as string[]
