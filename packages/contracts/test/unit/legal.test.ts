import {
  ACCEPTED_LEGAL_DOCUMENTS,
  baselineEffectiveAt,
  isAcceptedLegalDocument,
  LEGAL_DOCUMENTS,
  legalNoticeSchema,
  legalTextSchema,
  LEGAL_VERSIONS,
  publishLegalSchema
} from '../../src/index.js'

describe('the legal notice', () => {
  const versions = { ...LEGAL_VERSIONS }

  it('names the operator with a postal address or without one', () => {
    const operator = { name: 'Ann', email: 'a@example.test' }

    expect(
      legalNoticeSchema.parse({ owner: { ...operator, address: '1 Street' }, support: null, versions }).owner?.address
    ).toBe('1 Street')
    expect(
      legalNoticeSchema.parse({ owner: { ...operator, address: null }, support: null, versions }).owner?.address
    ).toBeNull()
  })

  it('may name no one', () => {
    expect(legalNoticeSchema.parse({ owner: null, support: null, versions }).owner).toBeNull()
  })

  it('names the address of support, or none (18.8)', () => {
    expect(legalNoticeSchema.parse({ owner: null, support: 'support@example.test', versions }).support).toBe(
      'support@example.test'
    )
    expect(legalNoticeSchema.parse({ owner: null, support: null, versions }).support).toBeNull()
  })
})

describe('the versions of the legal pages', () => {
  const text = { title: 'Terms', lead: 'Lead', sections: [{ heading: '1. One', paragraphs: ['A'], items: ['B'] }] }
  const texts = { uk: text, en: text }
  const summary = { uk: 'Змінено', en: 'Changed' }

  it('accept the terms and the privacy policy, and tell the cookie notice only', () => {
    expect(ACCEPTED_LEGAL_DOCUMENTS).toEqual(['terms', 'privacy'])
    expect(isAcceptedLegalDocument('cookies')).toBe(false)
    expect(LEGAL_DOCUMENTS).toEqual(['terms', 'privacy', 'cookies'])
    expect(baselineEffectiveAt('terms')).toBe('2027-01-01T00:00:00.000Z')
  })

  it('take a new version with both languages, a summary of what changed and, optionally, a time', () => {
    expect(publishLegalSchema.safeParse({ texts, summary }).success).toBe(true)
    expect(publishLegalSchema.safeParse({ texts, summary, effectiveAt: '2027-01-01T00:00:00.000Z' }).success).toBe(true)
    expect(publishLegalSchema.safeParse({ texts: { uk: text }, summary }).success).toBe(false)
    expect(publishLegalSchema.safeParse({ texts, summary: { uk: 'x', en: '' } }).success).toBe(false)
    expect(publishLegalSchema.safeParse({ texts, summary: { ...summary, en: 'x'.repeat(501) } }).success).toBe(false)
    expect(publishLegalSchema.safeParse({ texts, summary, effectiveAt: 'tomorrow' }).success).toBe(false)
    expect(publishLegalSchema.safeParse({ texts, summary, extra: 1 }).success).toBe(false)
  })

  it('need a page to have a section, and no empty line in it', () => {
    expect(legalTextSchema.safeParse({ ...text, sections: [] }).success).toBe(false)
    expect(legalTextSchema.safeParse({ ...text, lead: '  ' }).success).toBe(false)
  })
})

describe('the legal texts and summaries in every language of the website (26.5)', () => {
  const text = { title: 'T', lead: 'L', sections: [{ heading: '1. One', paragraphs: ['A'] }] }

  it('asks for Ukrainian and English, and takes each other language where it is written', () => {
    const summary = { uk: 'Змінено', en: 'Changed' }

    expect(publishLegalSchema.safeParse({ texts: { uk: text, en: text }, summary }).success).toBe(true)
    expect(
      publishLegalSchema.safeParse({
        texts: { uk: text, en: text, ru: text, fr: text, de: text, pl: text },
        summary: { ...summary, ru: 'Изменено', fr: 'Modifié', de: 'Geändert', pl: 'Zmieniono' }
      }).success
    ).toBe(true)
    expect(publishLegalSchema.safeParse({ texts: { uk: text, fr: text }, summary }).success).toBe(false)
    expect(
      publishLegalSchema.safeParse({ texts: { uk: text, en: text }, summary: { ...summary, fr: '' } }).success
    ).toBe(false)
    expect(
      publishLegalSchema.safeParse({ texts: { uk: text, en: text, pl: { ...text, title: '' } }, summary }).success
    ).toBe(false)
  })
})
