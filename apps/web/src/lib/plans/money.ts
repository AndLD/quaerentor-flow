import { MOST_PRICE_CENTS } from '@quaerentor/contracts'

/** An amount in cents as the pages write it: dollars and cents, with the dollar sign (prices are in USD, the tax included). */
export const formatUsd = (cents: number): string =>
  cents % 100 === 0 ? `$${String(cents / 100)}` : `$${(cents / 100).toFixed(2)}`

/** The amount in cents for the text of a field in dollars ("3", "3.5", "3.50"), or NaN for a text that is no amount, so that the schema refuses it. */
export function centsOf(text: string): number {
  const trimmed = text.trim()
  return /^\d{1,5}(\.\d{1,2})?$/.test(trimmed) ? Math.round(Number(trimmed) * 100) : Number.NaN
}

/** The text of a field for an amount in cents: "3.00". */
export const dollarsOf = (cents: number): string => (cents / 100).toFixed(2)

/** The most a price may be, in dollars, for the words of the error. */
export const MOST_PRICE_DOLLARS = MOST_PRICE_CENTS / 100
