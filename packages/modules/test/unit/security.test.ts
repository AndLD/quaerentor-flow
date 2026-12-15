import type { Sessions } from '../../src/accounts/application/sessions.js'
import { USER_DEFAULTS, type User } from '../../src/accounts/domain/user.js'
import { SecurityController } from '../../src/accounts/interfaces/security.controller.js'

const ann: User = {
  id: 'u1',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  ...USER_DEFAULTS,
  access: 'active',
  createdAt: new Date(0)
}

const listed = [
  { id: 's1', device: 'Firefox', createdAt: new Date(0), lastUsedAt: new Date(1000), current: true },
  { id: 's2', device: 'Chrome', createdAt: new Date(0), lastUsedAt: new Date(0), current: false }
]

/** A controller over sessions that list two, and end what they are asked to, one of them unrevoked. */
function controllerOf(): {
  controller: SecurityController
  ended: (readonly string[] | undefined)[]
  cookies: string[]
} {
  const ended: (readonly string[] | undefined)[] = []
  const sessions = {
    list: () => Promise.resolve(listed),
    end: (_userId: string, ids?: readonly string[]) => {
      ended.push(ids)
      // The provider takes the first revocation back and not the next ones
      return Promise.resolve({ ended: 1, unrevoked: ended.length === 1 ? 0 : 1 })
    }
  } as unknown as Sessions
  return { controller: new SecurityController(sessions), ended, cookies: [] }
}

const request = { headers: { cookie: 'session=s' } }

describe('the routes of the sessions', () => {
  it('list the sessions with their times as the contract writes them', async () => {
    const { controller } = controllerOf()
    expect((await controller.listSessions(ann, request)).sessions[0]).toEqual({
      id: 's1',
      device: 'Firefox',
      createdAt: '1970-01-01T00:00:00.000Z',
      lastUsedAt: '1970-01-01T00:00:01.000Z',
      current: true
    })
  })

  it("end one session, clear the cookie only for the request's own, and answer 404 for any other id", async () => {
    const { controller, ended } = controllerOf()
    const cookies: string[] = []
    const response = { setHeader: (_name: 'set-cookie', value: string) => void cookies.push(value) }

    expect(await controller.endSession(ann, 's2', request, response)).toEqual({ signedOut: true })
    expect(cookies).toEqual([])
    await controller.endSession(ann, 's1', request, response)
    expect(cookies[0]).toContain('session=; Max-Age=0')
    await expect(controller.endSession(ann, 'nobody', request, response)).rejects.toMatchObject({ status: 404 })
    expect(ended).toEqual([['s2'], ['s1']])
  })

  it('end every session and clear the cookie', async () => {
    const { controller, ended } = controllerOf()
    const cookies: string[] = []
    await controller.endAllSessions(ann, { setHeader: (_name, value) => void cookies.push(value) })
    expect(ended).toEqual([undefined])
    expect(cookies[0]).toContain('Max-Age=0')
  })
})
