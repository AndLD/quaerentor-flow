import { legalNoticeSchema, LEGAL_VERSIONS } from '../../src/index.js'

describe('the legal notice', () => {
  const versions = { ...LEGAL_VERSIONS }

  it('names the operator with a postal address or without one', () => {
    const operator = { name: 'Ann', email: 'a@example.test' }

    expect(legalNoticeSchema.parse({ owner: { ...operator, address: '1 Street' }, versions }).owner?.address).toBe(
      '1 Street'
    )
    expect(legalNoticeSchema.parse({ owner: { ...operator, address: null }, versions }).owner?.address).toBeNull()
  })

  it('may name no one', () => {
    expect(legalNoticeSchema.parse({ owner: null, versions }).owner).toBeNull()
  })
})
