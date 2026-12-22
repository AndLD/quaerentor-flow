import type { Bot, Run } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { renderHook } from '@testing-library/react'
import { BotFacts } from '../../src/components/bots/bot-facts'
import { RunList } from '../../src/components/bots/runs/run-list'
import type { Locale } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { useZonedTime } from '../../src/lib/time/use-zoned-time'
import { richBot } from './bot-fixture'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => ({}) }))

/** 22:30 UTC on 19 December: already the 20th in Kyiv, still the 19th in New York. */
const LATE = '2026-12-19T22:30:15.000Z'

const timeIn = (locale: Locale, timeZone: string): ReturnType<typeof useZonedTime> =>
  renderHook(() => useZonedTime(timeZone), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <NextIntlClientProvider locale={locale} messages={messages[locale]}>
        {children}
      </NextIntlClientProvider>
    )
  }).result.current

describe('the one way a time is written (I-132)', () => {
  it.each([
    ['en', 'Europe/Kyiv', 'Dec 20, 2026, 12:30 AM GMT+2', 'Dec 20, 2026, 12:30:15 AM GMT+2', 'Dec 20, 2026'],
    ['en', 'Europe/Kiev', 'Dec 20, 2026, 12:30 AM GMT+2', 'Dec 20, 2026, 12:30:15 AM GMT+2', 'Dec 20, 2026'],
    ['en', 'America/New_York', 'Dec 19, 2026, 5:30 PM GMT-5', 'Dec 19, 2026, 5:30:15 PM GMT-5', 'Dec 19, 2026'],
    ['en', 'UTC', 'Dec 19, 2026, 10:30 PM GMT+0', 'Dec 19, 2026, 10:30:15 PM GMT+0', 'Dec 19, 2026'],
    ['uk', 'Europe/Kyiv', '20 груд. 2026 р., 00:30 GMT+2', '20 груд. 2026 р., 00:30:15 GMT+2', '20 груд. 2026 р.']
  ] as const)(
    'in %s for %s: the time and its zone, to the second, and the day alone',
    (locale, zone, time, second, day) => {
      const written = timeIn(locale, zone)

      expect(written.time(LATE)).toBe(time)
      expect(written.timeToSecond(LATE)).toBe(second)
      expect(written.day(LATE)).toBe(day)
    }
  )
})

describe("a bot's runs in the cabinet, and its next run", () => {
  const run = {
    id: 'r1',
    botId: richBot.id,
    trigger: 'scheduled',
    state: 'published',
    createdAt: LATE,
    updatedAt: LATE
  } as unknown as Run

  it.each([
    ['Europe/Kyiv', 'Dec 20, 2026, 12:30 AM GMT+2'],
    ['Asia/Tokyo', 'Dec 20, 2026, 7:30 AM GMT+9']
  ])('are written in the zone of the account, %s, and name it', (zone, written) => {
    renderIn('en', <RunList botId={richBot.id} runs={[run]} timeZone={zone} />)

    expect(screen.getByRole('link', { name: written })).toBeInTheDocument()
  })

  it('tell the next run of a bot in the zone of the account, named', () => {
    const bot: Bot = { ...richBot, nextRunAt: LATE }
    renderIn('en', <BotFacts bot={bot} timeZone="Europe/Kyiv" />)

    expect(screen.getByText('Dec 20, 2026, 12:30 AM GMT+2')).toBeInTheDocument()
  })
})
