/** @jest-environment node */
import { REPORT_PLACE } from '@quaerentor/kernel/error-reporting'
import { readReporting } from '../../src/lib/errors/read-reporting'

const mockReporter = { report: jest.fn(), flush: jest.fn(() => Promise.resolve()) }
let mockHasReporter = true
jest.mock('next/server', () => ({ connection: () => Promise.resolve() }))
jest.mock('../../src/lib/errors/server-reporter', () => ({
  webServerReporter: () => (mockHasReporter ? mockReporter : null)
}))

const DSN = 'https://0123456789abcdef0123456789abcdef@o123456.ingest.de.sentry.io/4500000000000000'

describe('the settings of the page’s reports (task 18.7)', () => {
  afterEach(() => {
    delete process.env['SENTRY_DSN']
    delete process.env['APP_VERSION']
  })

  it('are none while no address is set, and the address and the version once it is', async () => {
    await expect(readReporting()).resolves.toBeNull()

    process.env['SENTRY_DSN'] = DSN
    process.env['APP_VERSION'] = '0.3.1'
    await expect(readReporting()).resolves.toEqual({ dsn: DSN, version: '0.3.1' })
  })
})

describe('the error hook of the server (task 18.7)', () => {
  const failed = { headers: { 'x-request-id': 'req-3' } }

  beforeEach(() => {
    process.env['NEXT_RUNTIME'] = 'nodejs'
    mockReporter.report.mockClear()
    mockReporter.flush.mockClear()
    mockHasReporter = true
  })

  afterEach(() => {
    delete process.env['NEXT_RUNTIME']
  })

  it('reports the error of a request with its correlation id and waits for it to be sent', async () => {
    const { onRequestError } = await import('../../src/instrumentation')
    const error = new Error('render failed')

    await onRequestError(error, failed)

    expect(mockReporter.report).toHaveBeenCalledWith(error, REPORT_PLACE.Request, 'req-3')
    expect(mockReporter.flush).toHaveBeenCalledTimes(1)
  })

  it('reports nothing where no address is set, and nothing outside the Node.js runtime', async () => {
    const { onRequestError } = await import('../../src/instrumentation')

    mockHasReporter = false
    await onRequestError(new Error('x'), failed)
    mockHasReporter = true
    process.env['NEXT_RUNTIME'] = 'edge'
    await onRequestError(new Error('x'), failed)

    expect(mockReporter.report).not.toHaveBeenCalled()
  })
})
