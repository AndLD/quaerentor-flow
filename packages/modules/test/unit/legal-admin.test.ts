import { jest } from '@jest/globals'
import { AUDIT_ACTION, AUDIT_TARGET, LEGAL_VERSION_STATUS, LEGAL_VERSIONS } from '@quaerentor/contracts'
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { LegalVersionBook } from '../../src/accounts/application/legal-versions.js'
import type { User } from '../../src/accounts/index.js'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { AdminLegalModule } from '../../src/admin-legal/admin-legal.module.js'
import { acceptanceKey, LEGAL_ADMIN, LegalAdminPages } from '../../src/admin-legal/application/legal-admin.js'
import { LegalAdminController } from '../../src/admin-legal/interfaces/legal-admin.controller.js'
import { LegalChangeNotices } from '../../src/admin-legal/application/legal-change-notices.js'
import { type Logger, NOTIFICATION_KIND, type NoticeParams, type NotificationKind } from '@quaerentor/kernel'
import { MemoryLegalVersions, SUMMARY, textsOf } from '../support/memory-legal-versions.js'

const NOW = new Date('2027-01-03T10:00:00Z')
const admin = { id: 'admin-1' } as User

interface Told {
  kind: NotificationKind
  params: NoticeParams
  key: string
  email?: boolean | undefined
}

interface Setup {
  pages: LegalAdminPages
  controller: LegalAdminController
  told: Told[]
  logged: jest.Mock<Logger['error']>
  tellFails: { value: boolean }
}

const setup = (): Setup => {
  const clock = { now: () => NOW }
  const told: Told[] = []
  const choices = new Map<string, boolean>()
  const tellFails = { value: false }
  const logged = jest.fn<Logger['error']>()
  const logger: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: logged }
  const notices = {
    tellAll: (kind: NotificationKind, params: NoticeParams, key: string, email?: boolean): Promise<number> => {
      if (tellFails.value) return Promise.reject(new Error('the queue is down'))
      told.push({ kind, params, key, email })
      return Promise.resolve(3)
    }
  }
  const pages = new LegalAdminPages(
    new LegalVersionBook(new MemoryLegalVersions(), clock),
    {
      acceptedCounts: () => Promise.resolve(new Map([[acceptanceKey('terms', LEGAL_VERSIONS.terms), 4]])),
      activeUsers: () => Promise.resolve(6),
      rememberEmailChoice: (document, version, choice) => {
        choices.set(`${document}:${version}`, choice)
        return Promise.resolve()
      },
      emailChoiceOf: (document, version) => Promise.resolve(choices.get(`${document}:${version}`) ?? null)
    },
    clock,
    new LegalChangeNotices(notices, logger)
  )
  return { pages, controller: new LegalAdminController(pages), told, logged, tellFails }
}

describe('the legal pages in the admin area', () => {
  it('list every version of every page with its status and how many users accepted it, newest first', async () => {
    const { controller } = setup()
    await controller.publish('terms', { texts: textsOf('T2'), summary: SUMMARY }, admin)
    await controller.publish(
      'terms',
      { texts: textsOf('T3'), summary: SUMMARY, effectiveAt: '2027-01-08T00:00:00.000Z' },
      admin
    )

    const read = await controller.read()

    expect(read.activeUsers).toBe(6)
    expect(read.documents.map((entry) => [entry.document, entry.accepted])).toEqual([
      ['terms', true],
      ['privacy', true],
      ['cookies', false]
    ])
    expect(read.documents[0]?.versions.map((entry) => [entry.version, entry.status, entry.acceptedBy])).toEqual([
      ['2027-01-08', LEGAL_VERSION_STATUS.Scheduled, 0],
      ['2027-01-03', LEGAL_VERSION_STATUS.InForce, 0],
      [LEGAL_VERSIONS.terms, LEGAL_VERSION_STATUS.Replaced, 4]
    ])
    expect(read.documents[2]?.versions).toMatchObject([
      { status: LEGAL_VERSION_STATUS.InForce, publishedAt: null, summary: null }
    ])
  })

  it('answer a version that is refused with the reason, and a page or a version that is not there with 404', async () => {
    const { controller } = setup()
    await controller.publish('privacy', { texts: textsOf('P2'), summary: SUMMARY }, admin)

    await expect(
      controller.publish('privacy', { texts: textsOf('P3'), summary: SUMMARY }, admin)
    ).rejects.toBeInstanceOf(ConflictException)
    await expect(
      controller.publish(
        'privacy',
        { texts: textsOf('P3'), summary: SUMMARY, effectiveAt: '2027-12-24T00:00:00.000Z' },
        admin
      )
    ).rejects.toBeInstanceOf(UnprocessableEntityException)
    await expect(
      controller.publish('imprint', { texts: textsOf('X'), summary: SUMMARY }, admin)
    ).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.cancel('privacy', '1999-01-01')).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.cancel('privacy', '2027-01-03')).rejects.toBeInstanceOf(ConflictException)
  })

  it('cancel a scheduled version', async () => {
    const { controller, pages } = setup()
    await controller.publish(
      'cookies',
      { texts: textsOf('C2'), summary: SUMMARY, effectiveAt: '2027-01-08T00:00:00.000Z' },
      admin
    )

    expect(await controller.cancel('cookies', '2027-01-08')).toEqual({ cancelled: true })
    expect((await pages.read()).documents[2]?.versions).toHaveLength(1)
  })
})

