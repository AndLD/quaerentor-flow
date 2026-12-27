import {
  API_ERROR_CODE,
  type AdminGuest,
  type AdminSharedBot,
  VERSION_GUEST,
  VERSION_MAKER
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { GuestRows } from '../../src/components/bots/sharing/guest-rows'
import { BotGuestsCard, SharedBotsCard } from '../../src/components/admin/guests-cards'
import { SharedBotNotices } from '../../src/components/notifications/shared-bot-notices'
import { VersionMaker } from '../../src/components/bots/versions/version-maker'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRefresh = jest.fn()

jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/bots',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: mockRefresh, prefetch: jest.fn() })
}))

// Task 22.5: the admin's cards of the guests, the editor's switch of the notices, and who made a version.

const BOT = '00000000-0000-4000-8000-0000000000b1'
const USER = '00000000-0000-4000-8000-0000000000a1'
const guest = (rest: Partial<AdminGuest> = {}): AdminGuest => ({
  userId: USER,
  name: 'Eddie',
  email: 'eddie@example.com',
  access: 'editor',
  since: '2026-12-27T10:00:00.000Z',
  resting: false,
  ...rest
})
const shared = (rest: Partial<AdminSharedBot> = {}): AdminSharedBot => ({
  botId: BOT,
  botName: 'News',
  ownerId: '00000000-0000-4000-8000-0000000000c1',
  ownerName: null,
  ownerEmail: 'ann@example.com',
  access: 'viewer',
  since: '2026-12-27T10:00:00.000Z',
  resting: true,
  ...rest
})

describe('the guests of a bot in the admin area', () => {
  it('lists them with the access and whether it rests, and ends one for an admin who may', async () => {
    const asked = stubApi({ [`DELETE /api/admin/bots/${BOT}/guests/${USER}`]: () => json({ ended: true }) })
    renderIn(
      'en',
      <BotGuestsCard
        botId={BOT}
        guests={[guest(), guest({ userId: BOT, name: null, email: null, access: 'viewer', resting: true })]}
        canManage
      />
    )

    expect(screen.getByRole('link', { name: 'Eddie · eddie@example.com' })).toBeInTheDocument()
    expect(screen.getByText('Viewer · resting')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'End the access of Eddie · eddie@example.com' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ method: 'DELETE', path: `/api/admin/bots/${BOT}/guests/${USER}` })
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalled()
    })
  })

  it('has no button for an admin who may only look, and says so when there is nobody', () => {
    renderIn('uk', <BotGuestsCard botId={BOT} guests={[guest()]} canManage={false} />)
    expect(screen.queryByRole('button')).toBeNull()

    renderIn('en', <BotGuestsCard botId={BOT} guests={[]} canManage />)
    expect(screen.getByText('The bot is shared with nobody.')).toBeInTheDocument()
  })

  it('tells what the API refused when an access cannot be ended', async () => {
    stubApi({ [`DELETE /api/admin/bots/${BOT}/guests/${USER}`]: () => refusal(API_ERROR_CODE.NotFound, 404) })
    renderIn('en', <BotGuestsCard botId={BOT} guests={[guest()]} canManage />)

    fireEvent.click(screen.getByRole('button', { name: /End the access/ }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('the bots shared with a user in the admin area', () => {
  it('lists each with its owner and the access, and ends one', async () => {
    const asked = stubApi({ [`DELETE /api/admin/bots/${BOT}/guests/${USER}`]: () => json({ ended: true }) })
    renderIn('en', <SharedBotsCard userId={USER} bots={[shared()]} canManage />)

    expect(screen.getByRole('link', { name: 'News' })).toHaveAttribute('href', `/en/admin/bots/${BOT}`)
    expect(screen.getByText('Owner: ann@example.com')).toBeInTheDocument()
    expect(screen.getByText('Viewer · resting')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'End the access of News' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
  })

  it('says that nothing is shared, and shows no button to one who may not end', () => {
    renderIn('en', <SharedBotsCard userId={USER} bots={[]} canManage={false} />)
    expect(screen.getByText('No bot is shared with this user.')).toBeInTheDocument()

    renderIn(
      'en',
      <SharedBotsCard
        userId={USER}
        bots={[shared({ ownerEmail: null, access: 'editor', resting: false })]}
        canManage={false}
      />
    )
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('the switch of the notices of a shared bot', () => {
  it('shows nothing for a user who is an editor of none', () => {
    const { container } = renderIn('en', <SharedBotNotices bots={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('is off at first, switches on and keeps what the API answers, and tells a refusal', async () => {
    const asked = stubApi({
      [`PUT /api/notifications/shared-bots/${BOT}`]: () => json({ botId: BOT, botName: 'News', trouble: true })
    })
    renderIn('en', <SharedBotNotices bots={[{ botId: BOT, botName: 'News', trouble: false }]} />)
    const box = screen.getByRole('checkbox', { name: 'Tell me what goes wrong with News' })
    expect(box).not.toBeChecked()

    fireEvent.click(box)

    await waitFor(() => {
      expect(box).toBeChecked()
    })
    expect(asked[0]).toMatchObject({ method: 'PUT', body: { trouble: true } })
  })

  it('tells what the API refused', async () => {
    stubApi({ [`PUT /api/notifications/shared-bots/${BOT}`]: () => refusal(API_ERROR_CODE.NotFound, 404) })
    renderIn('uk', <SharedBotNotices bots={[{ botId: BOT, botName: 'News', trouble: false }]} />)

    fireEvent.click(screen.getByRole('checkbox'))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('who made a version', () => {
  it.each([
    [VERSION_MAKER.User, VERSION_GUEST.Guest, 'Made by a guest of the bot'],
    [VERSION_MAKER.User, VERSION_GUEST.Former, 'Made by a former guest of the bot'],
    [VERSION_MAKER.User, null, 'Made by you'],
    // A guest is told of a version of a user alone: an admin's or the service's keep their words
    [VERSION_MAKER.Service, VERSION_GUEST.Guest, 'Made automatically']
  ] as const)('says %s by %s as "%s"', (maker, byGuest, text) => {
    renderIn('en', <VersionMaker maker={maker} byGuest={byGuest} />)

    expect(screen.getByText(text)).toBeInTheDocument()
  })
})

describe('the guests in the window of the owner', () => {
  it('says of a guest whose access rests that it does not work now, and of the others nothing', () => {
    renderIn(
      'en',
      <GuestRows
        botId={BOT}
        guests={[
          { userId: USER, label: 'Bea', access: 'viewer', since: '2026-12-27T10:00:00.000Z', resting: true },
          { userId: BOT, label: 'Cal', access: 'editor', since: '2026-12-27T10:00:00.000Z', resting: false }
        ]}
        onChanged={jest.fn()}
      />
    )

    expect(screen.getAllByText(/^Resting: your plan allows fewer people/)).toHaveLength(1)
  })
})
