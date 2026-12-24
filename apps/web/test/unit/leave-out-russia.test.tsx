import { fireEvent, screen, waitFor } from '@testing-library/react'
import { NewBotForm } from '../../src/components/bots/new-bot-form'
import { RussiaHint } from '../../src/components/bots/russia-hint'
import { RussiaCard } from '../../src/components/bots/sources/russia-card'
import { blockedSiteOf, blockedSitesOf, isFromUkraine, offersLeaveOutRussia } from '../../src/lib/bots/leave-out-russia'
import { json, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const OPTION = 'Leave out media from Russia'
const fill = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
const browserIn = (timeZone: string): jest.SpyInstance =>
  jest
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions)

afterEach(() => {
  jest.restoreAllMocks()
})

describe('where the option to leave out media from Russia is offered', () => {
  it.each([
    ['Europe/Uzhgorod', 'Europe/Berlin', true],
    ['Europe/Berlin', 'Europe/Kyiv', false],
    ['Europe/Kyiv', 'Europe/Kiev', true],
    ['Europe/Kyiv', 'Europe/Berlin', false],
    ['Europe/Kyiv', undefined, false],
    ['Asia/Tokyo', 'Europe/Kyiv', false]
  ])('tells a user of the account zone %s and the browser zone %s: %s', (account, browser, from) => {
    expect(isFromUkraine(account, browser)).toBe(from)
  })

  it('is for a bot in Russian whose user is from Ukraine, and for no other', () => {
    expect(offersLeaveOutRussia('ru', true)).toBe(true)
    expect(offersLeaveOutRussia('ru', false)).toBe(false)
    expect(offersLeaveOutRussia('uk', true)).toBe(false)
    expect(offersLeaveOutRussia('en', true)).toBe(false)
  })

  it.each([
    ['ru', 'Europe/Uzhgorod', true],
    ['ru', 'Europe/Berlin', false],
    ['uk', 'Europe/Uzhgorod', false]
  ])('shows it in the making of a bot of language %s and account zone %s: %s', (language, zone, shown) => {
    browserIn('Europe/Berlin')
    stubApi({})
    renderIn('en', <NewBotForm language={language} timeZone={zone} botLimit={1} />)

    expect(screen.queryByLabelText(OPTION) !== null).toBe(shown)
  })

  it("takes the browser's zone where the account holds the one every account starts with", () => {
    browserIn('Europe/Kiev')
    stubApi({})
    renderIn('en', <NewBotForm language="ru" timeZone="Europe/Kyiv" botLimit={1} />)

    expect(screen.getByLabelText(OPTION)).not.toBeChecked()
  })
})

describe('the making of a bot that leaves out media from Russia', () => {
  it('is off until the user turns it on, says its reason, and sends it with the blocked sites, an ending too', async () => {
    const asked = stubApi({ 'POST /api/bots': () => json({ id: BOT_ID }) })
    renderIn('en', <NewBotForm language="ru" timeZone="Europe/Uzhgorod" botLimit={1} />)
    expect(screen.getByLabelText(OPTION)).toHaveAccessibleDescription(
      'Google News in Russian also shows media from Russia. Because of the war, Ukraine blocks access to many of them. Turn this on to keep all media from Russia out of your posts.'
    )
    // The field of the blocked sites is there, closed
    expect(screen.getByText('Blocked sites (optional)').closest('details')).not.toHaveAttribute('open')

    fill('Name', 'Новости')
    fill('What should it follow?', 'Энергетика')
    fireEvent.click(screen.getByLabelText(OPTION))
    fill('Blocked sites', 'spam.example\n.su')
    fireEvent.click(screen.getByRole('button', { name: 'Create the bot' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({
      body: { configuration: { sources: { leaveOutRussia: true, blocked: ['spam.example', '.su'] } } }
    })
  })

  it('sends the option off when it was not touched, and when the bot is not in Russian', async () => {
    const asked = stubApi({ 'POST /api/bots': () => json({ id: BOT_ID }) })
    renderIn('en', <NewBotForm language="uk" timeZone="Europe/Uzhgorod" botLimit={1} />)

    fill('Name', 'News')
    fill('What should it follow?', 'Energy')
    fireEvent.click(screen.getByRole('button', { name: 'Create the bot' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ body: { configuration: { sources: { leaveOutRussia: false, blocked: [] } } } })
  })

  it('opens the blocked sites on a line that is no domain and sends nothing', () => {
    const asked = stubApi({})
    renderIn('en', <NewBotForm language="en" timeZone="Europe/Berlin" botLimit={1} />)

    fill('Name', 'News')
    fill('What should it follow?', 'Energy')
    fill('Blocked sites', 'https://x.example/path')
    fireEvent.click(screen.getByRole('button', { name: 'Create the bot' }))

    expect(screen.getByLabelText('Blocked sites')).toHaveAccessibleDescription(
      'Line 1 is neither a domain such as example.com nor an ending such as .ru.'
    )
    expect(asked).toEqual([])
  })
})

describe('the blocked sites a user types', () => {
  it('are domains and whole endings, in lower case, with a Cyrillic ending in the letters of the network', () => {
    expect(blockedSiteOf(' Spam.Example ')).toBe('spam.example')
    expect(blockedSiteOf('.РФ')).toBe('.xn--p1ai')
    expect(blockedSitesOf('a.example\n\n.ru\na.example')).toEqual({ sites: ['a.example', '.ru'] })
    expect(blockedSitesOf('a.example\nru')).toEqual({ badLine: 2 })
    expect(blockedSitesOf('')).toEqual({ sites: [] })
  })
})

describe('the hint of a bot in Russian', () => {
  it('leads to the page of sources under the rule of the option, while the option is off', () => {
    browserIn('Europe/Berlin')
    renderIn('en', <RussiaHint botId={BOT_ID} language="ru" leavesOut={false} timeZone="Europe/Uzhgorod" />)

    expect(screen.getByRole('link', { name: 'Open the page of sources' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/sources`
    )
  })

  it.each([
    ['uk', false, 'Europe/Uzhgorod'],
    ['ru', true, 'Europe/Uzhgorod'],
    ['ru', false, 'Europe/Berlin']
  ] as const)('is not shown for language %s, option on %s, zone %s', (language, leavesOut, zone) => {
    browserIn('Europe/Berlin')
    renderIn('en', <RussiaHint botId={BOT_ID} language={language} leavesOut={leavesOut} timeZone={zone} />)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('the option on the page of sources', () => {
  it('is found by everybody, whatever the language of the bot, and saves on its own', async () => {
    const asked = stubApi({ [`PUT /api/bots/${BOT_ID}`]: () => json({ ...richBot, version: 4 }) })
    renderIn('en', <RussiaCard bot={richBot} />)

    expect(screen.getByLabelText(OPTION)).not.toBeChecked()
    fireEvent.click(screen.getByLabelText(OPTION))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({
      body: {
        version: 3,
        configuration: { sources: { leaveOutRussia: true, blocked: richBot.configuration.sources.blocked } }
      }
    })
  })
})
