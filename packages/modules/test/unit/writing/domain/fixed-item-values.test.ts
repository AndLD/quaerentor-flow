import { FieldType, type FieldSettings } from '../../../../src/writing/domain/fixed-item.js'
import {
  badVariablesOf,
  checkedValue,
  fieldNamesOf,
  filledText,
  isDateFormat,
  pathStepsOf,
  valueAtPath,
  withRequestVariables,
  withVariables
} from '../../../../src/writing/domain/fixed-item-values.js'
import { HighlightKind } from '../../../../src/writing/domain/post-writing.js'

// 22:30 UTC on 4 December is already 5 December in Kyiv (UTC+2)
const LATE_EVENING = new Date('2026-12-04T22:30:00Z')

const numberField = (settings: Partial<Extract<FieldSettings, { type: 'number' }>> = {}): FieldSettings => ({
  name: 'USD',
  type: FieldType.Number,
  decimalComma: false,
  ...settings
})

describe('the variables of a fixed item', () => {
  it('replace each date by its format, on the post’s date in Kyiv time', () => {
    expect(withVariables('exchange?date={date:yyyyMMdd}&json', LATE_EVENING, 'Europe/Kyiv')).toBe(
      'exchange?date=20261205&json'
    )
    expect(withVariables('{date:dd.MM.yyyy} {date:yy}', LATE_EVENING, 'Europe/Kyiv')).toBe('05.12.2026 26')
  })

  it('pass each value through the escaping of an address', () => {
    expect(withVariables('?d={date:dd MM}', LATE_EVENING, 'Europe/Kyiv', encodeURIComponent)).toBe('?d=05%2012')
  })

  it('name the variables that are not a date with a format', () => {
    expect(badVariablesOf('a {date:yyyy} b {time} c {date:hh} {date:}')).toEqual(['{time}', '{date:hh}', '{date:}'])
    expect(badVariablesOf('https://example.com/{date:dd.MM.yyyy}')).toEqual([])
    expect(isDateFormat('MM/dd')).toBe(true)
    expect(isDateFormat('hh:mm')).toBe(false)
  })
})

describe('the JSON path of a field', () => {
  const answer = { data: [{ rate: 45.2134, 'the name': 'долар' }], empty: null }

  it('reads members, elements and quoted names', () => {
    expect(valueAtPath(answer, '$.data[0].rate')).toBe(45.2134)
    expect(valueAtPath(answer, "$.data[0]['the name']")).toBe('долар')
    expect(valueAtPath(answer, '$["data"][0]["rate"]')).toBe(45.2134)
    expect(valueAtPath([{ rate: 1 }], '$[0].rate')).toBe(1)
    expect(valueAtPath(answer, '$')).toBe(answer)
  })

  it('leads nowhere for a missing member or element, or one of a value of another kind', () => {
    expect(valueAtPath([], '$[0].rate')).toBeUndefined()
    expect(valueAtPath(answer, '$.data[3]')).toBeUndefined()
    expect(valueAtPath(answer, '$.empty.rate')).toBeUndefined()
    expect(valueAtPath(answer, '$[0]')).toBeUndefined()
    expect(valueAtPath(answer, '$.data.rate')).toBeUndefined()
    expect(valueAtPath({}, '$.toString')).toBeUndefined()
  })

  it('is refused outside its subset', () => {
    expect(pathStepsOf('data[0]')).toBeUndefined()
    expect(pathStepsOf('$..rate')).toBeUndefined()
    expect(pathStepsOf('$[?(@.cc=="USD")]')).toBeUndefined()
    expect(valueAtPath(answer, '$.data[*]')).toBeUndefined()
    expect(pathStepsOf('$[0].rate')).toEqual([{ index: 0 }, { member: 'rate' }])
  })
})

