import { expect, type Page } from '@playwright/test'
import { newBotOf } from '../../src/lib/bots/new-bot'
import type { Language } from './account'

/** A bot made through the API, as the form makes it; its id. */
export async function makeBot(page: Page, language: Language, name = 'Energy news'): Promise<string> {
  const response = await page.request.post('/api/bots', { data: newBotOf({ name, topic: 'Energy' }, language) })
  if (!response.ok()) throw new Error(`The making of a test bot failed: ${String(response.status())}`)
  return ((await response.json()) as { id: string }).id
}

/** The page does not scroll sideways. */
export const noOverflow = async (page: Page): Promise<void> => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}
