import { readFileSync } from 'node:fs'
import { botConfigurationSchema, type BotConfiguration } from '@quaerentor/contracts'

/** The owner's configuration of 0.1.0 as one bot's, the fixture of the contracts. */
export const ownerConfiguration: BotConfiguration = botConfigurationSchema.parse(
  JSON.parse(
    readFileSync(new URL('../../../contracts/test/fixtures/owner-configuration.json', import.meta.url), 'utf8')
  )
)
