import { describeError, readEnvironment } from '@quaerentor/kernel'
import { createDatabase } from '@quaerentor/modules/database'
import { createLogger } from '@quaerentor/modules/logging'
import { createSecretRotation, rotationCommand } from '@quaerentor/modules/secret-rotation'
import { HybridSecretCipher } from '@quaerentor/modules/secrets'
import { environmentSchema } from './environment.js'

// The job that moves every stored secret to the key pair of SECRETS_PUBLIC_KEY (record 0008, I-124), and tells when none names an older one,
// so that its private key can be retired. Run on the server with the runner's environment, where SECRETS_PRIVATE_KEYS holds the new and the
// old key pairs: `node apps/runner/dist/rotate-secrets.js run`, then `... check [old-key-id]`. A stop (SIGINT, SIGTERM) comes after the batch;
// `docker exec` does not pass one on, so the operator's stop is a kill of this process.

async function main(): Promise<number> {
  const environment = readEnvironment(environmentSchema, process.env)
  if (environment.SECRETS_PUBLIC_KEY === '' || environment.SECRETS_PRIVATE_KEYS === '') {
    throw new Error('SECRETS_PUBLIC_KEY and SECRETS_PRIVATE_KEYS must be set')
  }
  let stop = false
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => (stop = true))
  const database = createDatabase(environment.DATABASE_URL)
  try {
    const cipher = new HybridSecretCipher(environment.SECRETS_PUBLIC_KEY, environment.SECRETS_PRIVATE_KEYS)
    const log = createLogger({ level: environment.LOG_LEVEL, service: 'rotate-secrets' })
    return await rotationCommand(
      process.argv.slice(2),
      createSecretRotation(database, cipher, log),
      (line) => process.stdout.write(`${line}\n`),
      () => stop
    )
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
