import { z } from 'zod'
import { ConfigurationError, logLevelSchema, portSchema, readEnvironment } from '../../src/index.js'

const schema = z.object({ PORT: portSchema.default(3000), URL: z.url(), LOG_LEVEL: logLevelSchema })

describe('the environment of a process', () => {
  it('is read with its defaults, an empty value counting as missing', () => {
    expect(readEnvironment(schema, { URL: 'redis://a:1', PORT: '', OTHER: 'x' })).toEqual({
      PORT: 3000,
      URL: 'redis://a:1',
      LOG_LEVEL: 'info'
    })
  })

  it('is refused naming each variable and never its value', () => {
    const read = (): unknown => readEnvironment(schema, { PORT: 'a-secret', LOG_LEVEL: 'loud' })

    expect(read).toThrow(ConfigurationError)
    expect(read).toThrow(/PORT: .*URL: .*LOG_LEVEL: /)
    expect(read).not.toThrow(/a-secret/)
  })
})
