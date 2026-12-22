import type { INestApplication } from '@nestjs/common'
import { currentContext } from '@quaerentor/kernel'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { requestLog } from '../../src/http/request-log.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

interface Line {
  readonly level: 'debug' | 'info'
  readonly fields: Record<string, unknown>
}

describe('the log of the requests (I-127)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  const cognito = new CognitoStub()
  const lines: Line[] = []

  /** The line of a request, told apart by the id it was sent with; written once the request has ended. */
  async function lineOf(id: string, method: string, path: string, user?: SignedInUser): Promise<Line | undefined> {
    const response = await fetch(`${url}${path}`, {
      method,
      headers: { 'x-request-id': id, ...(user && { cookie: user.cookie }) }
    })
    await response.text()
    const found = (): Line | undefined => lines.find((line) => line.fields['id'] === id)
    for (let waited = 0; found() === undefined && waited < 100; waited++)
      await new Promise((resolve) => setTimeout(resolve, 20))
    return found()
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_request_log')
    database = test.database
    drop = test.drop
    await cognito.start()
    const keep = (level: Line['level']) => (fields: Record<string, unknown>, message: string) => {
      // The id of the request's context, which the logger of the process adds to every line
      if (message === 'request') lines.push({ level, fields: { ...fields, id: currentContext().correlationId } })
    }
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        queue: new InMemoryJobQueue(),
        log: { debug: keep('debug'), info: keep('info'), warn: () => undefined, error: () => undefined }
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('tells who asked for what by the method, the route, the status and the user’s id, and nothing else', async () => {
    const bot = '11111111-1111-4111-8111-111111111111'

    const line = await lineOf('preview', 'POST', `/api/bots/${bot}/runs/preview`, ANN)

    expect(line).toEqual({
      level: 'info',
      fields: { id: 'preview', method: 'POST', route: '/api/bots/:botId/runs/preview', status: 404, userId: ANN.id }
    })
  })

  it('names no user for one who is not signed in, and no address for one of no route', async () => {
    expect((await lineOf('nobody', 'GET', '/api/bots'))?.fields).toMatchObject({ status: 401, userId: null })

    const line = await lineOf('unknown', 'GET', '/api/nothing?email=ann@example.com')

    expect(line?.fields).toMatchObject({ status: 404, userId: null })
    // The line names a route's pattern, never the address that was asked
    expect(JSON.stringify(lines)).not.toMatch(/nothing|example\.com/)
  })

  it('does not tell a request that its caller dropped as a success', () => {
    const kept: Record<string, unknown>[] = []
    const log = requestLog({
      debug: () => undefined,
      info: (fields) => kept.push(fields),
      warn: () => undefined,
      error: () => undefined
    })
    let close = (): void => undefined
    const response = {
      statusCode: 200,
      writableFinished: false,
      once: (_event: 'close', listener: () => void) => (close = listener)
    }

    log({ method: 'POST', route: { path: '/api/bots' } }, response, () => undefined)
    close()
    log({ method: 'POST' }, response, () => undefined)
    close()

    expect(kept).toMatchObject([
      { route: '/api/bots', status: 'aborted' },
      { route: 'unmatched', status: 'aborted' }
    ])
  })

  it('keeps the checks of the server, which come all the time, for debug', async () => {
    expect((await lineOf('health', 'GET', '/api/health'))?.level).toBe('debug')
  })
})
