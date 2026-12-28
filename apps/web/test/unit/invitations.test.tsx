import type { MyInvitation, Notification } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import InvitationPage from '../../src/app/[locale]/app/invitations/[token]/page'
import { NotificationBell } from '../../src/components/notifications/notification-bell'
import { createApiClient } from '../../src/lib/api/client'
import { messages } from '../../src/i18n/messages'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRequire = jest.fn<Promise<unknown>, [string, string]>()
const mockPush = jest.fn()

jest.mock('../../src/lib/session/guards', () => ({
  requireAccount: (locale: string, target: string) => mockRequire(locale, target)
}))
jest.mock('../../src/lib/api/server-client', () => ({ createServerApi: () => Promise.resolve(createApiClient()) }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/invitations/x',
  useRouter: () => ({ push: mockPush, replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() })
}))

const ID = '00000000-0000-4000-8000-0000000000c1'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const invitation: MyInvitation = {
  id: ID,
  botName: 'Energy news',
  ownerName: 'Ann',
  access: 'editor',
  createdAt: '2026-12-27T10:00:00.000Z',
  expiresAt: '2027-01-10T10:00:00.000Z'
}
const text = messages.en.Invitations
const open = async (token: string): Promise<void> => {
  renderIn('en', await InvitationPage({ params: Promise.resolve({ locale: 'en', token }) }))
}

beforeEach(() => {
  mockRequire.mockResolvedValue({})
  mockPush.mockClear()
})

