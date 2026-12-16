/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import proxy from '../../src/proxy'

function visit(path: string, cookie?: string): { status: number; location: string | null } {
  const response = proxy(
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
  ])('sends a visitor with no session from %s to the sign-in page, which names where they were going', (path, to) => {
    expect(visit(path)).toEqual({ status: 307, location: to })
    expect(visit(path, 'theme=dark; session=')).toEqual({ status: 307, location: to })
  })

  it('lets a visitor with the cookie of a session through, to the page of its language', () => {
    expect(visit('/uk/app/bots', 'session=abc').location).toBeNull()
    expect(visit('/uk/admin', 'theme=dark; session=abc').location).toBeNull()
  })

  it.each(['/uk/sign-in', '/uk/sign-up', '/uk/applications', '/en/administer', '/uk'])(
    'leaves %s open to anyone',
    (path) => {
      expect(visit(path).location).toBeNull()
    }
  )

  it('sends a path with no language to its language first', () => {
    expect(visit('/app').location).toBe('http://localhost:3000/uk/app')
  })
})
