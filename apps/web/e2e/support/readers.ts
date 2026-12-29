import type { Page } from '@playwright/test'
import { ADMIN_URL } from './ports'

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
