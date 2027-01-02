import { jest } from '@jest/globals'
import { NO_ERROR_REPORTER, REPORT_PLACE, type ErrorReporter, type Logger } from '@quaerentor/kernel'
import {
  createErrorReporter,
  errorReportingEnvironment,
  reportProcessFailures,
  SentryErrorReporter
} from '../../../src/errors/index.js'
import { z } from 'zod'

const errorLine = jest.fn<Logger['error']>()
const logger: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: errorLine }

describe('the reports of a process that fails', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('reports an error that nothing caught, waits for it to be sent, and ends the process with the code 1', async () => {
    let handler: ((error: unknown) => void) | undefined
    jest.spyOn(process, 'on').mockImplementation(((event: string, listener: (error: unknown) => void) => {
      if (event === 'uncaughtException') handler = listener
      return process
    }) as typeof process.on)
    const order: string[] = []
    const reporter: ErrorReporter = {
      report: (_error, place) => {
        order.push(`report ${place}`)
        return null
      },
      flush: () => {
        order.push('flush')
        return Promise.resolve()
      }
    }
    const exit = jest.fn((code: number) => {
      order.push(`exit ${String(code)}`)
    })

    reportProcessFailures(reporter, logger, exit)
    handler?.(new Error('nobody caught it'))
    // A second error while the first is sent is the same failure: it is neither reported again nor ends the process twice
    handler?.(new Error('and another'))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(order).toEqual([`report ${REPORT_PLACE.Process}`, 'flush', 'exit 1'])
    expect(errorLine).toHaveBeenCalledTimes(1)
  })
})

describe('the process that ends', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('ends with the code 1 by Node.js’ own exit when no other is given', async () => {
    let handler: ((error: unknown) => void) | undefined
    jest.spyOn(process, 'on').mockImplementation(((event: string, listener: (error: unknown) => void) => {
      if (event === 'uncaughtException') handler = listener
      return process
    }) as typeof process.on)
    const exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as typeof process.exit)

    reportProcessFailures(NO_ERROR_REPORTER, logger)
    handler?.(new Error('nobody caught it'))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(exit).toHaveBeenCalledWith(1)
  })
})

describe('the settings of the reports', () => {
  const schema = z.object(errorReportingEnvironment)

  it('are all optional, and refuse an address that is not of Sentry’s EU region', () => {
    expect(schema.parse({})).toEqual({ SENTRY_DSN: '', APP_VERSION: 'unknown' })
    expect(schema.parse({ SENTRY_DSN: '' }).SENTRY_DSN).toBe('')
    expect(schema.safeParse({ SENTRY_DSN: 'https://0123456789abcdef@o1.ingest.sentry.io/2' }).success).toBe(false)
    expect(schema.safeParse({ SENTRY_DSN: 'https://0123456789abcdef@o1.ingest.de.sentry.io/2' }).success).toBe(true)
  })

  it('make a reporter that reports nowhere without an address, and Sentry’s with one', () => {
    expect(createErrorReporter({ SENTRY_DSN: '', APP_VERSION: '1' }, 'api')).toBe(NO_ERROR_REPORTER)
    expect(
      createErrorReporter(
        { SENTRY_DSN: 'https://0123456789abcdef@o1.ingest.de.sentry.io/2', APP_VERSION: '1' },
        'runner'
      )
    ).toBeInstanceOf(SentryErrorReporter)
  })
})