describe('telling the users of a legal version (I-154)', () => {
  const effective = '2027-01-08T00:00:00.000Z'

  it('tell every user of a new version once: the page, the version, the time and the summary in both languages', async () => {
    const { controller, told } = setup()

    await controller.publish('privacy', { texts: textsOf('P2'), summary: SUMMARY, effectiveAt: effective }, admin)

    expect(told).toEqual([
      {
        kind: NOTIFICATION_KIND.TermsChanged,
        params: { document: 'privacy', version: '2027-01-08', effectiveAt: effective, ...SUMMARY },
        key: `legal-published-privacy-2027-01-08-${String(NOW.getTime())}`
      }
    ])
  })

  it('tell the summary in each language that an admin wrote, and only those (26.5)', async () => {
    const { controller, told } = setup()
    const summary = { ...SUMMARY, ru: 'Добавлен раздел', fr: 'Une section a été ajoutée' }

    await controller.publish('privacy', { texts: textsOf('P2'), summary, effectiveAt: effective }, admin)

    expect(told[0]?.params).toEqual({ document: 'privacy', version: '2027-01-08', effectiveAt: effective, ...summary })
  })

  it('tell the cookie notice too, and nobody of a version that was refused', async () => {
    const { controller, told } = setup()

    await controller.publish('cookies', { texts: textsOf('C2'), summary: SUMMARY }, admin)
    await expect(
      controller.publish('cookies', { texts: textsOf('C3'), summary: SUMMARY }, admin)
    ).rejects.toBeInstanceOf(ConflictException)

    expect(told.map(({ kind, params }) => [kind, params['document']])).toEqual([
      [NOTIFICATION_KIND.TermsChanged, 'cookies']
    ])
  })

  it('tell that a version that was told is cancelled, and nothing of one that took effect or is not there', async () => {
    const { controller, told } = setup()
    await controller.publish('terms', { texts: textsOf('T2'), summary: SUMMARY, effectiveAt: effective }, admin)

    await controller.cancel('terms', '2027-01-08')
    await expect(controller.cancel('terms', '1999-01-01')).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.cancel('terms', LEGAL_VERSIONS.terms)).rejects.toBeInstanceOf(ConflictException)

    expect(told.map(({ kind }) => kind)).toEqual([
      NOTIFICATION_KIND.TermsChanged,
      NOTIFICATION_KIND.TermsChangeCancelled
    ])
    expect(told[1]).toEqual({
      kind: NOTIFICATION_KIND.TermsChangeCancelled,
      params: { document: 'terms', version: '2027-01-08', effectiveAt: effective, ...SUMMARY },
      key: `legal-cancelled-terms-2027-01-08-${String(NOW.getTime())}`
    })
  })

  it('keep what the admin did when the users cannot be told, and log it', async () => {
    const { controller, pages, told, logged, tellFails } = setup()
    tellFails.value = true

    await controller.publish('terms', { texts: textsOf('T2'), summary: SUMMARY, effectiveAt: effective }, admin)
    expect(await controller.cancel('terms', '2027-01-08')).toEqual({ cancelled: true })

    expect(told).toEqual([])
    expect(logged).toHaveBeenCalledTimes(2)
    expect((await pages.read()).documents[0]?.versions).toHaveLength(1)
  })

  it('tell the first version of a page to nobody', async () => {
    const { pages, told } = setup()

    expect(await pages.cancel('terms', LEGAL_VERSIONS.terms)).toBe('took_effect')

    expect(told).toEqual([])
  })
})

