import {
  copyLandingOrderSchema,
  DEFAULT_LANDING_SETTINGS,
  LANDING_MARK,
  landingCapacityOf,
  landingMarksOf,
  landingSettingsSchema,
  saveLandingListSchema
} from '../../src/index.js'

// The lists of the landing page (I-234): the two numbers and their ranges, what a bot of a list is to the visitors, and the body of a save.

const pub = (): { public: boolean } => ({ public: true })
const hidden = (): { public: boolean } => ({ public: false })
const ID = '00000000-0000-4000-8000-0000000000b1'
const OTHER = '00000000-0000-4000-8000-0000000000b2'

describe('the two numbers of the landing page', () => {
  it('are six shown and none in reserve by default', () => {
    expect(DEFAULT_LANDING_SETTINGS).toEqual({ shown: 6, reserve: 0 })
    expect(landingCapacityOf(DEFAULT_LANDING_SETTINGS)).toBe(6)
    expect(landingCapacityOf({ shown: 12, reserve: 12 })).toBe(24)
  })

  it('take 1 to 12 shown and 0 to 12 in reserve, whole numbers, and nothing else', () => {
    for (const ok of [
      { shown: 1, reserve: 0 },
      { shown: 12, reserve: 12 }
    ]) {
      expect(landingSettingsSchema.safeParse(ok).success).toBe(true)
    }
    for (const refused of [
      { shown: 0, reserve: 0 },
      { shown: 13, reserve: 0 },
      { shown: 6, reserve: -1 },
      { shown: 6, reserve: 13 },
      { shown: 1.5, reserve: 0 },
      { shown: 6 },
      { shown: 6, reserve: 0, other: 1 }
    ]) {
      expect(landingSettingsSchema.safeParse(refused).success).toBe(false)
    }
  })
})

describe('what a bot of a list is to the visitors', () => {
  it('shows the first public bots up to the number, and keeps the next ones of the reserve waiting', () => {
    expect(landingMarksOf([pub(), pub(), pub(), pub()], { shown: 2, reserve: 1 })).toEqual([
      LANDING_MARK.Shown,
      LANDING_MARK.Shown,
      LANDING_MARK.Reserve,
      LANDING_MARK.NotShown
    ])
  })

  it('skips a bot that is not public, and lets the next one of the reserve show by itself', () => {
    expect(landingMarksOf([hidden(), pub(), pub()], { shown: 2, reserve: 1 })).toEqual([
      LANDING_MARK.NotPublic,
      LANDING_MARK.Shown,
      LANDING_MARK.Shown
    ])
    // With no reserve, a visitor sees one bot fewer
    expect(landingMarksOf([hidden(), pub(), pub()], { shown: 2, reserve: 0 })).toEqual([
      LANDING_MARK.NotPublic,
      LANDING_MARK.Shown,
      LANDING_MARK.NotShown
    ])
  })

  it('marks the bots past both numbers, which a lowered number left in the list, as not shown', () => {
    expect(landingMarksOf([pub(), pub(), pub()], { shown: 1, reserve: 0 })).toEqual([
      LANDING_MARK.Shown,
      LANDING_MARK.NotShown,
      LANDING_MARK.NotShown
    ])
    expect(landingMarksOf([], DEFAULT_LANDING_SETTINGS)).toEqual([])
  })
})

describe('the body of a save', () => {
  it('holds the version that was read and the bots in their order, each once', () => {
    expect(saveLandingListSchema.safeParse({ version: 0, bots: [ID, OTHER] }).success).toBe(true)
    expect(saveLandingListSchema.safeParse({ version: 3, bots: [] }).success).toBe(true)
    expect(saveLandingListSchema.safeParse({ version: 0, bots: [ID, ID] }).success).toBe(false)
    expect(saveLandingListSchema.safeParse({ version: -1, bots: [] }).success).toBe(false)
    expect(saveLandingListSchema.safeParse({ version: 0, bots: ['not-an-id'] }).success).toBe(false)
    expect(saveLandingListSchema.safeParse({ version: 0, bots: Array.from({ length: 25 }, () => ID) }).success).toBe(
      false
    )
    expect(copyLandingOrderSchema.safeParse({ version: 2 }).success).toBe(true)
    expect(copyLandingOrderSchema.safeParse({}).success).toBe(false)
  })
})
