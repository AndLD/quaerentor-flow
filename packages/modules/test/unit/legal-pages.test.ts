import { LEGAL_DOCUMENT, LEGAL_VERSIONS } from '@quaerentor/contracts'
import { LegalVersionBook } from '../../src/accounts/application/legal-versions.js'
import { MemoryLegalVersions } from '../support/memory-legal-versions.js'
import {
  LegalNotPublished,
  LegalPages,
  type LegalAcceptanceRepository,
  type NewAcceptance,
  ownerOf,
  supportAddressOf,
  UNCLAIMED_DAYS
} from '../../src/accounts/application/legal-pages.js'
import { AccountCredentials } from '../../src/accounts/application/account-credentials.js'
import type { AccountIdentities } from '../../src/accounts/application/account-identities.js'
import type { User } from '../../src/accounts/domain/user.js'
import { LegalAcceptanceController, LegalNoticeController } from '../../src/accounts/interfaces/legal.controller.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

const OWNER = { name: 'Test Owner', address: '1 Test Street', email: 'owner@example.test' }
const NOW = new Date('2026-12-22T10:00:00Z')

class MemoryAcceptances implements LegalAcceptanceRepository {
  readonly rows: NewAcceptance[] = []
  pruned: Date | null = null

  add(rows: readonly NewAcceptance[]): Promise<void> {
    this.rows.push(...rows)
    return Promise.resolve()
  }

  versionsOf(userId: string): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(this.rows.filter((row) => row.userId === userId).map((row) => [row.document, row.version]))
    )
  }

  prune(before: Date): Promise<void> {
    this.pruned = before
    return Promise.resolve()
  }
}

const book = (): LegalVersionBook => new LegalVersionBook(new MemoryLegalVersions(), { now: () => NOW })

const ann = { id: 'u1', email: 'Ann@Example.com' }

describe('the legal pages', () => {
  it('name the owner and the versions in force, and are published only with an owner', async () => {
    const published = new LegalPages(OWNER, new MemoryAcceptances(), book(), { now: () => NOW }, null)
    expect(published.published).toBe(true)
    expect(await published.notice()).toEqual({ owner: OWNER, support: null, versions: LEGAL_VERSIONS })
    const closed = new LegalPages(null, new MemoryAcceptances(), book(), { now: () => NOW }, null)
    expect(closed.published).toBe(false)
    expect((await closed.notice()).owner).toBeNull()
  })

  it('name the address of support beside the owner, and the owner is not needed for it', async () => {
    const support = 'support@example.test'
    expect(
      (await new LegalPages(OWNER, new MemoryAcceptances(), book(), { now: () => NOW }, support).notice()).support
    ).toBe(support)
    expect(
      (await new LegalPages(null, new MemoryAcceptances(), book(), { now: () => NOW }, support).notice()).support
    ).toBe(support)
  })

  it('choose the address of support: the setting of its own, else the contact of the legal pages, else none (18.8)', () => {
    expect(supportAddressOf(' support@example.test ', 'owner@example.test')).toBe('support@example.test')
    expect(supportAddressOf('', ' owner@example.test ')).toBe('owner@example.test')
    expect(supportAddressOf('  ', '')).toBeNull()
    expect(supportAddressOf('support@example.test', '')).toBe('support@example.test')
  })

  it('take the operator when the name and the email are given, trimmed, and the postal address only when it is set', () => {
    expect(ownerOf(' Ann ', ' a@example.test ', ' 1 Street ')).toEqual({
      name: 'Ann',
      address: '1 Street',
      email: 'a@example.test'
    })
    expect(ownerOf('Ann', 'a@example.test', '  ')).toEqual({ name: 'Ann', address: null, email: 'a@example.test' })
    expect(ownerOf('Ann', '', '1 Street')).toBeNull()
    expect(ownerOf('', 'a@example.test', '1 Street')).toBeNull()
    expect(ownerOf('', '', '')).toBeNull()
  })

  it('keep the versions accepted at the sign-up under the email in lower case, and forget the ones no one took after a month', async () => {
    const acceptances = new MemoryAcceptances()
    await new LegalPages(OWNER, acceptances, book(), { now: () => NOW }, null).recordSignUp('Ann@Example.com')
    expect(
      acceptances.rows.map(({ email, userId, document, version }) => ({ email, userId, document, version }))
    ).toEqual([
      { email: 'ann@example.com', userId: null, document: LEGAL_DOCUMENT.Terms, version: LEGAL_VERSIONS.terms },
      { email: 'ann@example.com', userId: null, document: LEGAL_DOCUMENT.Privacy, version: LEGAL_VERSIONS.privacy }
    ])
    // The cookie notice is told, not accepted
    expect(acceptances.rows.map((row) => row.document)).not.toContain(LEGAL_DOCUMENT.Cookies)
    expect(acceptances.pruned).toEqual(new Date(NOW.getTime() - UNCLAIMED_DAYS * 86_400_000))
  })

  it('ask a user who accepted nothing, or an older version, and not one who accepted the versions in force', async () => {
    const acceptances = new MemoryAcceptances()
    const legal = new LegalPages(OWNER, acceptances, book(), { now: () => NOW }, null)
    expect(await legal.acceptanceOf(ann)).toEqual({ accepted: false, published: true, versions: LEGAL_VERSIONS })

    acceptances.rows.push({
      id: 'old',
      email: 'ann@example.com',
      userId: ann.id,
      document: LEGAL_DOCUMENT.Terms,
      version: '2020-01-01',
      acceptedAt: NOW
    })
    expect((await legal.acceptanceOf(ann)).accepted).toBe(false)

    expect(await legal.accept(ann)).toEqual({ accepted: true, published: true, versions: LEGAL_VERSIONS })
    expect(
      acceptances.rows.filter(
        (row) => row.userId === ann.id && row.document === LEGAL_DOCUMENT.Terms && row.version === LEGAL_VERSIONS.terms
      )
    ).toHaveLength(1)
  })

  it('ask a user who accepted an earlier privacy policy for the policy alone, and record the acceptance of the policy alone (I-232)', async () => {
    const acceptances = new MemoryAcceptances()
    const legal = new LegalPages(OWNER, acceptances, book(), { now: () => NOW }, null)
    // What a user accepted: the terms in force, and a policy of an earlier day, which is not the one in force
    for (const [document, version] of [
      [LEGAL_DOCUMENT.Terms, LEGAL_VERSIONS.terms],
      [LEGAL_DOCUMENT.Privacy, '2026-12-25']
    ] as const) {
      acceptances.rows.push({
        id: `old-${document}`,
        email: 'ann@example.com',
        userId: ann.id,
        document,
        version,
        acceptedAt: new Date('2026-12-26T10:00:00Z')
      })
    }
    expect(LEGAL_VERSIONS.privacy).not.toBe('2026-12-25')

    expect(await legal.acceptanceOf(ann)).toEqual({ accepted: false, published: true, versions: LEGAL_VERSIONS })
    expect(await legal.accept(ann)).toEqual({ accepted: true, published: true, versions: LEGAL_VERSIONS })

    const added = acceptances.rows.filter(({ id }) => !id.startsWith('old-'))
    expect(added.map(({ document, version }) => ({ document, version }))).toEqual([
      { document: LEGAL_DOCUMENT.Privacy, version: LEGAL_VERSIONS.privacy }
    ])
    // A second press records nothing more
    await legal.accept(ann)
    expect(acceptances.rows).toHaveLength(3)
  })

  it('cannot be accepted while the owner is not named, and then ask no one', async () => {
    const legal = new LegalPages(null, new MemoryAcceptances(), book(), { now: () => NOW }, null)
    await expect(legal.accept(ann)).rejects.toThrow(LegalNotPublished)
    expect(await legal.acceptanceOf(ann)).toMatchObject({ accepted: false, published: false })
  })
})

