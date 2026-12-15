// The backend of the web's end-to-end specs (record 0007): the API as it is built, with a PostgreSQL and a Redis in containers and a stub of
// Cognito in place of the user pool and a stub of an S3-compatible bucket in place of the storage of the avatars. Playwright starts it as a web server and stops it with SIGTERM, which stops all it started.
//
//   node apps/api/test/e2e/support/backend.mjs
//
// Needs the build of the API (`apps/api/dist/main.js`) and Docker. The stubs are the ones of the API's own tests, run as they are by Node's type stripping.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createDatabase } from '@quaerentor/modules/database'
import { PostgreSqlContainer } from '@testcontainers/postgresql'
import { RedisContainer } from '@testcontainers/redis'
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider'
import { preSignUpWith } from '../../../../../deploy/terraform/identity/pre-sign-up/index.mjs'
import { CognitoStub } from '../../../../../packages/modules/test/support/accounts/cognito-stub.ts'
import { S3Stub } from '../../../../../packages/modules/test/support/accounts/s3-stub.ts'

const API_PORT = process.env.E2E_API_PORT ?? '3101'
const COGNITO_PORT = Number(process.env.E2E_COGNITO_PORT ?? '3103')
const FILES_PORT = Number(process.env.E2E_FILES_PORT ?? '3104')
// The address the browser opens the site at, which a sign-in with Google comes back to
const SITE_URL = process.env.E2E_SITE_URL ?? 'http://localhost:3100'
const ADMIN_PORT = Number(process.env.E2E_ADMIN_PORT ?? '3105')
const POSTGRES_IMAGE = 'docker.io/library/postgres:17-alpine'
const REDIS_IMAGE = 'docker.io/library/redis:8-alpine'
const API_ENTRY = fileURLToPath(new URL('../../../dist/main.js', import.meta.url))

const stoppers = []
let stopping = false

async function stop(code) {
  if (stopping) return
  stopping = true
  for (const stopOne of stoppers.reverse()) await stopOne().catch(() => undefined)
  process.exit(code)
}

process.on('SIGTERM', () => void stop(0))
process.on('SIGINT', () => void stop(0))

try {
  const cognito = await new CognitoStub().start(COGNITO_PORT)
  stoppers.push(() => cognito.stop())
  // The pool's own pages with the stub of Google, and the pool's real pre-sign-up trigger, which links the accounts of one email
  cognito.callbackUrls.push(`${SITE_URL}/api/session/google/callback`)
  cognito.preSignUp = preSignUpWith(
    new CognitoIdentityProviderClient({
      region: 'eu-central-1',
      endpoint: cognito.url,
      credentials: { accessKeyId: 'stub', secretAccessKey: 'stub' }
    })
  )
  const files = await new S3Stub().start(FILES_PORT)
  stoppers.push(() => files.stop())
  const postgres = await new PostgreSqlContainer(POSTGRES_IMAGE).start()
  stoppers.push(() => postgres.stop())
  const redis = await new RedisContainer(REDIS_IMAGE).start()
  stoppers.push(() => redis.stop())

  const database = postgres.getConnectionUri()

  // What an admin does in the admin area to come (13.x): the specs ask here to raise the bots of an account, or to move an account onto the
  // waiting list and approve it (13.9), as that area will. The switches of the sign-up are left alone: they would close it to every spec
  const db = createDatabase(database)
  stoppers.push(() => db.$disconnect())
  const admin = createServer((request, response) => {
    const query = new URL(request.url ?? '/', 'http://localhost').searchParams
    const raise = async () => {
      const waiting = query.get('waitlist')
      const approved = query.get('approve')
      if (waiting !== null || approved !== null) {
        const { count } = await db.user.updateMany({
          where: { email: waiting ?? approved },
          data: { access: waiting === null ? 'active' : 'waiting' }
        })
        if (count === 0) throw new Error('No such account')
        return
      }
      const user = await db.user.findFirstOrThrow({ where: { email: query.get('raiseBotsOf') } })
      const data = { bots: 100, updatedAt: new Date() }
      await db.userLimitOverride.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...data },
        update: data
      })
    }
    raise().then(
      () => response.writeHead(204).end(),
      () => response.writeHead(404).end()
    )
  })
  await new Promise((resolve) => admin.listen(ADMIN_PORT, '127.0.0.1', resolve))
  stoppers.push(() => new Promise((resolve) => admin.close(resolve)))
  const api = spawn(process.execPath, [API_ENTRY], {
    stdio: 'inherit',
    env: {
      PATH: process.env.PATH,
      API_PORT,
      DATABASE_URL: database,
      DIRECT_DATABASE_URL: database,
      REDIS_URL: redis.getConnectionUrl(),
      COGNITO_USER_POOL_ID: cognito.userPoolId,
      COGNITO_CLIENT_ID: cognito.clientId,
      COGNITO_CLIENT_SECRET: cognito.clientSecret,
      COGNITO_ENDPOINT: cognito.url,
      COGNITO_DOMAIN: cognito.url,
      SITE_URL,
      FILES_ENDPOINT: files.url,
      FILES_REGION: files.region,
      FILES_BUCKET: files.bucket,
      FILES_ACCESS_KEY_ID: files.accessKeyId,
      FILES_SECRET_ACCESS_KEY: files.secretAccessKey,
      // A key of this run only: the sessions of one run are never read by another
      SESSIONS_KEY: randomBytes(32).toString('base64url'),
      LOG_LEVEL: 'warn'
    }
  })
  stoppers.push(
    () =>
      new Promise((resolve) => {
        api.once('exit', resolve)
        api.kill('SIGTERM')
      })
  )
  api.once('exit', (code) => {
    // The API ending by itself is a failure of the run, not a stop
    if (!stopping) void stop(code ?? 1)
  })
} catch (error) {
  process.stderr.write(`The backend of the specs could not start: ${String(error)}\n`)
  await stop(1)
}
