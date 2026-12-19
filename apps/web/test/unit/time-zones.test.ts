import { timeZoneChoices, timeZoneName } from '../../src/lib/settings/time-zones'

describe('the time zones to choose from', () => {
  it('show Kyiv by its current name, however the runtime names it', () => {
    expect(timeZoneName('Europe/Kiev')).toBe('Europe/Kyiv')
    expect(timeZoneName('Europe/London')).toBe('Europe/London')
  })

  it('are sorted, with no name twice, with UTC, and with the user’s own whether or not the runtime knows it', () => {
    const supported = ['Europe/London', 'Europe/Kiev', 'Asia/Tokyo', 'Europe/Kyiv']

    expect(timeZoneChoices(supported, 'Europe/Kyiv')).toEqual(['Asia/Tokyo', 'Europe/Kyiv', 'Europe/London', 'UTC'])
    expect(timeZoneChoices(supported, 'Europe/Kiev')).toEqual(['Asia/Tokyo', 'Europe/Kyiv', 'Europe/London', 'UTC'])
    expect(timeZoneChoices(supported, 'Mars/Olympus')).toContain('Mars/Olympus')
    expect(timeZoneChoices([], 'UTC')).toEqual(['UTC'])
  })

  it('are the same list for the same input, so that the server and the browser render one', () => {
    const supported = Intl.supportedValuesOf('timeZone')

    expect(timeZoneChoices(supported, 'Europe/Kyiv')).toEqual(timeZoneChoices([...supported], 'Europe/Kyiv'))
    expect(timeZoneChoices(supported, 'Europe/Kyiv')).toContain('Europe/Kyiv')
    expect(timeZoneChoices(supported, 'Europe/Kyiv')).not.toContain('Europe/Kiev')
  })
})
