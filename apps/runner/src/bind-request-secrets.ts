import { describeError, readEnvironment } from '@quaerentor/kernel'
import { createDatabase } from '@quaerentor/modules/database'
import { createLogger } from '@quaerentor/modules/logging'
import { HybridSecretCipher } from '@quaerentor/modules/secrets'
import { moveStoredSecrets } from './bind-secrets.js'
import { environmentSchema } from './environment.js'

// The move of the keys of the data requests that task 22.2 makes (a key is sent only to the origins it was given for): a runner does it when it starts, so that
// nothing is asked of the owner, and this command does it by hand, and again, which finds nothing more to move. `bind-request-secrets back` is the way back to
// 0.2.10, which reads a key as its value alone. Run on the server with the runner's environment: `node apps/runner/dist/bind-request-secrets.js [back]`.

async function main(): Promise<number> {
  const environment = readEnvironment(environmentSchema, process.env)
  if (environment.SECRETS_PUBLIC_KEY === '' || environment.SECRETS_PRIVATE_KEYS === '') {
    throw new Error('SECRETS_PUBLIC_KEY and SECRETS_PRIVATE_KEYS must be set')
  }
  const [mode, ...rest] = process.argv.slice(2)
  if (rest.length > 0 || (mode !== undefined && mode !== 'back')) {
    process.stderr.write('usage: bind-request-secrets [back]\n')
    return 2
  }
  const database = createDatabase(environment.DATABASE_URL)
  try {
    const cipher = new HybridSecretCipher(environment.SECRETS_PUBLIC_KEY, environment.SECRETS_PRIVATE_KEYS)
    const log = createLogger({ level: environment.LOG_LEVEL, service: 'bind-request-secrets' })
    const { moved, failed } = await moveStoredSecrets(database, cipher, log, mode === 'back')
    process.stdout.write(`moved: ${String(moved)}, not opened: ${String(failed)}\n`)
    return failed > 0 ? 1 : 0
  } finally {
    await database.$disconnect()
  }
}

main()
  .then((code) => {
    process.exitCode = code
  })
  .catch((error: unknown) => {
    process.stderr.write(`${describeError(error)}\n`)
    process.exitCode = 1
  })
