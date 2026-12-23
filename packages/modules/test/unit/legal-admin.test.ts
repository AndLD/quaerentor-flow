import { LEGAL_VERSION_STATUS, LEGAL_VERSIONS } from '@quaerentor/contracts'
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { LegalVersionBook } from '../../src/accounts/application/legal-versions.js'
import type { User } from '../../src/accounts/domain/user.js'
import { acceptanceKey, LegalAdminPages } from '../../src/admin-legal/application/legal-admin.js'
import { LegalAdminController } from '../../src/admin-legal/interfaces/legal-admin.controller.js'
import { MemoryLegalVersions, SUMMARY, textsOf } from '../support/memory-legal-versions.js'

const NOW = new Date('2026-12-24T10:00:00Z')

describe('the legal pages in the admin area', () => {
  const setup = (): { pages: LegalAdminPages; controller: LegalAdminController } => {
    const clock = { now: () => NOW }
    const pages = new LegalAdminPages(
      new LegalVersionBook(new MemoryLegalVersions(), clock),
      {
        acceptedCounts: () => Promise.resolve(new Map([[acceptanceKey('terms', LEGAL_VERSIONS.terms), 4]])),
        activeUsers: () => Promise.resolve(6)
      },
      clock
    )
    return { pages, controller: new LegalAdminController(pages) }
  }
  const admin = { id: 'admin-1' } as User

  it('list every version of every page with its status and how many users accepted it, newest first', async () => {
    const { pages, controller } = setup()
    await controller.publish('terms', { texts: textsOf('T2'), summary: SUMMARY }, admin)
    await controller.publish(
      'terms',
      { texts: textsOf('T3'), summary: SUMMARY, effectiveAt: '2026-12-29T00:00:00.000Z' },
      admin
    )

    const read = await pages.read()

    expect(read.activeUsers).toBe(6)
    expect(read.documents.map((entry) => [entry.document, entry.accepted])).toEqual([
      ['terms', true],
      ['privacy', true],
      ['cookies', false]
    ])
    expect(read.documents[0]?.versions.map((entry) => [entry.version, entry.status, entry.acceptedBy])).toEqual([
      ['2026-12-29', LEGAL_VERSION_STATUS.Scheduled, 0],
      ['2026-12-24', LEGAL_VERSION_STATUS.InForce, 0],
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
    await expect(controller.cancel('privacy', '2026-12-24')).rejects.toBeInstanceOf(ConflictException)
  })

  it('cancel a scheduled version', async () => {
    const { controller, pages } = setup()
    await controller.publish(
      'cookies',
      { texts: textsOf('C2'), summary: SUMMARY, effectiveAt: '2026-12-29T00:00:00.000Z' },
      admin
    )

    expect(await controller.cancel('cookies', '2026-12-29')).toEqual({ cancelled: true })
    expect((await pages.read()).documents[2]?.versions).toHaveLength(1)
  })
})
