import { describeError, readEnvironment, systemClock } from '@quaerentor/kernel'
import { createDatabase } from '@quaerentor/modules/database'
import { createLogger } from '@quaerentor/modules/logging'
import { HybridSecretCipher } from '@quaerentor/modules/secrets'
import { createManagedBots } from '@quaerentor/modules/telegram-bots'
import { environmentSchema } from './environment.js'

// When the service's Telegram bot's token leaks (risk R22): after its new one is set, every managed bot of the users gets a new token, so that
// the old ones stop working. Run on the server with the runner's environment: `node apps/runner/dist/replace-bot-tokens.js`.

async function main(): Promise<void> {
  const environment = readEnvironment(environmentSchema, process.env)
  if (environment.SERVICE_TELEGRAM_BOT_TOKEN === '' || environment.SECRETS_PRIVATE_KEYS === '') {
    throw new Error('SERVICE_TELEGRAM_BOT_TOKEN and SECRETS_PRIVATE_KEYS must be set')
  }
  const database = createDatabase(environment.DATABASE_URL)
  try {
    const managed = createManagedBots({
      database,
      cipher: new HybridSecretCipher(environment.SECRETS_PUBLIC_KEY, environment.SECRETS_PRIVATE_KEYS),
      apiUrl: environment.TELEGRAM_API_URL,
      token: environment.SERVICE_TELEGRAM_BOT_TOKEN,
      clock: systemClock,
      log: createLogger({ level: environment.LOG_LEVEL, service: 'replace-bot-tokens' })
    })
    const { replaced, failed } = await managed.replaceAll()
    process.stdout.write(`replaced: ${String(replaced)}, failed: ${failed.length === 0 ? 'none' : failed.join(', ')}\n`)
    if (failed.length > 0) process.exitCode = 1
  } finally {
    await database.$disconnect()
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${describeError(error)}\n`)
  process.exitCode = 1
})