describe('the audit and the wiring of the legal pages in the admin area', () => {
  const handlers = LegalAdminController.prototype
  const audited = (handler: 'publish' | 'cancel'): ReturnType<typeof auditedOf> =>
    auditedOf(Reflect.get(handlers, handler))

  it('name each change for the audit log: the page and the version, the time and the summary, never the texts', () => {
    const published = { document: 'terms', version: '2027-01-03', effectiveAt: '2027-01-03T10:00:00.000Z' }
    const call = {
      params: { document: 'terms', version: '2027-01-08' },
      body: { texts: textsOf('T'), summary: SUMMARY },
      answer: published,
      note: {}
    }

    expect(audited('publish')?.action).toBe(AUDIT_ACTION.LegalPublish)
    expect(audited('publish')?.of(call)).toEqual({
      type: AUDIT_TARGET.Legal,
      id: 'terms:2027-01-03',
      change: { effectiveAt: published.effectiveAt, summary: SUMMARY }
    })
    expect(audited('publish')?.of({ ...call, params: {} })).toMatchObject({ id: ':2027-01-03' })
    expect(audited('cancel')?.action).toBe(AUDIT_ACTION.LegalCancel)
    expect(audited('cancel')?.of(call)).toEqual({ type: AUDIT_TARGET.Legal, id: 'terms:2027-01-08' })
    expect(audited('cancel')?.of({ ...call, params: {} })).toEqual({ type: AUDIT_TARGET.Legal, id: ':' })
  })

  it('lets through an error that is not a refused version', async () => {
    const broken = new LegalAdminController({
      publish: () => Promise.reject(new Error('The store is down'))
    } as unknown as LegalAdminPages)

    await expect(broken.publish('terms', { texts: textsOf('T'), summary: SUMMARY }, admin)).rejects.toThrow(
      'The store is down'
    )
  })

  it('is made from the process’s database and the book of the accounts', async () => {
    const factory = (
      Reflect.getMetadata('providers', AdminLegalModule) as {
        provide: symbol
        useFactory: (...services: unknown[]) => unknown
      }[]
    ).find(({ provide }) => provide === LEGAL_ADMIN)?.useFactory
    const database = {
      legalAcceptance: {
        groupBy: () => Promise.resolve([{ document: 'terms', version: LEGAL_VERSIONS.terms, userId: 'u1' }])
      },
      user: { count: () => Promise.resolve(3) }
    }
    const book = new LegalVersionBook(new MemoryLegalVersions(), { now: () => NOW })
    const notices = { tellAll: () => Promise.resolve(0) }
    const pages = factory?.(book, database, { now: () => NOW }, notices, console) as LegalAdminPages

    expect(pages).toBeInstanceOf(LegalAdminPages)
    expect(await pages.read()).toMatchObject({ activeUsers: 3, documents: [{ versions: [{ acceptedBy: 1 }] }, {}, {}] })
  })
})

describe('the box "Also by email" of a legal version (I-253)', () => {
  const effective = '2027-01-08T00:00:00.000Z'

  it('hands the box of the form to the telling of the version, and the cancellation follows the box the version was published with', async () => {
    const { controller, told } = setup()

    await controller.publish(
      'terms',
      { texts: textsOf('T2'), summary: SUMMARY, effectiveAt: effective, alsoByEmail: true },
      admin
    )
    await controller.cancel('terms', '2027-01-08')

    expect(told.map(({ kind, email }) => [kind, email])).toEqual([
      [NOTIFICATION_KIND.TermsChanged, true],
      [NOTIFICATION_KIND.TermsChangeCancelled, true]
    ])
  })

  it('sends no email when the box was cleared, and follows the switch when the form had no box', async () => {
    const { controller, told } = setup()

    await controller.publish(
      'privacy',
      { texts: textsOf('P2'), summary: SUMMARY, effectiveAt: effective, alsoByEmail: false },
      admin
    )
    await controller.publish('cookies', { texts: textsOf('C2'), summary: SUMMARY, effectiveAt: effective }, admin)
    await controller.cancel('privacy', '2027-01-08')
    await controller.cancel('cookies', '2027-01-08')

    expect(told.map(({ email }) => email)).toEqual([false, undefined, false, undefined])
  })

  it('keeps the box in the line of the audit log', () => {
    const audited = auditedOf(Reflect.get(LegalAdminController.prototype, 'publish'))
    const line = audited?.of({
      params: { document: 'terms' },
      body: { texts: textsOf('T2'), summary: SUMMARY, alsoByEmail: true },
      answer: { version: '2027-01-08', effectiveAt: effective },
      note: {}
    })

    expect(line).toMatchObject({ change: { alsoByEmail: true } })
  })
})
