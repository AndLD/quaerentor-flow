import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { keyCheckOf } from '@quaerentor/modules/search'

const KEY = 'a-users-own-key-1234567890'

describe("the check of the users' keys", () => {
  it("answers unavailable for a provider's HTTPS address that is not a public one, which the guard never reaches", async () => {
    const check = keyCheckOf({ tavilyApiUrl: 'https://127.0.0.1:9', geminiApiUrl: 'https://127.0.0.1:9' })

    expect(await check.verdictOf('tavily', KEY)).toBe('unavailable')
  })

  it('asks a stub of this machine over plain HTTP, and no other address that is not HTTPS', async () => {
    const stub = createServer((_request, response) => {
      response.writeHead(401).end()
    })
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve))
    const port = String((stub.address() as AddressInfo).port)
    const local = keyCheckOf({ tavilyApiUrl: `http://127.0.0.1:${port}`, geminiApiUrl: `http://0.0.0.0:${port}` })

    expect(await local.verdictOf('tavily', KEY)).toBe('refused')
    expect(await local.verdictOf('gemini', KEY)).toBe('unavailable')
    stub.close()
  })
})
