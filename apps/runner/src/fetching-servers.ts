import { describeError, readEnvironment } from '@quaerentor/kernel'
import { createDatabase } from '@quaerentor/modules/database'
import { HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { fetchingServersCommand, PrismaFetchingServers } from '@quaerentor/modules/search'
import { environmentSchema } from './environment.js'

// The list of the fetching servers (record 0015, 28.4), changed by hand until the page of the admins (28.10) does it. Run on the server with the runner's
// environment, from the runner's container: `node apps/runner/dist/fetching-servers.js list`, `add <name> <address> <public-address>`, `reads ...`, `pause`, `resume`,
// `secret`, `remove` (no argument prints the usage). A secret that it makes is sealed with SECRETS_PUBLIC_KEY, which the main server's runner opens.

async function main(): Promise<number> {
  const environment = readEnvironment(environmentSchema, process.env)
  if (environment.SECRETS_PUBLIC_KEY === '') throw new Error('SECRETS_PUBLIC_KEY must be set')
  const database = createDatabase(environment.DATABASE_URL)
  try {
    return await fetchingServersCommand(
      process.argv.slice(2),
      {
        admin: new PrismaFetchingServers(database),
        encrypter: new HybridSecretEncrypter(environment.SECRETS_PUBLIC_KEY)
      },
      (line) => process.stdout.write(`${line}\n`)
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
