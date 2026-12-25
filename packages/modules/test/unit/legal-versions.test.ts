import { baselineEffectiveAt, LEGAL_SCHEDULE_DAYS, LEGAL_VERSIONS } from '@quaerentor/contracts'
import { LegalVersionBook, LegalVersionRefused } from '../../src/accounts/application/legal-versions.js'
import { MemoryLegalVersions, SUMMARY, textsOf } from '../support/memory-legal-versions.js'

const day = (date: string, time = '10:00:00'): Date => new Date(`${date}T${time}Z`)

describe('the versions of the legal pages', () => {
  let now = day('2027-01-03')
  let store: MemoryLegalVersions
  let book: LegalVersionBook

  beforeEach(() => {
    now = day('2027-01-03')
    store = new MemoryLegalVersions()
    book = new LegalVersionBook(store, { now: () => now })
  })

  it('start with the website’s content file, which has no text of the store', async () => {
    expect(await book.inForce()).toEqual(LEGAL_VERSIONS)
    expect(await book.page('terms')).toEqual({
      document: 'terms',
      version: LEGAL_VERSIONS.terms,
      effectiveAt: baselineEffectiveAt('terms'),
      texts: null
    })
    expect((await book.history('cookies'))[0]).toMatchObject({ publishedAt: null, summary: null })
  })

  it('publish a version that takes effect now, and keep the one before it', async () => {
    const published = await book.publish('terms', 'admin', textsOf('T2'), SUMMARY)

    expect(published).toEqual({ document: 'terms', version: '2027-01-03', effectiveAt: now.toISOString() })
    expect((await book.inForce()).terms).toBe('2027-01-03')
    expect((await book.page('terms')).texts).toEqual(textsOf('T2'))
    expect((await book.history('terms')).map((entry) => entry.version)).toEqual([LEGAL_VERSIONS.terms, '2027-01-03'])
    expect((await book.inForce()).privacy).toBe(LEGAL_VERSIONS.privacy)
  })

  it('hold a scheduled version back until its time, and put it in force then', async () => {
    await book.publish('privacy', 'admin', textsOf('P2'), SUMMARY, day('2027-01-09'))

    expect((await book.inForce()).privacy).toBe(LEGAL_VERSIONS.privacy)
    now = day('2027-01-09', '09:59:59')
    expect((await book.inForce()).privacy).toBe(LEGAL_VERSIONS.privacy)
    now = day('2027-01-09')
    expect((await book.inForce()).privacy).toBe('2027-01-09')
  })

  it('number a second version of the same day', async () => {
    await book.publish('cookies', 'admin', textsOf('C2'), SUMMARY, day('2027-01-04', '08:00:00'))
    const second = await book.publish('cookies', 'admin', textsOf('C3'), SUMMARY, day('2027-01-04', '09:00:00'))
    const third = await book.publish('cookies', 'admin', textsOf('C4'), SUMMARY, day('2027-01-04', '10:00:00'))

    expect([second.version, third.version]).toEqual(['2027-01-04.2', '2027-01-04.3'])
  })

  it('refuse a time that is not after the newest version, and one more than 90 days ahead', async () => {
    await book.publish('terms', 'admin', textsOf('T2'), SUMMARY, day('2027-01-09'))

    await expect(book.publish('terms', 'admin', textsOf('T3'), SUMMARY, day('2027-01-09'))).rejects.toMatchObject({
      reason: 'not_after_newest'
    })
    await expect(book.publish('terms', 'admin', textsOf('T3'), SUMMARY)).rejects.toBeInstanceOf(LegalVersionRefused)
    const tooFar = new Date(now.getTime() + (LEGAL_SCHEDULE_DAYS + 1) * 86_400_000)
    await expect(book.publish('privacy', 'admin', textsOf('P2'), SUMMARY, tooFar)).rejects.toMatchObject({
      reason: 'too_far'
    })
    expect(store.rows).toHaveLength(1)
  })

  it('treat a time that is past as now', async () => {
    const published = await book.publish('privacy', 'admin', textsOf('P2'), SUMMARY, day('2026-12-01'))
    expect(published.effectiveAt).toBe(now.toISOString())
  })

  it('cancel a scheduled version, and keep the ones in force, replaced or first', async () => {
    await book.publish('terms', 'admin', textsOf('T2'), SUMMARY)
    now = day('2027-01-04')
    await book.publish('terms', 'admin', textsOf('T3'), SUMMARY, day('2027-01-07'))

    expect(await book.cancel('terms', '2027-01-03')).toBe('took_effect')
    expect(await book.cancel('terms', LEGAL_VERSIONS.terms)).toBe('took_effect')
    expect(await book.cancel('terms', '1999-01-01')).toBe('not_found')
    expect(await book.cancel('terms', '2027-01-07')).toBe('cancelled')
    expect(store.rows.map((row) => row.version)).toEqual(['2027-01-03'])
  })
})
