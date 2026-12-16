import { keyCheckOf } from '../../src/key-check.js'

const KEY = 'a-users-own-key-1234567890'

describe("the check of the users' keys", () => {
  it("answers unavailable for a provider's HTTPS address that is not a public one, which the guard never reaches", async () => {
    const check = keyCheckOf({ tavilyApiUrl: 'https://127.0.0.1:9', geminiApiUrl: 'https://127.0.0.1:9' })

    expect(await check.verdictOf('tavily', KEY)).toBe('unavailable')
  })
})
