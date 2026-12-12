import { readEnvironment } from '@news-bot/kernel'
import { environmentSchema } from '../../src/environment.js'

describe("the API's environment", () => {
  it('needs the addresses of the store and the queue', () => {
    expect(() => readEnvironment(environmentSchema, {})).toThrow(/DATABASE_URL.*DIRECT_DATABASE_URL.*REDIS_URL/)
    expect(
      readEnvironment(environmentSchema, {
        DATABASE_URL: 'postgresql://a:b@c/d',
        DIRECT_DATABASE_URL: 'postgresql://a:b@c/d',
        REDIS_URL: 'redis://c'
      })
    ).toMatchObject({ API_PORT: 3001, LOG_LEVEL: 'info' })
  })
})

describe("the API's secrets", () => {
  it('take a public key only: the API has no private key to open a token with (record 0008)', () => {
    const names = Object.keys(environmentSchema.shape)

    expect(names).toContain('SECRETS_PUBLIC_KEY')
    expect(names.filter((name) => /PRIVATE/.test(name))).toEqual([])
  })
})
