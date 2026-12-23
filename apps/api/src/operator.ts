import { text } from 'node:stream/consumers'
import { readEnvironment, systemClock, describeError, type JobQueue } from '@quaerentor/kernel'
import { createAccessControl } from '@quaerentor/modules/access'
import { createServerAdmission } from '@quaerentor/modules/accounts'
import { createDatabase } from '@quaerentor/modules/database'
import { createUserLimits } from '@quaerentor/modules/plans'
import { createRunSamples } from '@quaerentor/modules/publishing'
import { BullMqJobQueue } from '@quaerentor/modules/queue'
import { HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { createServiceKeys } from '@quaerentor/modules/service-keys'
import { z } from 'zod'
import { keyCheckOf } from '@quaerentor/modules/search'
import { parseOperatorCommand, runOperatorCommand } from './operator-command.js'

// The command line of the server's owner: `node apps/api/dist/operator.js <command>`, which deploy/service/server/service.sh runs in the API's
// container.

const environment = readEnvironment(
  z.object({
    DATABASE_URL: z.url(),
    // For the emails of the approvals: they go to the queue that the API's sender reads
    REDIS_URL: z.url(),
    // For the service's keys: they are encrypted as the users' are, and checked with their provider first
    SECRETS_PUBLIC_KEY: z.string().default(''),
    TAVILY_API_URL: z.url().default('https://api.tavily.com'),
    GEMINI_API_URL: z.url().default('https://generativelanguage.googleapis.com')
  }),
  process.env
)
const database = createDatabase(environment.DATABASE_URL)
// Made when a command first sends something, so that the others never open a connection to Redis
const opened: { queue?: BullMqJobQueue } = {}
const emails: Pick<JobQueue, 'send'> = {
  send: (definition, payload, options) =>
    (opened.queue ??= new BullMqJobQueue(environment.REDIS_URL)).send(definition, payload, options)
}
try {
  const told = await runOperatorCommand(parseOperatorCommand(process.argv.slice(2)), {
    // The email of an approval is handed to the queue of the emails, which the API's sender writes (task 13.16)
    admission: createServerAdmission(database, systemClock, emails),
    limits: createUserLimits(database, systemClock),
    // The command's answer tells the change; there is no other log to write it to here
    access: createAccessControl(database, systemClock),
    serviceKeys: createServiceKeys(
      database,
      environment.SECRETS_PUBLIC_KEY === '' ? null : new HybridSecretEncrypter(environment.SECRETS_PUBLIC_KEY),
      keyCheckOf({ tavilyApiUrl: environment.TAVILY_API_URL, geminiApiUrl: environment.GEMINI_API_URL }),
      systemClock
    ),
    samples: createRunSamples(database),
    readKey: () => text(process.stdin)
  })
  process.stdout.write(`${told}\n`)
} catch (error) {
  process.stderr.write(`${describeError(error)}\n`)
  process.exitCode = 1
} finally {
  await opened.queue?.close()
  await database.$disconnect()
}
