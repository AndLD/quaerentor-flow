import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const cli = createRequire(import.meta.url).resolve('prisma/build/index.js')
/** The folder of prisma.config.ts, beside `src` and `dist` alike. */
const PACKAGE_DIRECTORY = fileURLToPath(new URL('../../', import.meta.url))

/**
 * Applies the migrations the store lacks, on its direct address; a second run changes nothing. The API runs it at its start, before it
 * serves; `directory` holds another schema and its migrations for a test.
 */
export async function migrateDatabase(directUrl: string, directory = PACKAGE_DIRECTORY): Promise<string> {
  const { stdout } = await run(process.execPath, [cli, 'migrate', 'deploy'], {
    cwd: directory,
    env: { ...process.env, DIRECT_DATABASE_URL: directUrl }
  })
  return stdout
}
