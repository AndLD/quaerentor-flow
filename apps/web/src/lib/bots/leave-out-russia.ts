import { blockedSiteSchema, BOT_LANGUAGE, type BotLanguage } from '@quaerentor/contracts'
import { useSyncExternalStore } from 'react'
import { linesOf } from '@/lib/forms/lines'

// The option "Leave out media from Russia" (I-94): when the making of a bot offers it, and what a user types into the field of blocked sites.

/** The time zones of Ukraine by the names a runtime gives them: Kyiv's, old and new. No address of the network is looked up for this. */
const UKRAINE_TIME_ZONES: ReadonlySet<string> = new Set([
  'Europe/Kyiv',
  'Europe/Kiev',
  'Europe/Uzhgorod',
  'Europe/Zaporozhye'
])

/** The zone every account starts with, so that holding it says little of where the user is. */
const DEFAULT_ZONE = 'Europe/Kyiv'

const neverChanges = (): (() => void) => () => undefined
const browserZone = (): string | undefined => Intl.DateTimeFormat().resolvedOptions().timeZone
const noBrowser = (): undefined => undefined

/**
 * Whether the user is from Ukraine, by their time zone: the account's when the user chose another than the one every account starts with, else
 * the browser's (still unknown on the server, so nothing is offered before the page loads).
 */
export function isFromUkraine(accountZone: string, browser: string | undefined): boolean {
  if (accountZone !== DEFAULT_ZONE) return UKRAINE_TIME_ZONES.has(accountZone)
  return browser !== undefined && UKRAINE_TIME_ZONES.has(browser)
}

/** Whether the making of a bot offers the option: the bot writes in Russian and its user is from Ukraine. */
export function offersLeaveOutRussia(language: BotLanguage, fromUkraine: boolean): boolean {
  return language === BOT_LANGUAGE.Russian && fromUkraine
}

/** Whether the user of this page is from Ukraine, by their account's time zone and their browser's. */
export function useFromUkraine(accountZone: string): boolean {
  const browser = useSyncExternalStore(neverChanges, browserZone, noBrowser)
  return isFromUkraine(accountZone, browser)
}

/** A line of blocked sites as it is stored: lower case, and a whole ending in the letters of the network (`.рф` is `.xn--p1ai`). */
export function blockedSiteOf(line: string): string {
  const text = line.trim().toLowerCase()
  if (!text.startsWith('.')) return text
  try {
    return new URL(`http://x${text}`).hostname.slice(1)
  } catch {
    return text
  }
}

/** The blocked sites a user typed, one per line, or the number of the first line that is neither a domain nor an ending. */
export function blockedSitesOf(text: string): { readonly sites: string[] } | { readonly badLine: number } {
  const lines = linesOf(text).map(blockedSiteOf)
  const bad = lines.findIndex((line) => !blockedSiteSchema.safeParse(line).success)
  return bad === -1 ? { sites: [...new Set(lines)] } : { badLine: bad + 1 }
}