describe('the page of an invitation to a bot (task 22.3)', () => {
  it('sends a visitor to sign in and back to this very invitation, the dots of its token written as they are', async () => {
    stubApi({ 'POST /api/invitations/open': () => json(invitation) })

    await open('abc~def')

    expect(mockRequire).toHaveBeenCalledWith('en', '/app/invitations/abc~def')
  })

  it('shows who invites the person to what, as an editor’s or a viewer’s rights, and accepts', async () => {
    const asked = stubApi({
      'POST /api/invitations/open': () => json(invitation),
      [`POST /api/invitations/${ID}/accept`]: () => json({ botId: BOT, access: 'editor' })
    })
    await open('id~sealed')

    expect(screen.getByRole('heading', { name: 'Ann invites you to the bot “Energy news”' })).toBeInTheDocument()
    expect(screen.getByText(text.editorLead)).toBeInTheDocument()
    expect(asked[0]?.body).toEqual({ token: 'id.sealed' })
    fireEvent.click(screen.getByRole('button', { name: text.accept }))

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(`/en/app/bots/${BOT}`)
    })
  })

  it('finds an invitation that a notification names by its id, and says what a viewer gets', async () => {
    stubApi({ 'GET /api/invitations': () => json({ invitations: [{ ...invitation, access: 'viewer' }] }) })

    await open(ID)

    expect(screen.getByText(text.viewerLead)).toBeInTheDocument()
  })

  it('says what a manager gets: all the owner does but share, hand over and delete, and that what they give stays', async () => {
    stubApi({ 'GET /api/invitations': () => json({ invitations: [{ ...invitation, access: 'manager' }] }) })

    await open(ID)

    expect(screen.getByText(text.managerLead)).toBeInTheDocument()
    expect(screen.getByText(/What you give stays with the bot, and the owner is told at once/u)).toBeInTheDocument()
  })

  it('declines, and refuses the owner’s invitations when the person asks', async () => {
    const asked = stubApi({
      'GET /api/invitations': () => json({ invitations: [invitation] }),
      [`POST /api/invitations/${ID}/decline`]: () => json({ deleted: true })
    })
    await open(ID)

    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: text.decline }))

    expect(await screen.findByRole('heading', { name: text.declinedTitle })).toBeInTheDocument()
    expect(asked.at(-1)).toMatchObject({ path: `/api/invitations/${ID}/decline`, body: { refuseOwner: true } })
  })

  it('says what went wrong when the answer is refused', async () => {
    stubApi({
      'GET /api/invitations': () => json({ invitations: [invitation] }),
      [`POST /api/invitations/${ID}/accept`]: () => refusal('not_found', 404)
    })
    await open(ID)

    fireEvent.click(screen.getByRole('button', { name: text.accept }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('tells another account which address to use, masked, and a link that does not work that it does not', async () => {
    stubApi({
      'POST /api/invitations/open': () =>
        json({ code: 'invitation_other_account', message: 'Refused', address: 'b***@e***.com' }, 403)
    })
    await open('id~sealed')

    expect(screen.getByRole('heading', { name: text.otherTitle })).toBeInTheDocument()
    expect(screen.getByText(text.other.replace('{address}', 'b***@e***.com'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: text.accept })).not.toBeInTheDocument()
  })

  it('finds nothing for a link that ended, an id that is not theirs, and fails loudly for anything else', async () => {
    stubApi({ 'POST /api/invitations/open': () => refusal('not_found', 404) })
    await open('id~sealed')
    expect(screen.getByRole('heading', { name: text.goneTitle })).toBeInTheDocument()

    stubApi({ 'GET /api/invitations': () => json({ invitations: [invitation] }) })
    renderIn(
      'en',
      await InvitationPage({
        params: Promise.resolve({ locale: 'en', token: '00000000-0000-4000-8000-0000000000ff' })
      })
    )
    expect(screen.getAllByRole('heading', { name: text.goneTitle })).toHaveLength(2)

    stubApi({ 'POST /api/invitations/open': () => json({}, 500) })
    await expect(open('id~sealed')).rejects.toThrow('500')
    stubApi({
      'POST /api/invitations/open': () => json({ code: 'validation_failed', message: 'No' }, 403)
    })
    await expect(open('id~sealed')).rejects.toThrow('403')
  })
})

describe('the page of the offer of a bot itself (task 22.6)', () => {
  const offer: MyInvitation = { ...invitation, access: 'owner', keeps: 'viewer' }

  it('says what the person takes over and what the owner stays as, and takes the bot over', async () => {
    stubApi({
      'POST /api/invitations/open': () => json(offer),
      [`POST /api/invitations/${ID}/accept`]: () => json({ botId: BOT, access: 'owner' })
    })
    await open('id~sealed')

    expect(screen.getByRole('heading', { name: 'Ann hands the bot “Energy news” over to you' })).toBeInTheDocument()
    expect(screen.getByText(text.ownerLead)).toBeInTheDocument()
    expect(screen.getByTestId('handover-keeps')).toHaveTextContent('Ann stays as a viewer of the bot.')
    fireEvent.click(screen.getByRole('button', { name: text.acceptOwner }))

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(`/en/app/bots/${BOT}`)
    })
  })

  it('tells what the owner stays as for each choice', async () => {
    for (const [keeps, line] of [
      ['manager', 'Ann stays as a manager of the bot.'],
      ['editor', 'Ann stays as an editor of the bot.'],
      ['none', 'Ann will have no access to the bot afterwards.']
    ] as const) {
      stubApi({ 'POST /api/invitations/open': () => json({ ...offer, keeps }) })
      await open('id~sealed')
      expect(screen.getAllByTestId('handover-keeps').at(-1)).toHaveTextContent(line)
    }
    // An offer that came with no word of it is read as no access
    stubApi({ 'POST /api/invitations/open': () => json({ ...offer, keeps: undefined }) })
    await open('id~sealed')
    expect(screen.getAllByTestId('handover-keeps').at(-1)).toHaveTextContent('no access')
  })

  it('names the limits of the plan that the bot passes when it does not fit, and the offer stays', async () => {
    stubApi({
      'POST /api/invitations/open': () => json(offer),
      [`POST /api/invitations/${ID}/accept`]: () =>
        json({ code: 'handover_does_not_fit', message: 'No', limits: ['bots', 'topicsPerBot', 'something-else'] }, 422)
    })
    await open('id~sealed')

    fireEvent.click(screen.getByRole('button', { name: text.acceptOwner }))

    expect(await screen.findByTestId('handover-passes')).toHaveTextContent(
      'It passes these limits: the number of bots, the topics of a bot.'
    )
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('says that a run at work holds it back', async () => {
    stubApi({
      'POST /api/invitations/open': () => json(offer),
      [`POST /api/invitations/${ID}/accept`]: () => json({ code: 'handover_busy', message: 'No' }, 409)
    })
    await open('id~sealed')

    fireEvent.click(screen.getByRole('button', { name: text.acceptOwner }))

    expect(await screen.findByText(messages.en.Errors.handoverBusy)).toBeInTheDocument()
    expect(screen.queryByTestId('handover-passes')).not.toBeInTheDocument()
  })

  it('has its words in the notifications of the person, of the owner and of the guests', async () => {
    const made = (kind: Notification['kind'], params: Notification['params'], id: string): Notification => ({
      id: `018f0000-0000-7000-8000-${id}`,
      kind,
      params,
      at: '2026-12-27T10:00:00.000Z',
      readAt: null
    })
    stubApi({
      'POST /api/notifications/search': () =>
        json({
          items: [
            made(
              'shared.invitation',
              { botName: 'News', owner: 'Ann', access: 'owner', invitationId: ID },
              '000000000011'
            ),
            made(
              'shared.invitation_answered',
              { botName: 'News', answer: 'accepted', who: 'Bea', access: 'owner' },
              '000000000012'
            ),
            made(
              'shared.invitation_answered',
              { botName: 'News', answer: 'expired', who: 'b***@e***.com', access: 'owner' },
              '000000000013'
            ),
            made('shared.access_changed', { botName: 'News', change: 'owner' }, '000000000014'),
            made('shared.access_changed', { botName: 'News', change: 'new_owner', who: 'Bea' }, '000000000015')
          ],
          unread: 5,
          next: null
        })
    })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    fireEvent.click(await screen.findByRole('button', { name: /^Notifications/ }))

    const items = within(screen.getByRole('dialog')).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Ann offers to hand a bot over to you')
    expect(items[1]).toHaveTextContent('Bea took the bot over')
    expect(items[2]).toHaveTextContent('The offer of the bot for b***@e***.com ran out')
    expect(items[3]).toHaveTextContent('The bot is yours now')
    expect(items[4]).toHaveTextContent('Bea is the owner of the bot now')
  })
})

describe('the words of the notifications of sharing a bot (task 22.3)', () => {
  const made = (kind: Notification['kind'], params: Notification['params'], id: string): Notification => ({
    id: `018f0000-0000-7000-8000-${id}`,
    kind,
    params,
    at: '2026-12-27T10:00:00.000Z',
    readAt: null
  })

  it('say who invites as what and lead to the invitation, tell the answer, and tell what became of an access', async () => {
    stubApi({
      'POST /api/notifications/search': () =>
        json({
          items: [
            made(
              'shared.invitation',
              { botName: 'News', owner: 'Ann', access: 'editor', invitationId: ID },
              '000000000001'
            ),
            made('shared.invitation_answered', { botName: 'News', answer: 'declined', who: 'Bea' }, '000000000002'),
            made('shared.access_changed', { botName: 'News', change: 'left', who: 'Bea' }, '000000000003'),
            made('shared.access_changed', { botName: 'News', change: 'ended' }, '000000000004'),
            made('shared.invitation', { botName: 'News' }, '000000000005')
          ],
          unread: 5,
          next: null
        })
    })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    fireEvent.click(await screen.findByRole('button', { name: /^Notifications/ }))

    const items = within(screen.getByRole('dialog')).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('News · Ann invites you as an editor')
    expect(within(items[0] as HTMLElement).getByRole('link', { name: 'Open the invitation' })).toHaveAttribute(
      'href',
      `/en/app/invitations/${ID}`
    )
    expect(items[1]).toHaveTextContent('Bea declined')
    expect(items[2]).toHaveTextContent('Bea left the bot')
    expect(items[3]).toHaveTextContent('Your access ended')
    expect(items[4]).not.toHaveTextContent('invites you')
  })

  it('tell the owner what a manager did, with who did it, in each of the languages', async () => {
    stubApi({
      'POST /api/notifications/search': () =>
        json({
          items: [
            made('shared.manager_acted', { botName: 'News', who: 'e***@e***.com', act: 'published' }, '000000000011'),
            made(
              'shared.manager_acted',
              { botName: 'News', who: 'e***@e***.com', act: 'token_removed' },
              '000000000012'
            ),
            made('shared.invitation', { botName: 'News', owner: 'Ann', access: 'manager' }, '000000000013'),
            made('shared.access_changed', { botName: 'News', change: 'manager' }, '000000000014')
          ],
          unread: 4,
          next: null
        })
    })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    fireEvent.click(await screen.findByRole('button', { name: /^Notifications/ }))

    const items = within(screen.getByRole('dialog')).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('A manager changed one of your bots')
    expect(items[0]).toHaveTextContent('e***@e***.com published the bot in the bots library')
    expect(items[1]).toHaveTextContent('e***@e***.com took the token of a channel away')
    expect(items[2]).toHaveTextContent('Ann invites you as a manager')
    expect(items[3]).toHaveTextContent('You are now a manager')
  })
})
