import { WEEKDAY } from '@quaerentor/contracts'
import { inWeekOrder, weekdayList, weekdayName } from '../../src/lib/bots/weekdays'

describe('the names of the days of the week (I-221)', () => {
  it.each([
    ['en', 'Monday', 'Sunday'],
    ['uk', 'понеділок', 'неділя'],
    ['ru', 'понедельник', 'воскресенье'],
    ['fr', 'lundi', 'dimanche'],
    ['de', 'Montag', 'Sonntag'],
    ['pl', 'poniedziałek', 'niedziela']
  ])('names the first and the last day in %s', (locale, first, last) => {
    expect(weekdayName(locale, WEEKDAY.Monday)).toBe(first)
    expect(weekdayName(locale, WEEKDAY.Sunday)).toBe(last)
  })

  it('puts the days in the order of the week, whatever order they were stored in', () => {
    expect(inWeekOrder(['fri', 'mon', 'wed'])).toEqual(['mon', 'wed', 'fri'])
    expect(weekdayList('en', ['sun', 'tue', 'mon'])).toBe('Monday, Tuesday, and Sunday')
  })

  it('reads as a list of the language', () => {
    expect(weekdayList('uk', ['mon', 'fri'])).toBe('понеділок і пʼятниця')
    expect(weekdayList('fr', ['wed'])).toBe('mercredi')
  })
})