describe('the check and the format of a value', () => {
  it('writes a number with its decimals and a decimal comma', () => {
    expect(checkedValue(45.2134, numberField({ decimals: 2, decimalComma: true }))).toEqual({ text: '45,21' })
    expect(checkedValue(45.2, numberField())).toEqual({ text: '45.2' })
    expect(checkedValue('49,1', numberField({ decimals: 2 }))).toEqual({ text: '49.10' })
    expect(checkedValue(' 12 ', numberField())).toEqual({ text: '12' })
  })

  it('refuses a number out of its range, or a value that is no number', () => {
    expect(checkedValue(5, numberField({ min: 10, max: 1000 }))).toEqual({ problem: '5 is out of its range 10–1000' })
    expect(checkedValue(1001, numberField({ max: 1000 }))).toEqual({ problem: '1001 is out of its range …–1000' })
    expect(checkedValue('45 грн', numberField())).toEqual({ problem: '"45 грн" is not a number' })
    expect(checkedValue(null, numberField())).toEqual({ problem: 'null is not a number' })
    expect(checkedValue(undefined, numberField())).toEqual({ problem: 'nothing is not a number' })
  })

  it('takes a text within its length', () => {
    const field: FieldSettings = { name: 'note', type: FieldType.Text, maxLength: 5 }
    expect(checkedValue(' ясно ', field)).toEqual({ text: 'ясно' })
    expect(checkedValue('хмарно', field)).toEqual({ problem: 'the text has 6 characters, more than 5' })
    expect(checkedValue('   ', field)).toEqual({ problem: '"   " is not a text' })
    expect(checkedValue(7, { name: 'note', type: FieldType.Text })).toEqual({ problem: '7 is not a text' })
  })

  it('writes a date that exists by its format', () => {
    const field: FieldSettings = { name: 'day', type: FieldType.Date, format: 'dd.MM' }
    expect(checkedValue('2026-12-05', field)).toEqual({ text: '05.12' })
    expect(checkedValue('2026-12-05T10:00:00+02:00', field)).toEqual({ text: '05.12' })
    expect(checkedValue('05.12.2026', { ...field, format: 'yyyy-MM-dd' })).toEqual({ text: '2026-12-05' })
    expect(checkedValue('2026-02-30', field)).toEqual({ problem: '"2026-02-30" is not a date' })
    expect(checkedValue('5 грудня', field)).toEqual({ problem: '"5 грудня" is not a date' })
    expect(checkedValue(20261205, field)).toEqual({ problem: '20261205 is not a date' })
  })
})

describe('the text of a fixed item', () => {
  it('names its fields in order', () => {
    expect(fieldNamesOf('долар — {USD} грн, євро — {EUR} грн')).toEqual(['USD', 'EUR'])
  })

  it('is filled with the values, the highlighted ones as their own pieces', () => {
    const values = new Map([
      ['USD', { text: '45,21', highlight: HighlightKind.Number }],
      ['EUR', { text: '49,11' }]
    ])
    expect(filledText('{USD} грн, євро — {EUR} грн', values)).toEqual([
      { text: '45,21', kind: HighlightKind.Number },
      { text: ' грн, євро — ' },
      { text: '49,11' },
      { text: ' грн' }
    ])
  })
})

describe('the variables of a fixed item in the time zone of the bot', () => {
  const NEW_YORK = 'America/New_York'

  it('write the date of the bot’s day, a day behind Kyiv while its evening is Kyiv’s night', () => {
    const at = new Date('2026-12-02T03:30:00Z')

    expect(withVariables('{date:yyyyMMdd}', at, NEW_YORK)).toBe('20261201')
    expect(withVariables('{date:yyyyMMdd}', at, 'Europe/Kyiv')).toBe('20261202')
  })

  it('change the day at midnight of the bot over the change to summer time', () => {
    // Midnight of the 14th of March 2027 in New York is 05:00 UTC, before the clocks move at 07:00 UTC
    expect(withVariables('{date:dd.MM}', new Date('2027-03-14T04:59:00Z'), NEW_YORK)).toBe('13.03')
    expect(withVariables('{date:dd.MM}', new Date('2027-03-14T05:00:00Z'), NEW_YORK)).toBe('14.03')
    // Midnight of the 15th is 04:00 UTC, after they moved
    expect(withVariables('{date:dd.MM}', new Date('2027-03-15T03:59:00Z'), NEW_YORK)).toBe('14.03')
    expect(withVariables('{date:dd.MM}', new Date('2027-03-15T04:00:00Z'), NEW_YORK)).toBe('15.03')
  })

  it('change the day at midnight of the bot over the change back from summer time', () => {
    // Midnight of the 1st of November 2026 in New York is 04:00 UTC, midnight of the 2nd is 05:00 UTC, after the clocks moved back
    expect(withVariables('{date:dd.MM}', new Date('2026-11-01T03:59:00Z'), NEW_YORK)).toBe('31.10')
    expect(withVariables('{date:dd.MM}', new Date('2026-11-01T04:00:00Z'), NEW_YORK)).toBe('01.11')
    expect(withVariables('{date:dd.MM}', new Date('2026-11-02T04:59:00Z'), NEW_YORK)).toBe('01.11')
    expect(withVariables('{date:dd.MM}', new Date('2026-11-02T05:00:00Z'), NEW_YORK)).toBe('02.11')
  })
})

describe('the variables of a data request (I-196)', () => {
  it('replace dates and secrets in one pass, encode both as asked, and leave a name with no value as written', () => {
    const text = 'a/{secret:KEY}/{date:yyyyMMdd}/{secret:NONE}/{date:dd}'
    const secrets = { KEY: 'k y&{secret:OTHER}', OTHER: 'x' }
    expect(withRequestVariables(text, LATE_EVENING, 'Europe/Kyiv', secrets)).toBe(
      'a/k y&{secret:OTHER}/20261205/{secret:NONE}/05'
    )
    expect(withRequestVariables(text, LATE_EVENING, 'Europe/Kyiv', secrets, encodeURIComponent)).toBe(
      'a/k%20y%26%7Bsecret%3AOTHER%7D/20261205/{secret:NONE}/05'
    )
  })
})
