import { testServices } from '../support/services.js'
import { healthSchema } from '@quaerentor/contracts'
import { createApp } from '../../src/create-app.js'

describe('the API', () => {
  it('serves its routes under /api and answers 404 to an unknown one', async () => {
    const app = await createApp({ logger: false }, testServices())
    await app.listen(0)

    const response = await fetch(`${await app.getUrl()}/api/nothing`)
    await app.close()

    expect(response.status).toBe(404)
  })

  it('answers its health check by the contract', async () => {
    const app = await createApp({ logger: false }, testServices())
    await app.listen(0)

    const response = await fetch(`${await app.getUrl()}/api/health`)
    await app.close()

    expect(healthSchema.parse(await response.json())).toEqual({ status: 'ok' })
  })

  it.each([
    [true, 200],
    [false, 503]
  ])('is ready when what it needs answers (%s gives %s)', async (answers, status) => {
    const app = await createApp({ logger: false }, testServices({ isReady: () => Promise.resolve(answers) }))
    await app.listen(0)

    const response = await fetch(`${await app.getUrl()}/api/ready`)
    await app.close()

    expect(response.status).toBe(status)
  })

  it.each([
    ['req-42', 'req-42'],
    ['not a valid id', undefined],
    [undefined, undefined]
  ])("names each answer's correlation id (sent: %s)", async (sent, kept) => {
    const app = await createApp({ logger: false }, testServices())
    await app.listen(0)

    const response = await fetch(`${await app.getUrl()}/api/health`, {
      headers: sent ? { 'x-request-id': sent } : {}
    })
    await app.close()

    const answered = response.headers.get('x-request-id')
    if (kept) expect(answered).toBe(kept)
    else expect(answered).toMatch(/^[0-9a-f-]{36}$/)
  })
})
