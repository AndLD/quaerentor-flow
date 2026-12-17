import { readEnvironment, systemClock } from '@quaerentor/kernel'
import { createAccessControl } from '@quaerentor/modules/access'
import { createServerAdmission } from '@quaerentor/modules/accounts'
import { createDatabase } from '@quaerentor/modules/database'
import { createUserLimits } from '@quaerentor/modules/plans'
import { z } from 'zod'
import { parseOperatorCommand, runOperatorCommand } from './operator-command.js'

// The command line of the server's owner: `node apps/api/dist/operator.js <command>`, which deploy/service/server/service.sh runs in the API's
// container.

const environment = readEnvironment(z.object({ DATABASE_URL: z.url() }), process.env)
const database = createDatabase(environment.DATABASE_URL)
try {
  const told = await runOperatorCommand(parseOperatorCommand(process.argv.slice(2)), {
    // The notice of an approval goes to the service's log once the service sends it; here the answer says it
    admission: createServerAdmission(database, systemClock, { log: () => undefined }),
    limits: createUserLimits(database, systemClock),
    // The command's answer tells the change; there is no other log to write it to here
    access: createAccessControl(database, systemClock, { log: () => undefined })
  })
  process.stdout.write(`${told}\n`)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
} finally {
  await database.$disconnect()
}
