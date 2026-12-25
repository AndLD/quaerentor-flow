import type { SecretPlace } from '@quaerentor/kernel'

/** Where a destination's token is kept: a record opens only there (record 0008). */
export const tokenPlace = (botId: string, destinationId: string): SecretPlace => ({
  table: 'bot_secrets',
  rowId: `${botId}/${destinationId}`,
  field: 'token'
})

/** Where a secret of a bot's data requests is kept, by its name: a record opens only there (record 0008). */
export const requestSecretPlace = (botId: string, name: string): SecretPlace => ({
  table: 'request_secrets',
  rowId: `${botId}/${name}`,
  field: 'value'
})
