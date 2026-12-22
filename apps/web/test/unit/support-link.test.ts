/** @jest-environment node */
import { readSupportUrl } from '../../src/lib/site/support-link'

const mockConnection = jest.fn<Promise<void>, []>()

jest.mock('next/server', () => ({ connection: () => mockConnection() }))

describe('the address of the "Support us" link (task 14.8)', () => {
  const saved = process.env['SUPPORT_URL']

  beforeEach(() => {
    mockConnection.mockResolvedValue(undefined)
  })

  afterEach(() => {
    if (saved === undefined) delete process.env['SUPPORT_URL']
    else process.env['SUPPORT_URL'] = saved
  })

  it('is read at the request, after the page has been made dynamic, so that the build never holds it', async () => {
    process.env['SUPPORT_URL'] = 'https://donate.example.test/flow'

    await expect(readSupportUrl()).resolves.toBe('https://donate.example.test/flow')
    expect(mockConnection).toHaveBeenCalledTimes(1)
  })

  it.each([undefined, ''])('is nothing while the setting is %p', async (value) => {
    if (value === undefined) delete process.env['SUPPORT_URL']
    else process.env['SUPPORT_URL'] = value

    await expect(readSupportUrl()).resolves.toBeNull()
  })
})
