import {
  makeReaderLinkSchema,
  readerCleanupSchema,
  readerCursorSchema,
  readerIdSchema,
  readerSearchSchema
} from '../../src/index.js'

describe('the contracts of the readers page (task 27.3)', () => {
  it("takes a Telegram id up to what the store's bigint holds, and no other text", () => {
    for (const id of ['1', '7000000000', '9223372036854775807']) expect(readerIdSchema.safeParse(id).success).toBe(true)
    for (const id of [
      '0',
      '01',
      '-5',
      'abc',
      '12 3',
      '',
      '9223372036854775808',
      '9999999999999999999',
      '10000000000000000000'
    ]) {
      expect(readerIdSchema.safeParse(id).success).toBe(false)
    }
  })

  it('refuses a cursor with an id that is none, and a search of a field it does not know', () => {
    expect(readerCursorSchema.safeParse({ at: '2026-12-29T10:00:00.000Z', id: 'abc' }).success).toBe(false)
    expect(readerCursorSchema.safeParse({ at: '2026-12-29T10:00:00.000Z', id: '7000000000' }).success).toBe(true)
    expect(readerSearchSchema.safeParse({ nickname: 'x' }).success).toBe(false)
    expect(readerSearchSchema.safeParse({ account: 'with', state: 'none' }).success).toBe(true)
  })

  it('takes a link for a language of the service, and clean-up days from 1 to 3650', () => {
    expect(makeReaderLinkSchema.safeParse({ language: 'pl' }).success).toBe(true)
    expect(makeReaderLinkSchema.safeParse({ language: 'xx' }).success).toBe(false)
    expect(readerCleanupSchema.safeParse({ enabled: true, days: 3650 }).success).toBe(true)
    for (const days of [0, 3651, 1.5])
      expect(readerCleanupSchema.safeParse({ enabled: true, days }).success).toBe(false)
  })
})
