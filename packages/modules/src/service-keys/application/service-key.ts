import { createHash } from 'node:crypto'
import { API_KEY_PROVIDER, type ApiKeyProvider } from '@quaerentor/contracts'
import type { SecretPlace } from '@quaerentor/kernel'

// The keys of the providers that the service owns, which its test runs spend and no other run does (record 0013).

/**
 * Why a key is out of use: a spent one until its period begins again; a refused one, and one an admin withdrew (task 21.7), until it is put
 * back.
 */
export const KEY_OUT_REASON = { Refused: 'refused', Spent: 'spent', Withdrawn: 'withdrawn' } as const
export type KeyOutReason = (typeof KEY_OUT_REASON)[keyof typeof KEY_OUT_REASON]

/**
 * Whose request a request of a key is: a test run's, which may take the whole cap, or a bot's of a user an admin put on the service's keys
 * (task 13.21), which leaves the part of the cap kept for the test runs.
 */
export const KEY_USE = { Test: 'test', Bots: 'bots' } as const
export type KeyUse = (typeof KEY_USE)[keyof typeof KEY_USE]

/** The part of every key's cap that the bots of the users on the service's keys never use, in hundredths, when no admin set another. */
export const DEFAULT_KEPT_FOR_TESTS_PERCENT = 30

/** How many requests of a period a use may count on a key of `cap`: a test run all of them, a bot's the cap less the part kept for the tests. */
export const capOfUse = (cap: number, use: KeyUse, keptPercent: number): number =>
  use === KEY_USE.Test ? cap : cap - Math.min(cap, Math.ceil((cap * Math.min(Math.max(keptPercent, 0), 100)) / 100))

/** The cap of a key that none was given for: Gemini's requests of a day and Tavily's credits of a month, less a margin. */
export const DEFAULT_KEY_CAPS: Readonly<Record<ApiKeyProvider, number>> = {
  [API_KEY_PROVIDER.Gemini]: 400,
  [API_KEY_PROVIDER.Tavily]: 900
}

/** What a key costs, in millionths of a dollar; all zero for a free key. */
export interface KeyPrices {
  readonly inputPerMillionTokens: number
  readonly outputPerMillionTokens: number
  readonly perRequest: number
}

export const FREE_PRICES: KeyPrices = { inputPerMillionTokens: 0, outputPerMillionTokens: 0, perRequest: 0 }

/** What one answered request used. */
export interface KeyTokens {
  readonly input: number
  readonly output: number
}

export const costOf = (prices: KeyPrices, tokens: KeyTokens): number =>
  Math.round(
    prices.perRequest +
      (tokens.input * prices.inputPerMillionTokens + tokens.output * prices.outputPerMillionTokens) / 1_000_000
  )

/** The zone whose midnight ends Gemini's day of requests. */
const GEMINI_ZONE = 'America/Los_Angeles'
const geminiDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: GEMINI_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})

/** The period of a provider's cap that `at` is in: a day of Gemini (`2026-12-21`), a month of Tavily (`2026-12`). */
export const keyPeriodOf = (provider: ApiKeyProvider, at: Date): string =>
  provider === API_KEY_PROVIDER.Tavily ? at.toISOString().slice(0, 7) : geminiDay.format(at)

/** Why a key cannot be used in the period, or nothing when it can. */
export const outIn = (
  out: { readonly reason: KeyOutReason; readonly period: string } | undefined,
  period: string
): KeyOutReason | undefined =>
  out !== undefined && (out.reason !== KEY_OUT_REASON.Spent || out.period === period) ? out.reason : undefined

/** The day (UTC) that a key's use is kept under for the chart of the last days (task 21.7). */
export const keyDayOf = (at: Date): string => at.toISOString().slice(0, 10)

/** Where a key of the service is kept: its record opens only there (record 0008). */
export const serviceKeyPlace = (id: string): SecretPlace => ({ table: 'service_keys', rowId: id, field: 'key' })

/** A digest of a key: a provider's key is long and random, so the digest tells nothing of it. */
export const fingerprintOf = (provider: ApiKeyProvider, key: string): string =>
  createHash('sha256').update(`${provider}:${key}`).digest('hex')
