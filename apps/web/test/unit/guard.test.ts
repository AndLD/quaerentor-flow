/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import proxy from '../../src/proxy'

// The proxy asks the API whether the website is under maintenance: it is not, here
jest.mock('../../src/lib/site/maintenance', () => ({
  ...jest.requireActual<object>('../../src/lib/site/maintenance'),
  readMaintenance: () => Promise.resolve({ status: 'off', startsAt: null, expectedEnd: null })
}))

async function visit(path: string, cookie?: string): Promise<{ status: number; location: string | null }> {
  const response = await proxy(
    new NextRequest(`http://localhost:3000${path}`, { headers: cookie === undefined ? {} : { cookie } })
  )
  return { status: response.status, location: response.headers.get('location') }
}

describe('the guard of the cabinet and of the admin area', () => {
  it.each([
    ['/uk/app', 'http://localhost:3000/uk/sign-in?next=%2Fapp'],
    ['/en/app/bots?page=2', 'http://localhost:3000/en/sign-in?next=%2Fapp%2Fbots%3Fpage%3D2'],
    ['/en/admin', 'http://localhost:3000/en/sign-in?next=%2Fadmin'],
    ['/uk/admin/users', 'http://localhost:3000/uk/sign-in?next=%2Fadmin%2Fusers']
  ])(
    'sends a visitor with no session from %s to the sign-in page, which names where they were going',
    async (path, to) => {
      expect(await visit(path)).toEqual({ status: 307, location: to })
      expect(await visit(path, 'theme=dark; session=')).toEqual({ status: 307, location: to })
    }
  )

  it('lets a visitor with the cookie of a session through, to the page of its language', async () => {
    expect((await visit('/uk/app/bots', 'session=abc')).location).toBeNull()
    expect((await visit('/uk/admin', 'theme=dark; session=abc')).location).toBeNull()
  })

  it.each(['/uk/sign-in', '/uk/sign-up', '/uk/applications', '/en/administer', '/uk'])(
    'leaves %s open to anyone',
    async (path) => {
      expect((await visit(path)).location).toBeNull()
    }
  )

  it('sends a path with no language to its language first', async () => {
    expect((await visit('/app')).location).toBe('http://localhost:3000/uk/app')
  })
})
