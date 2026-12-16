import type { SecretPlace } from '@quaerentor/kernel'

/** Where a destination's token is kept: a record opens only there (record 0008). */
export const tokenPlace = (botId: string, destinationId: string): SecretPlace => ({
  table: 'bot_secrets',
  rowId: `${botId}/${destinationId}`,
  field: 'token'
})

/** The name of a fixed item's secret header among its bot's request secrets: `<item>/<request>/<header>`, the header in lower case. */
export const requestSecretName = (itemId: string, requestId: string, header: string): string =>
  `${itemId}/${requestId}/${header.toLowerCase()}`

/** Where a secret header of a data request is kept: a record opens only there (record 0008). */
export const requestSecretPlace = (botId: string, name: string): SecretPlace => ({
  table: 'request_secrets',
  rowId: `${botId}/${name}`,
  field: 'value'
})
