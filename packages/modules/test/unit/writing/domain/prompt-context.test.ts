import { fillPrompt, PartOfDay, partOfDayOf } from '../../../../src/writing/domain/prompt-context.js'

describe('partOfDayOf', () => {
  it.each([
    ['2026-12-09T02:59:00Z', PartOfDay.Night],
    ['2026-12-09T03:00:00Z', PartOfDay.Morning],
    ['2026-12-09T09:59:00Z', PartOfDay.Morning],
    ['2026-12-09T10:00:00Z', PartOfDay.Day],
    ['2026-12-09T15:00:00Z', PartOfDay.Evening],
    ['2026-12-09T20:00:00Z', PartOfDay.Night],
    ['2026-12-09T22:30:00Z', PartOfDay.Night],
    // Summer time: 05:00 in Kyiv is 02:00 UTC
    ['2027-06-09T02:00:00Z', PartOfDay.Morning]
  ])('places %s in Kyiv time as %s', (at, expected) => {
    expect(partOfDayOf(new Date(at), 'Europe/Kyiv')).toBe(expected)
  })
})

describe('fillPrompt', () => {
  it('fills the date, the weekday, the time and the part of the day of the post in Kyiv time, each time it is named', () => {
    const prompt = 'Сьогодні {weekday}, {date}, {time}: {partOfDay}. Ще раз: {partOfDay}.'

    // 22:30 UTC on Tuesday the 1st is 00:30 on Wednesday the 2nd in Kyiv
    expect(fillPrompt(prompt, new Date('2026-12-01T22:30:00Z'), { timeZone: 'Europe/Kyiv', language: 'uk' })).toBe(
      'Сьогодні Середа, 2 грудня, 00:30: ніч. Ще раз: ніч.'
    )
  })

  it('leaves a prompt without placeholders as it is', () => {
    expect(
      fillPrompt('Напиши добрі слова.', new Date('2026-12-02T05:00:00Z'), { timeZone: 'Europe/Kyiv', language: 'uk' })
    ).toBe('Напиши добрі слова.')
  })
})

describe('a prompt in the time zone of the bot', () => {
  const NEW_YORK = 'America/New_York'

  it.each([
    // Winter: UTC-5, so 05:00 is 10:00 UTC
    ['2026-12-01T09:59:00Z', PartOfDay.Night],
    ['2026-12-01T10:00:00Z', PartOfDay.Morning],
    ['2026-12-01T17:00:00Z', PartOfDay.Day],
    ['2026-12-01T22:00:00Z', PartOfDay.Evening],
    ['2026-12-02T03:00:00Z', PartOfDay.Night],
    // Summer: UTC-4, so 05:00 is 09:00 UTC
    ['2027-06-01T08:59:00Z', PartOfDay.Night],
    ['2027-06-01T09:00:00Z', PartOfDay.Morning],
    // The change to summer time (14 March 2027): 05:00 is 09:00 UTC, as it is after the change, not 10:00
    ['2027-03-14T08:59:00Z', PartOfDay.Night],
    ['2027-03-14T09:00:00Z', PartOfDay.Morning],
    // The change back (1 November 2026): 05:00 is 10:00 UTC from then on
    ['2026-11-01T09:59:00Z', PartOfDay.Night],
    ['2026-11-01T10:00:00Z', PartOfDay.Morning]
  ])('places %s in New York as %s', (at, expected) => {
    expect(partOfDayOf(new Date(at), NEW_YORK)).toBe(expected)
  })

  it('fills the day, the weekday and the time of New York, where the day has not changed yet as in Kyiv', () => {
    const prompt = '{weekday}, {date}, {time}: {partOfDay}'
    const at = new Date('2026-12-02T03:30:00Z')

    expect(fillPrompt(prompt, at, { timeZone: NEW_YORK, language: 'uk' })).toBe('Вівторок, 1 грудня, 22:30: ніч')
    expect(fillPrompt(prompt, at, { timeZone: 'Europe/Kyiv', language: 'uk' })).toBe('Середа, 2 грудня, 05:30: ранок')
  })

  it('fills the time over the changes to and from summer time', () => {
    const prompt = '{weekday}, {date}, {time}'

    expect(fillPrompt(prompt, new Date('2027-03-14T07:30:00Z'), { timeZone: NEW_YORK, language: 'uk' })).toBe(
      'Неділя, 14 березня, 03:30'
    )
    expect(fillPrompt(prompt, new Date('2026-11-01T06:30:00Z'), { timeZone: NEW_YORK, language: 'uk' })).toBe(
      'Неділя, 1 листопада, 01:30'
    )
  })
})

describe('a prompt in the language of the bot (I-48)', () => {
  const prompt = '{weekday}, {date}, {time}: {partOfDay}'
  const kyiv = { timeZone: 'Europe/Kyiv', language: 'en' } as const

  it.each([
    ['2026-12-02T03:00:00Z', 'Wednesday, 2 December, 05:00: morning'],
    ['2026-12-02T10:00:00Z', 'Wednesday, 2 December, 12:00: day'],
    ['2026-12-02T15:00:00Z', 'Wednesday, 2 December, 17:00: evening'],
    ['2026-12-02T20:00:00Z', 'Wednesday, 2 December, 22:00: night']
  ])('fills an English bot at %s as %s', (at, expected) => {
    expect(fillPrompt(prompt, new Date(at), kyiv)).toBe(expected)
  })

  it('fills the same moment in Ukrainian for a Ukrainian bot', () => {
    expect(fillPrompt(prompt, new Date('2026-12-02T15:00:00Z'), { ...kyiv, language: 'uk' })).toBe(
      'Середа, 2 грудня, 17:00: вечір'
    )
  })
})

describe('the prompt in French, German and Polish (task 26.6)', () => {
  const prompt = '{weekday}, {date}, {time}: {partOfDay}'

  it.each([
    ['fr', '2026-12-26T04:00:00Z', 'Samedi, 26 décembre, 06:00: matin'],
    ['fr', '2026-12-26T12:00:00Z', 'Samedi, 26 décembre, 14:00: journée'],
    ['fr', '2026-12-26T17:00:00Z', 'Samedi, 26 décembre, 19:00: soir'],
    ['fr', '2026-12-26T22:00:00Z', 'Dimanche, 27 décembre, 00:00: nuit'],
    ['de', '2026-12-26T04:00:00Z', 'Samstag, 26. Dezember, 06:00: Morgen'],
    ['de', '2026-12-26T12:00:00Z', 'Samstag, 26. Dezember, 14:00: Tag'],
    ['de', '2026-12-26T17:00:00Z', 'Samstag, 26. Dezember, 19:00: Abend'],
    ['pl', '2026-12-26T04:00:00Z', 'Sobota, 26 grudnia, 06:00: ranek'],
    ['pl', '2026-12-26T12:00:00Z', 'Sobota, 26 grudnia, 14:00: dzień'],
    ['pl', '2026-12-26T17:00:00Z', 'Sobota, 26 grudnia, 19:00: wieczór']
  ] as const)('fills the date, the weekday and the part of the day in %s at %s', (language, at, filled) => {
    expect(fillPrompt(prompt, new Date(at), { timeZone: 'Europe/Kyiv', language })).toBe(filled)
  })
})
