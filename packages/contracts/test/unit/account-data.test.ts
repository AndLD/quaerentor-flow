import {
  accountDeletionSchema,
  accountSchema,
  DATA_EXPORT_FORMAT,
  dataExportSchema,
  readableDataExportSchema,
  ERASURE_DELAY_DAYS,
  erasureQueue,
  requestDeletionSchema
} from '../../src/index.js'

const at = '2026-12-15T10:00:00.000Z'

describe('the request of a deletion', () => {
  it('holds the account password when it has one, and nothing else', () => {
    expect(requestDeletionSchema.parse({})).toEqual({})
    expect(requestDeletionSchema.parse({ password: ' a b ' })).toEqual({ password: ' a b ' })
    expect(requestDeletionSchema.safeParse({ password: '' }).success).toBe(false)
    expect(requestDeletionSchema.safeParse({ password: 'x'.repeat(257) }).success).toBe(false)
    expect(requestDeletionSchema.safeParse({ more: 1 }).success).toBe(false)
  })

  it('is answered with the day the data is erased, 30 days after', () => {
    expect(accountDeletionSchema.parse({ eraseAt: at })).toEqual({ eraseAt: at })
    expect(accountDeletionSchema.safeParse({ eraseAt: 'tomorrow' }).success).toBe(false)
    expect(ERASURE_DELAY_DAYS).toBe(30)
  })

  it('shows in the account as its day, or none', () => {
    const account = {
      id: '00000000-0000-4000-8000-00000000000a',
      email: 'ann@example.com',
      name: null,
      avatarUrl: null,
      language: 'uk',
      timeZone: 'Europe/Kyiv',
      onboardingDone: true,
      tourDone: false,
      access: 'active',
      createdAt: at
    }
    expect(accountSchema.parse({ ...account, eraseAt: null }).eraseAt).toBeNull()
    expect(accountSchema.parse({ ...account, eraseAt: at }).eraseAt).toBe(at)
    expect(accountSchema.safeParse(account).success).toBe(false)
  })
})

describe('the queue of the erasure', () => {
  it('is its own, and takes only its one task', () => {
    expect(erasureQueue.name).toBe('account-erasure')
    expect(erasureQueue.parse({ task: 'erase-due' })).toEqual({ task: 'erase-due' })
    expect(() => erasureQueue.parse({ task: 'retention' })).toThrow()
  })
})

describe('the file of the export', () => {
  const file = {
    format: DATA_EXPORT_FORMAT,
    exportedAt: at,
    profile: {
      id: '00000000-0000-4000-8000-00000000000a',
      email: null,
      name: null,
      hasAvatar: false,
      language: 'uk',
      timeZone: 'Europe/Kyiv',
      onboardingDone: true,
      tourDone: false,
      plan: 'free',
      access: 'active',
      createdAt: at,
      limitOverrides: null
    },
    apiKeys: [],
    bots: [],
    library: [],
    notifications: []
  }

  it('is of one format, and keeps only the fields it names', () => {
    expect(dataExportSchema.parse(file)).toEqual(file)
    expect(
      dataExportSchema.parse({
        ...file,
        apiKeys: [{ provider: 'tavily', hint: '…1234', createdAt: at, updatedAt: at, record: 'x' }]
      }).apiKeys
    ).toEqual([{ provider: 'tavily', hint: '…1234', createdAt: at, updatedAt: at }])
    expect(dataExportSchema.safeParse({ ...file, format: DATA_EXPORT_FORMAT - 1 }).success).toBe(false)
  })
})

describe('a file of an export', () => {
  const profile = {
    id: '00000000-0000-4000-8000-0000000000a1',
    email: null,
    name: null,
    hasAvatar: false,
    language: 'en',
    timeZone: 'Europe/Kyiv',
    onboardingDone: false,
    tourDone: false,
    plan: 'free',
    access: 'active',
    createdAt: '2026-12-01T10:00:00.000Z',
    limitOverrides: null
  }
  const file = { exportedAt: '2026-12-20T10:00:00.000Z', profile, apiKeys: [], bots: [], library: [] }

  it('of the earlier version is still read, without notifications', () => {
    expect(readableDataExportSchema.parse({ ...file, format: 2 })).toMatchObject({ format: 2 })
  })

  it('of this version holds the notifications, and is refused without them', () => {
    expect(readableDataExportSchema.parse({ ...file, format: 3, notifications: [] })).toMatchObject({ format: 3 })
    expect(readableDataExportSchema.safeParse({ ...file, format: 3 }).success).toBe(false)
  })
})
