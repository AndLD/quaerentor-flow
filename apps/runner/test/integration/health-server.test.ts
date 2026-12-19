import type { AddressInfo } from 'node:net'
import { startHealthServer } from '../../src/health-server.js'

describe("the runner's health check", () => {
  it.each([
    [true, 200],
    [false, 503]
  ])('answers its health, its readiness (%s gives %s) and nothing else', async (ready, status) => {
    const server = await startHealthServer(0, () => Promise.resolve(ready))
    const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`

    const health = await fetch(`${url}/health`)
    const readiness = await fetch(`${url}/ready`)
    const other = await fetch(`${url}/other`)
    server.close()

    expect(await health.json()).toEqual({ status: 'ok' })
    expect(readiness.status).toBe(status)
    expect(other.status).toBe(404)
  })
})
