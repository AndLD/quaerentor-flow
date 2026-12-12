import { FixedItemKind, type FixedItemSettings, isFilledOn } from '../../../../src/writing/domain/fixed-item.js'

const NEW_YORK = 'America/New_York'

const searchItem = (weekdays?: FixedItemSettings['weekdays']): FixedItemSettings => ({
  kind: FixedItemKind.Search,
  ...(weekdays !== undefined && { weekdays }),
  id: 'weather',
  topicId: 'local',
  position: 1,
  text: '{temperature}',
  subject: ['погода'],
  query: 'погода',
  description: 'the weather',
  sources: [],
  lookBackHours: 24,
  fields: []
})

describe('the days a fixed item is filled on', () => {
  it('is every day when it names none', () => {
    expect(isFilledOn(searchItem(), new Date('2026-12-02T03:30:00Z'), NEW_YORK)).toBe(true)
  })

  it('is judged by the day of the bot, which is the day before Kyiv’s while the bot’s evening is Kyiv’s night', () => {
    // 03:30 UTC on Tuesday the 1st of December is Monday 22:30 in New York and Tuesday 05:30 in Kyiv
    const at = new Date('2026-12-01T03:30:00Z')

    expect(isFilledOn(searchItem(['mon']), at, NEW_YORK)).toBe(true)
    expect(isFilledOn(searchItem(['tue']), at, NEW_YORK)).toBe(false)
    expect(isFilledOn(searchItem(['mon']), at, 'Europe/Kyiv')).toBe(false)
    expect(isFilledOn(searchItem(['tue']), at, 'Europe/Kyiv')).toBe(true)
  })

  it('changes the day at midnight of the bot over the change to summer time', () => {
    // Midnight of Monday the 15th of March 2027 in New York is 04:00 UTC (the clocks moved the day before)
    expect(isFilledOn(searchItem(['mon']), new Date('2027-03-15T03:59:00Z'), NEW_YORK)).toBe(false)
    expect(isFilledOn(searchItem(['mon']), new Date('2027-03-15T04:00:00Z'), NEW_YORK)).toBe(true)
  })

  it('changes the day at midnight of the bot over the change back from summer time', () => {
    // Midnight of Monday the 2nd of November 2026 in New York is 05:00 UTC (the clocks moved back the day before)
    expect(isFilledOn(searchItem(['mon']), new Date('2026-11-02T04:59:00Z'), NEW_YORK)).toBe(false)
    expect(isFilledOn(searchItem(['mon']), new Date('2026-11-02T05:00:00Z'), NEW_YORK)).toBe(true)
  })
})
