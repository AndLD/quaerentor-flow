import { StreamableFile } from '@nestjs/common'
import { erasureQueue } from '@quaerentor/contracts'
import type { AccountDeletions } from '../../../src/account-data/application/account-deletions.js'
import type { AccountErasure } from '../../../src/account-data/application/account-erasure.js'
import type { DataExports } from '../../../src/account-data/application/data-exports.js'
import { deletionTokenPlace, openedToken } from '../../../src/account-data/application/deletion-token.js'
import { AccountDataController } from '../../../src/account-data/interfaces/account-data.controller.js'
import { AccountErasureConsumer } from '../../../src/account-data/interfaces/account-erasure.consumer.js'
import { IDENTITY_REFUSAL, IdentityRefused } from '../../../src/accounts/application/identity-provider.js'
import { GatewayRefused } from '../../../src/billing/index.js'
import { USER_DEFAULTS, type User } from '../../../src/accounts/domain/user.js'
import { accountAnswerOf } from '../../../src/accounts/interfaces/account-answer.js'
import { InMemoryJobQueue } from '../../../src/queue/index.js'
import { FakeCipher } from '../../support/fake-cipher.js'

const eraseAt = new Date('2027-01-14T10:00:00Z')

const ann: User = {
  id: 'ann',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  ...USER_DEFAULTS,
  eraseAt,
  access: 'active',
  createdAt: new Date(0)
}

/** The routes of the data over scripted use cases; the cookies and headers the controller sets are written down. */
function routesOf(request: AccountDeletions['request'] = () => Promise.resolve(eraseAt)): {
  controller: AccountDataController
  headers: [string, string][]
  asked: { user: User; secret: string | undefined; password: string | undefined }[]
  cancelled: string[]
} {
  const asked: { user: User; secret: string | undefined; password: string | undefined }[] = []
  const cancelled: string[] = []
  const exports = {
    make: () => Promise.resolve({ name: 'quaerentor-data-2027-01-01.json', text: '{"a":1}' })
  } as unknown as DataExports
  const deletions = {
    request: (caller: { user: User; secret: string | undefined }, password: string | undefined) => {
      asked.push({ ...caller, password })
      return request(caller, password)
    },
    cancel: (userId: string) => {
      cancelled.push(userId)
      return Promise.resolve(cancelled.length === 1)
    }
  } as unknown as AccountDeletions
  return { controller: new AccountDataController(exports, deletions), headers: [], asked, cancelled }
}

describe('the routes of the data of an account', () => {
  it('answer the export as a file to save, which nothing caches', async () => {
    const { controller } = routesOf()
    const headers: [string, string][] = []

    const file = await controller.export(ann, { setHeader: (name, value) => void headers.push([name, value]) })

    expect(file).toBeInstanceOf(StreamableFile)
    expect(file.getHeaders()).toMatchObject({ type: 'application/json', length: 7 })
    expect(headers).toEqual([
      ['content-disposition', 'attachment; filename="quaerentor-data-2027-01-01.json"'],
      ['cache-control', 'no-store']
    ])
  })

  it("ask for the deletion with the request's session and password, tell the day and clear the cookie", async () => {
    const { controller, asked } = routesOf()
    const cookies: string[] = []

    const answer = await controller.request(
      ann,
      { headers: { cookie: 'session=abc' } },
      { password: 'the password' },
      { setHeader: (_name, value) => void cookies.push(String(value)) }
    )

    expect(answer).toEqual({ eraseAt: eraseAt.toISOString() })
    expect(asked).toEqual([{ user: ann, secret: 'abc', password: 'the password' }])
    expect(cookies).toHaveLength(1)
    expect(cookies[0]).toContain('session=; Max-Age=0')
  })

  it('answer a refused password as 422, and set no cookie', async () => {
    const { controller } = routesOf(() => Promise.reject(new IdentityRefused(IDENTITY_REFUSAL.CurrentPasswordRefused)))
    const cookies: string[] = []

    await expect(
      controller.request(ann, { headers: {} }, {}, { setHeader: (_name, value) => void cookies.push(String(value)) })
    ).rejects.toMatchObject({ status: 422, response: { code: 'current_password_refused' } })
    expect(cookies).toEqual([])
  })

  it('answer a refusal of the gateway to cancel the subscription as 502, and set no cookie (task 17.3)', async () => {
    const { controller } = routesOf(() => Promise.reject(new GatewayRefused('down')))
    const cookies: string[] = []

    await expect(
      controller.request(ann, { headers: {} }, {}, { setHeader: (_name, value) => void cookies.push(String(value)) })
    ).rejects.toMatchObject({ status: 502, response: { code: 'gateway_refused' } })
    expect(cookies).toEqual([])
  })

  it('keep the account, and answer it as it is without its day', async () => {
    const { controller, cancelled } = routesOf()

    const account = await controller.cancel(ann)

    expect(cancelled).toEqual(['ann'])
    expect(account).toMatchObject({ id: 'ann', eraseAt: null })
  })

  it('tell a person whose erasure has begun that it cannot be cancelled, and no one else', async () => {
    const { controller } = routesOf()
    await controller.cancel(ann)

    await expect(controller.cancel({ ...ann, eraseAt: new Date(0) })).rejects.toMatchObject({
      status: 409,
      response: { code: 'account_deleting' }
    })
    expect(await controller.cancel({ ...ann, eraseAt: null })).toMatchObject({ id: 'ann' })
  })
})

describe('the account as the API answers it', () => {
  it('has the day its data is erased, as the contract writes it, or none', () => {
    expect(accountAnswerOf(ann).eraseAt).toBe('2027-01-14T10:00:00.000Z')
    expect(accountAnswerOf({ ...ann, eraseAt: null }).eraseAt).toBeNull()
  })
})

describe('the consumer of the erasure', () => {
  it("runs a pass of the erasure at each job of the API's queue", async () => {
    const queue = new InMemoryJobQueue()
    let passes = 0
    await new AccountErasureConsumer(queue, {
      eraseDue: () => {
        passes++
        return Promise.resolve()
      }
    } as unknown as AccountErasure).onApplicationBootstrap()

    await queue.send(erasureQueue, { task: 'erase-due' }, { id: 'one' })
    await queue.runPending()

    expect(passes).toBe(1)
  })
})

describe('the token a deletion keeps', () => {
  const cipher = new FakeCipher()

  it('opens at the place of its row only, and is nothing when none was kept or the key is not the one that sealed it', () => {
    const record = cipher.encrypt('refresh', deletionTokenPlace('ann'))

    expect(openedToken(cipher, 'ann', record)).toBe('refresh')
    expect(openedToken(cipher, 'bob', record)).toBeNull()
    expect(openedToken(cipher, 'ann', null)).toBeNull()
  })

  it('lets any other failure of the cipher through', () => {
    const broken = {
      decrypt: () => {
        throw new Error('the cipher is broken')
      }
    }

    expect(() => openedToken(broken, 'ann', 'record')).toThrow('the cipher is broken')
  })
})
