import { z } from 'zod'

// The daily comparison of the subscriptions with the gateway's (task 17.12, record 0009): what one pass found, in the service's words.

const count = z.number().int().min(0)

/**
 * What one pass of the comparison found, in numbers alone (no name and no email of a person): the subscriptions read, the ones brought to the
 * gateway's state, the ones known to the service only (the gateway does not know them) and to the gateway only (the service does not know them),
 * both told and never changed, and the ones the gateway did not answer for, which are left as they were.
 */
export const comparisonReportSchema = z.strictObject({
  checked: count,
  repaired: count,
  serviceOnly: count,
  gatewayOnly: count,
  unreached: count
})

export type ComparisonReport = z.infer<typeof comparisonReportSchema>
