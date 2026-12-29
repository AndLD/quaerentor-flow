import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import { apiErrorSchema, readerInvitationPageSchema } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { AddressLimit } from '@quaerentor/modules/http'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'

// The route that the page of an invitation reads a link by (task 27.5): open to everyone, the same answer for every link that does not work, a limit
// for an address, and never cached. The API as it runs; needs Docker.

const BOT_NAME = 'flow_test_bot'
const PAGES = 3
const REQUESTS = 50

describe('the reading of an invitation link by its code through the API', () => {
  const clock: Clock = { now: () => new Date('2026-12-29T10:00:00Z') }
  let app: INestApplication
  let url: string
  let drop: () => Promise<void>
  let add: (cancelled: boolean) => Promise<string>

  const open = (code: string, address = '203.0.113.5'): Promise<Response> =>
    fetch(`${url}/api/reader-invitations/open`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': address },
      body: JSON.stringify({ code })
    })

  beforeAll(async () => {
    const test = await createTestDatabase('api_reader_invitation_page')
    drop = test.drop
    add = async (cancelled) => {
      const code = randomBytes(32).toString('base64url')
      await test.database.readerLink.create({
        data: {
          id: randomUUID(),
          digest: createHash('sha256').update(code).digest('hex'),
          sealedCode: 'seal',
          language: 'de',
          createdAt: clock.now(),
          cancelledAt: cancelled ? clock.now() : null
        }
      })
      return code
    }
    app = await createApp(
      { logger: false },
      testServices({
        database: test.database,
        clock,
        serviceBotName: BOT_NAME,
        addressLimit: new AddressLimit(clock, { pagesPerMinute: PAGES, requestsPerMinute: REQUESTS })
      })
    )
    await app.listen(0)
    url = await app.getUrl()
  })

  afterAll(async () => {
    await app.close()
    await drop()
  })

  it('gives the language and the plain address in Telegram of a link that works, to a visitor with no session, and never caches it', async () => {
    const code = await add(false)

    const answer = await open(code, '203.0.113.10')

    expect(answer.status).toBe(200)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(readerInvitationPageSchema.parse(await answer.json())).toEqual({
      language: 'de',
      telegramUrl: `https://t.me/${BOT_NAME}?start=${code}`
    })
  })

  it('answers a cancelled link, an unknown one and one that is no code, alike', async () => {
    const cancelled = await open(await add(true), '203.0.113.20')
    const unknown = await open(randomBytes(32).toString('base64url'), '203.0.113.20')
    const malformed = await open('not-a-code', '203.0.113.20')

    const bodies = await Promise.all([cancelled, unknown, malformed].map((answer) => answer.json()))
    expect([cancelled.status, unknown.status, malformed.status]).toEqual([404, 404, 404])
    expect(bodies[1]).toEqual(bodies[0])
    expect(bodies[2]).toEqual(bodies[0])
  })

  it('limits an address, and spares the others', async () => {
    const address = '203.0.113.30'
    for (let asked = 0; asked < PAGES; asked++) expect((await open('x', address)).status).toBe(404)

    const refused = await open('x', address)
    expect(refused.status).toBe(429)
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(apiErrorSchema.parse(await refused.json()).code).toBe('too_many_attempts')
    expect((await open('x', '203.0.113.31')).status).toBe(404)
  })
})
