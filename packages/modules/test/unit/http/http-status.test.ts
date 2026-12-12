import { isTransientStatus } from '../../../src/http/index.js'

describe('isTransientStatus', () => {
  it.each([408, 429, 500, 502, 503, 504])('calls %i transient', (status) => {
    expect(isTransientStatus(status)).toBe(true)
  })

  it.each([200, 400, 401, 403, 404, 451, 501])('does not call %i transient', (status) => {
    expect(isTransientStatus(status)).toBe(false)
  })
})