describe('the sign-up while the legal pages are not published', () => {
  const noLimit = { allows: () => Promise.resolve(true) }
  const credentials = (published: boolean, recorded: string[]): AccountCredentials =>
    new AccountCredentials(
      { signUp: () => Promise.resolve() } as unknown as AccountIdentities,
      { isOpen: () => Promise.resolve(true), status: () => Promise.resolve({ open: true, waitingList: false }) },
      { endOfEmail: () => Promise.resolve({ ended: 0, unrevoked: 0 }) },
      { findByEmail: () => Promise.resolve([]) },
      new RecordingNotifier(),
      {
        published,
        recordSignUp: (email) => {
          recorded.push(email)
          return Promise.resolve()
        }
      },
      noLimit
    )

  it('is closed to a new person, who is told so and who accepts nothing', async () => {
    const recorded: string[] = []
    const closed = credentials(false, recorded)
    expect(await closed.signUpStatus()).toEqual({ open: false, waitingList: false })
    await expect(
      closed.signUp({ email: 'a@example.com', password: 'p', language: 'en' }, undefined)
    ).rejects.toMatchObject({
      reason: 'sign_up_closed'
    })
    expect(recorded).toEqual([])
  })

  it('keeps the acceptance of a person who signs up once the owner is named', async () => {
    const recorded: string[] = []
    const open = credentials(true, recorded)
    expect(await open.signUpStatus()).toEqual({ open: true, waitingList: false })
    await open.signUp({ email: 'a@example.com', password: 'p', language: 'en' }, undefined)
    expect(recorded).toEqual(['a@example.com'])
  })
})

describe('the routes of the legal pages', () => {
  const acceptances = new MemoryAcceptances()
  const pages = (owner: typeof OWNER | null): LegalPages =>
    new LegalPages(owner, acceptances, book(), { now: () => NOW }, null)

  it('give the notice to anyone', async () => {
    expect(await new LegalNoticeController(pages(OWNER)).read()).toEqual({
      owner: OWNER,
      support: null,
      versions: LEGAL_VERSIONS
    })
  })

  it('give the version in force of a page to anyone, and answer 404 for a page the service has not', async () => {
    const controller = new LegalNoticeController(pages(OWNER))

    expect(await controller.page('cookies')).toMatchObject({
      document: 'cookies',
      version: LEGAL_VERSIONS.cookies,
      texts: null
    })
    expect(() => controller.page('imprint')).toThrow('No such legal page')
  })

  it('tell what a user accepted, and take the acceptance of the versions in force', async () => {
    const controller = new LegalAcceptanceController(pages(OWNER))
    const user = { id: 'u9', email: null } as User

    expect(await controller.read(user)).toMatchObject({ accepted: false })
    expect(await controller.accept(user)).toMatchObject({ accepted: true })
  })

  it('refuse the acceptance with 403 and its code while the owner is not named, and let any other failure through', async () => {
    const user = { id: 'u9', email: 'a@example.com' } as User
    await expect(new LegalAcceptanceController(pages(null)).accept(user)).rejects.toMatchObject({
      status: 403,
      response: { code: 'legal_not_published' }
    })

    const broken: LegalPages = Object.assign(pages(OWNER), { accept: () => Promise.reject(new Error('store down')) })
    await expect(new LegalAcceptanceController(broken).accept(user)).rejects.toThrow('store down')
  })
})
