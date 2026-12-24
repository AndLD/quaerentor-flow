/**
 * @jest-environment node
 */
import { MAINTENANCE_STATUS, type MaintenanceState } from '@quaerentor/contracts'
import { NextRequest } from 'next/server'
import proxy from '../../src/proxy'

const OFF: MaintenanceState = { status: MAINTENANCE_STATUS.Off, startsAt: null, expectedEnd: null }

jest.mock('../../src/lib/site/maintenance', () => ({
  ...jest.requireActual<object>('../../src/lib/site/maintenance'),
  readMaintenance: (): Promise<MaintenanceState> => Promise.resolve(OFF)
}))

const open = async (headers: Record<string, string>): Promise<string | null> => {
  const response = await proxy(new NextRequest('http://localhost:3000/', { headers }))
  const location = response.headers.get('location')
  return location === null ? null : new URL(location).pathname
}

describe('the language the website opens in (I-91)', () => {
  it('opens in Ukrainian for a browser set to Russian', async () => {
    expect(await open({ 'accept-language': 'ru-RU,ru;q=0.9' })).toBe('/uk')
  })

  it('opens in Ukrainian for a browser that prefers Russian to English', async () => {
    expect(await open({ 'accept-language': 'ru,en;q=0.5' })).toBe('/uk')
  })

  it('still opens in English for a browser set to English', async () => {
    expect(await open({ 'accept-language': 'en-GB,en;q=0.9' })).toBe('/en')
  })

  it('opens in Russian when the person chose it: the saved choice comes before the browser', async () => {
    expect(await open({ 'accept-language': 'ru', cookie: 'NEXT_LOCALE=ru' })).toBe('/ru')
  })
})
