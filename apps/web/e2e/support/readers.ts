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
