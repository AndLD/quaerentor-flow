import type { BotStanding, MyInvitation, RequestSecretStatus, SharedBot } from '@quaerentor/contracts'
import { NextIntlClientProvider } from 'next-intl'
import type { JSX } from 'react'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { GuestChannels } from '../../src/components/bots/sharing/guest-channels'
import { LeaveCard } from '../../src/components/bots/sharing/leave-card'
import { NewerSettingsNote } from '../../src/components/bots/sharing/newer-settings'
import { ReadOnlyArea } from '../../src/components/bots/sharing/read-only-area'
import { SavedBy } from '../../src/components/bots/sharing/saved-by'
import { ShareCard } from '../../src/components/bots/sharing/share-card'
import { SharedWithMe } from '../../src/components/bots/sharing/shared-with-me'
import { StandingNote } from '../../src/components/bots/sharing/standing-note'
import { SecretsCard } from '../../src/components/bots/items/secrets-card'
import { messages } from '../../src/i18n/messages'
import { BOT_ID, richBot, richConfiguration } from './bot-fixture'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockPush = jest.fn()
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/bots/x',
  useRouter: () => ({ push: mockPush, replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() })
}))

const text = messages.en.Sharing
const INVITATION = '00000000-0000-4000-8000-0000000000c1'
const GUEST = '00000000-0000-4000-8000-0000000000d1'
const LINK = 'https://flow.test/en/app/invitations/abc~def'

const standing = (access: BotStanding['access']): BotStanding => ({
  access,
  ownerName: 'Ann',
  guests: 0,
  lastSaved: null
})

beforeEach(() => {
  mockPush.mockClear()
})

describe('the note at the top of a bot that is another user’s (task 22.4)', () => {
  it('says whose it is and what a viewer may do', () => {
    renderIn('en', <StandingNote standing={standing('viewer')} />)

    expect(screen.getByTestId('standing-note')).toHaveTextContent('A bot of Ann')
    expect(screen.getByText(text.standing.viewer)).toBeInTheDocument()
  })

  it('says that an editor’s runs use the owner’s keys and plan', () => {
    renderIn('en', <StandingNote standing={standing('editor')} />)

    expect(screen.getByText(/stay with Ann, and every run counts against their plan/u)).toBeInTheDocument()
  })

  it('says that a manager manages as the owner does but may not share, hand over or delete, and that what they give stays', () => {
    renderIn('en', <StandingNote standing={standing('manager')} />)

    expect(screen.getByTestId('standing-note')).toHaveTextContent('You manage it as Ann does')
    expect(screen.getByTestId('standing-note')).toHaveTextContent('You cannot share it, hand it over or delete it')
    expect(screen.getByTestId('standing-note')).toHaveTextContent('Ann is told at once of what you do')
  })

  it('says nothing to the owner', () => {
    renderIn('en', <StandingNote standing={standing('owner')} />)

    expect(screen.queryByTestId('standing-note')).toBeNull()
  })
})

describe('who saved last (task 22.4)', () => {
  const saved = { by: 'user', label: 'b***@e***.com', mine: false, version: 3, at: '2026-12-27T10:00:00.000Z' } as const

  it('names the person by their name or masked address, and the reader as “you”', () => {
    const { unmount } = renderIn('en', <SavedBy saved={saved} timeZone="UTC" />)
    expect(screen.getByTestId('saved-by')).toHaveTextContent('saved by b***@e***.com, Dec 27, 2026, 10:00 AM GMT+0')
    unmount()

    renderIn('en', <SavedBy saved={{ ...saved, mine: true }} timeZone="UTC" />)
    expect(screen.getByTestId('saved-by')).toHaveTextContent('saved by you')
  })

  it('tells a version of the service or of an admin without a name, and none when nothing is known', () => {
    const { unmount } = renderIn('en', <SavedBy saved={{ ...saved, by: 'service', label: null }} timeZone="UTC" />)
    expect(screen.getByTestId('saved-by')).toHaveTextContent('changed by the service')
    unmount()

    const { container } = renderIn('en', <SavedBy saved={null} timeZone="UTC" />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('what is shared with the user (task 22.4)', () => {
  const invitation: MyInvitation = {
    id: INVITATION,
    botName: 'Energy',
    ownerName: 'Ann',
    access: 'editor',
    createdAt: '2026-12-27T10:00:00.000Z',
    expiresAt: '2027-01-10T10:00:00.000Z'
  }
  const bot: SharedBot = {
    id: BOT_ID,
    name: 'Energy',
    state: 'active',
    version: 2,
    updatedAt: '2026-12-27T10:00:00.000Z',
    access: 'viewer',
    ownerName: 'Ann'
  }

  it('lists the invitations to answer, which lead to their page, and the bots with their owner and the access', () => {
    renderIn('en', <SharedWithMe invitations={[invitation]} bots={[bot]} timeZone="UTC" />)

    expect(screen.getByTestId('my-invitations')).toHaveTextContent('Ann invites you to “Energy” as an editor.')
    expect(screen.getByRole('link', { name: text.withMe.answer })).toHaveAttribute(
      'href',
      `/en/app/invitations/${INVITATION}`
    )
    expect(within(screen.getByTestId('shared-bots')).getByRole('link', { name: 'Energy' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}`
    )
    expect(screen.getByText('From Ann; you are a viewer.')).toBeInTheDocument()
  })

  it('lists the offer of a bot itself apart from the invitations to a bot', () => {
    renderIn(
      'en',
      <SharedWithMe invitations={[{ ...invitation, access: 'owner', keeps: 'none' }]} bots={[]} timeZone="UTC" />
    )

    expect(screen.getByTestId('my-invitations')).toHaveTextContent('Ann offers to hand the bot “Energy” over to you.')
  })

  it('shows nothing while nobody shared anything', () => {
    const { container } = renderIn('en', <SharedWithMe invitations={[]} bots={[]} timeZone="UTC" />)

    expect(container).toBeEmptyDOMElement()
  })
})

describe('the settings that a viewer reads (task 22.4)', () => {
  it('shows fields that cannot be changed, and no button but those that open a part', async () => {
    renderIn(
      'en',
      <ReadOnlyArea>
        <input aria-label="name" defaultValue="Energy" />
        <textarea aria-label="about" defaultValue="News" />
        <button type="submit">Save</button>
        <button type="button">Add a topic</button>
        <button type="button" aria-expanded="false">
          Open
        </button>
        <button type="button" role="checkbox" aria-checked="false" aria-label="Private" />
        <span>A text</span>
      </ReadOnlyArea>
    )

    await waitFor(() => {
      expect(screen.getByLabelText('name')).toBeDisabled()
    })
    expect(screen.getByLabelText('about')).toBeDisabled()
    expect(document.querySelector('[data-readonly-area]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Open' })).toBeEnabled()
    // A checkbox stays to be read, and cannot be pressed by its label either
    expect(screen.getByRole('checkbox', { name: 'Private' })).toBeDisabled()
    expect(screen.getByText('A text')).toBeInTheDocument()
  })

  it('locks a field that a part brings when it opens', async () => {
    const { rerender } = renderIn(
      'en',
      <ReadOnlyArea>
        <p>Nothing yet</p>
      </ReadOnlyArea>
    )
    rerender(
      <ReadOnlyArea>
        <input aria-label="later" />
      </ReadOnlyArea>
    )

    await waitFor(() => {
      expect(screen.getByLabelText('later')).toBeDisabled()
    })
  })

  it('shows the channels of another’s bot without a form, and says whose they are', () => {
    renderIn(
      'en',
      <GuestChannels
        bot={{
          ...richBot,
          configuration: {
            ...richConfiguration,
            destinations: [
              {
                id: 'one',
                network: 'telegram',
                channel: '@energy',
                mode: 'live',
                template: richConfiguration.destinations[0]?.template as never
              }
            ]
          },
          tokens: [{ destinationId: 'one', hint: '', updatedAt: '2026-12-27T10:00:00.000Z' }]
        }}
      />
    )

    expect(screen.getByText(text.guest.channelsOwnerOnly)).toBeInTheDocument()
    expect(screen.getByTestId('guest-channels')).toHaveTextContent('@energy')
    expect(screen.getByTestId('guest-channels')).toHaveTextContent('token set')
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('the keys of the requests as a guest sees them (task 22.4)', () => {
  const saved: RequestSecretStatus = {
    name: 'API_KEY',
    hint: '',
    updatedAt: '2026-12-27T10:00:00.000Z',
    origins: ['https://api.example.com'],
    unbound: ['https://elsewhere.example.org']
  }
  const noop = (): void => undefined

  it('lists the names and the addresses each is given for, with no value to give and nothing to press', () => {
    renderIn(
      'en',
      <SecretsCard
        botId={BOT_ID}
        canGive={false}
        saved={[saved]}
        places={{ API_KEY: ['topic 1'] }}
        origins={{}}
        typed={{}}
        onType={noop}
        onSaved={noop}
        onRemoved={noop}
      />
    )

    expect(screen.getByText('Given for: https://api.example.com')).toBeInTheDocument()
    expect(screen.getByText(/not given for https:\/\/elsewhere\.example\.org/u)).toBeInTheDocument()
    expect(screen.getByTestId('keys-owner-only')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByLabelText(/value/iu)).toBeNull()
  })

  it('asks the owner to confirm an address that a key was not given for before it is sent there', async () => {
    const asked = stubApi({
      [`PUT /api/bots/${BOT_ID}/request-secrets/API_KEY`]: () =>
        json({ ...saved, hint: '…1234', origins: [...saved.origins, ...saved.unbound], unbound: [] })
    })
    renderIn(
      'en',
      <SecretsCard
        botId={BOT_ID}
        saved={[{ ...saved, hint: '…1234' }]}
        places={{ API_KEY: ['topic 1'] }}
        origins={{ API_KEY: ['https://api.example.com', 'https://elsewhere.example.org'] }}
        typed={{ API_KEY: 'sk-new' }}
        onType={noop}
        onSaved={noop}
        onRemoved={noop}
      />
    )
    const save = screen.getByRole('button', { name: messages.en.Bots.items.secretSave })

    expect(save).toBeDisabled()
    fireEvent.click(screen.getByTestId('confirm-origins'))
    expect(save).toBeEnabled()
    fireEvent.click(save)

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({
      value: 'sk-new',
      origins: ['https://api.example.com', 'https://elsewhere.example.org']
    })
  })
})

describe('the confirmation of a new address of a key (task 22.4)', () => {
  const noop = (): void => undefined
  const saved: RequestSecretStatus = {
    name: 'API_KEY',
    hint: '…1234',
    updatedAt: '2026-12-27T10:00:00.000Z',
    origins: ['https://api.example.com'],
    unbound: []
  }
  const card = (origins: readonly string[]): JSX.Element => (
    <SecretsCard
      botId={BOT_ID}
      saved={[saved]}
      places={{ API_KEY: ['topic 1'] }}
      origins={{ API_KEY: origins }}
      typed={{ API_KEY: 'sk-new' }}
      onType={noop}
      onSaved={noop}
      onRemoved={noop}
    />
  )

  it('asks again when the addresses change after the owner ticked', () => {
    const { rerender } = renderIn('en', card(['https://api.example.com', 'https://one.example.org']))
    fireEvent.click(screen.getByTestId('confirm-origins'))
    expect(screen.getByRole('button', { name: messages.en.Bots.items.secretSave })).toBeEnabled()

    rerender(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        {card(['https://api.example.com', 'https://two.example.org'])}
      </NextIntlClientProvider>
    )

    expect(screen.getByRole('button', { name: messages.en.Bots.items.secretSave })).toBeDisabled()
  })

  it('does not take a name that has its own row as a new key, where nothing is confirmed', async () => {
    const asked = stubApi({})
    renderIn('en', card(['https://api.example.com', 'https://one.example.org']))

    fireEvent.change(screen.getByLabelText(messages.en.Bots.items.secretName), { target: { value: 'API_KEY' } })
    fireEvent.change(document.querySelector('input[name="secret-new-value"]') as HTMLElement, {
      target: { value: 'sk-other' }
    })
    fireEvent.click(screen.getByRole('button', { name: messages.en.Bots.items.secretAdd }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(asked).toEqual([])
  })
})

describe('a save that somebody else’s save came before (task 22.4)', () => {
  it('says who saved meanwhile, that what was written stays, and shows the newer settings beside it', () => {
    renderIn(
      'en',
      <NewerSettingsNote
        newer={{
          saved: { by: 'user', label: 'b***@e***.com', mine: false, version: 4, at: '2026-12-27T10:00:00.000Z' },
          configuration: { ...richConfiguration, description: 'Written by Bea' }
        }}
        timeZone="UTC"
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent(text.newer.refused)
    expect(screen.getByTestId('saved-by')).toHaveTextContent('b***@e***.com')
    expect(screen.getByText(text.newer.kept)).toBeInTheDocument()
    expect(screen.getByTestId('newer-settings')).toHaveTextContent('Written by Bea')
  })
})

describe('the guest’s way out (task 22.4)', () => {
  it('asks first, and leaves to the list of the bots', async () => {
    const asked = stubApi({ [`POST /api/bots/${BOT_ID}/leave`]: () => json({ deleted: true }) })
    renderIn('en', <LeaveCard botId={BOT_ID} name="Energy" owner="Ann" />)

    fireEvent.click(screen.getByRole('button', { name: text.leave.button }))
    expect(asked).toHaveLength(0)
    expect(screen.getByText('Leave “Energy”? You lose your access to it.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: text.leave.yes }))

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/en/app/bots?left=1')
    })
  })
})

describe('the window where the owner shares a bot (task 22.4)', () => {
  const read = (
    emailGoesOut: boolean,
    secrets: readonly RequestSecretStatus[] = []
  ): Record<string, () => Response> => ({
    [`GET /api/bots/${BOT_ID}/guests`]: () =>
      json({
        guests: [
          { userId: GUEST, label: 'b***@e***.com', access: 'viewer', since: '2026-12-27T10:00:00.000Z', resting: false }
        ]
      }),
    [`GET /api/bots/${BOT_ID}/invitations`]: () =>
      json({
        emailGoesOut,
        invitations: [
          {
            id: INVITATION,
            email: 'cal@example.com',
            access: 'editor',
            createdAt: '2026-12-27T10:00:00.000Z',
            expiresAt: '2027-01-10T10:00:00.000Z'
          }
        ]
      }),
    [`GET /api/bots/${BOT_ID}/request-secrets`]: () => json({ secrets })
  })
  const open = async (): Promise<void> => {
    renderIn('en', <ShareCard botId={BOT_ID} name="Energy" guests={1} />)
    expect(screen.getByTestId('guest-count')).toHaveTextContent('Shared with 1 person.')
    fireEvent.click(screen.getByTestId('share-open'))
    await screen.findByTestId('guests')
  }

  it('says what each access allows before anything is sent, a key typed into an address included', async () => {
    stubApi(read(false))
    await open()

    const explained = screen.getByTestId('access-explained')
    expect(explained).toHaveTextContent(/Viewer:\s*sees the settings whole/u)
    expect(explained).toHaveTextContent(/Editor:/u)
    expect(explained).toHaveTextContent(/Manager:/u)
    // The owner is told, before making anyone a manager, that they publish under their name and by their rights, and that what is given stays
    expect(screen.getByTestId('manager-publishes')).toHaveTextContent(
      'the review, a block and the right to publish are yours'
    )
    expect(explained).toHaveTextContent('stays with the bot when their access ends, and you see who gave each')
    expect(explained).toHaveTextContent('uses your keys and counts against your plan')
    expect(screen.getByTestId('settings-whole')).toHaveTextContent('a key that you typed into an address or a header')
  })

  it('says that no email goes out, the same for every address, and asks the owner to send the link', async () => {
    const asked = stubApi({
      ...read(false),
      [`POST /api/bots/${BOT_ID}/invitations`]: () =>
        json(
          {
            invitation: {
              id: INVITATION,
              email: 'new@example.org',
              access: 'viewer',
              createdAt: '2026-12-27T10:00:00.000Z',
              expiresAt: '2027-01-10T10:00:00.000Z'
            },
            link: LINK,
            emailGoesOut: false
          },
          201
        )
    })
    await open()
    expect(screen.getByTestId('email-notice')).toHaveTextContent('No email goes out yet')

    fireEvent.change(screen.getByLabelText(text.window.invite.email), { target: { value: 'new@example.org' } })
    fireEvent.click(screen.getByRole('button', { name: text.window.invite.send }))

    const made = await screen.findByTestId('invited')
    expect(made).toHaveTextContent('No email was sent: copy the link below and send it to the person yourself.')
    expect(within(made).getByTestId('invitation-link')).toHaveValue(LINK)
    expect(asked.find(({ method }) => method === 'POST')?.body).toEqual({ email: 'new@example.org', access: 'viewer' })
  })

  it('never says that an email was sent while the service sends none, and says it goes where it does', async () => {
    stubApi({
      ...read(true),
      [`POST /api/bots/${BOT_ID}/invitations`]: () =>
        json(
          {
            invitation: {
              id: INVITATION,
              email: 'new@example.org',
              access: 'editor',
              createdAt: '2026-12-27T10:00:00.000Z',
              expiresAt: '2027-01-10T10:00:00.000Z'
            },
            link: LINK,
            emailGoesOut: true
          },
          201
        )
    })
    await open()
    expect(screen.getByTestId('email-notice')).toHaveTextContent('An email with the link goes to the address you give')

    fireEvent.change(screen.getByLabelText(text.window.invite.email), { target: { value: 'new@example.org' } })
    fireEvent.click(screen.getByRole('button', { name: text.window.invite.send }))

    expect(await screen.findByTestId('invited')).toHaveTextContent('An email with the link goes to that address')
    expect(screen.getByTestId('invited')).not.toHaveTextContent('No email was sent')
  })

  it('shows the refusal of the API by its own reason, as the limit of guests will come', async () => {
    stubApi({ ...read(false), [`POST /api/bots/${BOT_ID}/invitations`]: () => refusal('invitation_limit', 429) })
    await open()

    fireEvent.change(screen.getByLabelText(text.window.invite.email), { target: { value: 'new@example.org' } })
    fireEvent.click(screen.getByRole('button', { name: text.window.invite.send }))

    expect(await screen.findByText(messages.en.Errors.invitationLimit)).toBeInTheDocument()
  })

  it('says what goes with the bot and what does not before it offers the bot, and sends the address and what the owner stays as', async () => {
    const asked = stubApi({
      ...read(false),
      [`POST /api/bots/${BOT_ID}/handover`]: () =>
        json(
          {
            invitation: {
              id: INVITATION,
              email: 'new@example.org',
              access: 'owner',
              keeps: 'editor',
              createdAt: '2026-12-27T10:00:00.000Z',
              expiresAt: '2027-01-10T10:00:00.000Z'
            },
            link: LINK,
            emailGoesOut: false
          },
          201
        )
    })
    await open()
    const handover = text.window.handover

    expect(screen.getByTestId('handover-email-notice')).toHaveTextContent('No email goes out yet')
    expect(screen.getByText(handover.goes)).toBeInTheDocument()
    expect(screen.getByText(handover.stays)).toBeInTheDocument()
    fireEvent.change(screen.getAllByLabelText(handover.email)[0] as HTMLElement, {
      target: { value: 'new@example.org' }
    })
    fireEvent.change(screen.getByLabelText(handover.keeps), { target: { value: 'editor' } })
    fireEvent.click(screen.getByRole('button', { name: handover.send }))

    const made = await screen.findByTestId('handover-made')
    expect(made).toHaveTextContent('No email was sent: copy the link below and send it to the person yourself.')
    expect(within(made).getByTestId('invitation-link')).toHaveValue(LINK)
    expect(asked.find(({ method, path }) => method === 'POST' && path.endsWith('/handover'))?.body).toEqual({
      email: 'new@example.org',
      keeps: 'editor'
    })
  })

  it('says why an invitation’s link or its taking back was refused, and shows nothing more', async () => {
    stubApi({
      ...read(false),
      [`GET /api/bots/${BOT_ID}/invitations/${INVITATION}/link`]: () => refusal('not_found', 404),
      [`DELETE /api/bots/${BOT_ID}/invitations/${INVITATION}`]: () => refusal('not_found', 404)
    })
    await open()

    fireEvent.click(screen.getByTestId('show-link'))
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0)
    expect(screen.queryByTestId('invitation-link')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Take back the invitation/u }))

    await waitFor(() => {
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(0)
    })
    expect(screen.getByTestId('invitations')).toBeInTheDocument()
  })

  it('says that the network failed when the link or the taking back of an invitation got no answer', async () => {
    const down = (): Response => {
      throw new Error('The network is down')
    }
    stubApi({
      ...read(false),
      [`GET /api/bots/${BOT_ID}/invitations/${INVITATION}/link`]: down,
      [`DELETE /api/bots/${BOT_ID}/invitations/${INVITATION}`]: down
    })
    await open()

    fireEvent.click(screen.getByTestId('show-link'))
    expect(await screen.findByText(messages.en.Errors.network)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Take back the invitation/u }))

    expect(await screen.findByText(messages.en.Errors.network)).toBeInTheDocument()
  })

  it('says that no invitation waits for an answer when none does', async () => {
    stubApi({
      ...read(false),
      [`GET /api/bots/${BOT_ID}/invitations`]: () => json({ emailGoesOut: false, invitations: [] })
    })
    await open()

    expect(screen.getByText(text.window.waiting.none)).toBeInTheDocument()
  })

  it('asks for an address before it offers the bot, and sends nothing without one', async () => {
    const asked = stubApi(read(false))
    await open()

    fireEvent.click(screen.getByRole('button', { name: text.window.handover.send }))

    expect(await screen.findByText(text.window.handover.emailError)).toBeInTheDocument()
    expect(asked.some(({ method }) => method === 'POST')).toBe(false)
  })

  it('says that an email goes to the address of an offer where emails go out, and shows the refusal of the API by its reason', async () => {
    let refuse = true
    stubApi({
      ...read(true),
      [`POST /api/bots/${BOT_ID}/handover`]: () =>
        refuse
          ? refusal('invitation_limit', 429)
          : json(
              {
                invitation: {
                  id: INVITATION,
                  email: 'new@example.org',
                  access: 'owner',
                  keeps: 'none',
                  createdAt: '2026-12-27T10:00:00.000Z',
                  expiresAt: '2027-01-10T10:00:00.000Z'
                },
                link: LINK,
                emailGoesOut: true
              },
              201
            )
    })
    await open()
    const handover = text.window.handover
    fireEvent.change(screen.getAllByLabelText(handover.email)[0] as HTMLElement, {
      target: { value: 'new@example.org' }
    })
    fireEvent.click(screen.getByRole('button', { name: handover.send }))
    expect(await screen.findByText(messages.en.Errors.invitationLimit)).toBeInTheDocument()

    refuse = false
    fireEvent.click(screen.getByRole('button', { name: handover.send }))

    expect(await screen.findByTestId('handover-made')).toHaveTextContent('An email with the link goes to that address')
  })

  it('says that an email goes out where one does, and shows an offer that waits with what the owner stays as', async () => {
    stubApi({
      [`GET /api/bots/${BOT_ID}/guests`]: () => json({ guests: [] }),
      [`GET /api/bots/${BOT_ID}/request-secrets`]: () => json({ secrets: [] }),
      [`GET /api/bots/${BOT_ID}/invitations`]: () =>
        json({
          emailGoesOut: true,
          invitations: [
            {
              id: INVITATION,
              email: 'cal@example.com',
              access: 'owner',
              keeps: 'viewer',
              createdAt: '2026-12-27T10:00:00.000Z',
              expiresAt: '2027-01-10T10:00:00.000Z'
            },
            {
              id: GUEST,
              email: 'dan@example.com',
              access: 'owner',
              createdAt: '2026-12-27T10:00:00.000Z',
              expiresAt: '2027-01-10T10:00:00.000Z'
            },
            {
              id: '00000000-0000-4000-8000-0000000000e1',
              email: 'eve@example.com',
              access: 'owner',
              keeps: 'editor',
              createdAt: '2026-12-27T10:00:00.000Z',
              expiresAt: '2027-01-10T10:00:00.000Z'
            },
            {
              id: '00000000-0000-4000-8000-0000000000e2',
              email: 'fay@example.com',
              access: 'owner',
              keeps: 'manager',
              createdAt: '2026-12-27T10:00:00.000Z',
              expiresAt: '2027-01-10T10:00:00.000Z'
            }
          ]
        })
    })
    renderIn('en', <ShareCard botId={BOT_ID} name="Energy" guests={0} />)
    fireEvent.click(screen.getByTestId('share-open'))
    await screen.findByTestId('invitations')

    expect(screen.getByTestId('handover-email-notice')).toHaveTextContent(
      'An email with the link goes to the address you give'
    )
    const lines = within(screen.getByTestId('invitations')).getAllByRole('listitem')
    expect(lines[0]).toHaveTextContent('cal@example.com, to take the bot over. Afterwards: you stay as a viewer.')
    expect(lines[1]).toHaveTextContent('dan@example.com, to take the bot over. Afterwards: you have no access.')
    expect(lines[2]).toHaveTextContent('eve@example.com, to take the bot over. Afterwards: you stay as an editor.')
    expect(lines[3]).toHaveTextContent('fay@example.com, to take the bot over. Afterwards: you stay as a manager.')
  })

  it('changes and ends an access, and copies and takes back an invitation', async () => {
    const asked = stubApi({
      ...read(false),
      [`PUT /api/bots/${BOT_ID}/guests/${GUEST}`]: () => json({ deleted: true }),
      [`DELETE /api/bots/${BOT_ID}/guests/${GUEST}`]: () => json({ deleted: true }),
      [`GET /api/bots/${BOT_ID}/invitations/${INVITATION}/link`]: () => json({ link: LINK }),
      [`DELETE /api/bots/${BOT_ID}/invitations/${INVITATION}`]: () => json({ deleted: true })
    })
    await open()

    fireEvent.change(screen.getByLabelText('Access of b***@e***.com'), { target: { value: 'editor' } })
    await waitFor(() => {
      expect(asked.some(({ method }) => method === 'PUT')).toBe(true)
    })
    expect(asked.find(({ method }) => method === 'PUT')?.body).toEqual({ access: 'editor' })
    fireEvent.change(screen.getByLabelText('Access of b***@e***.com'), { target: { value: 'manager' } })
    await waitFor(() => {
      expect(asked.filter(({ method }) => method === 'PUT')).toHaveLength(2)
    })
    expect(asked.filter(({ method }) => method === 'PUT')[1]?.body).toEqual({ access: 'manager' })

    fireEvent.click(screen.getByRole('button', { name: 'End the access of b***@e***.com' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, end the access of b***@e***.com' }))
    await waitFor(() => {
      expect(asked.some(({ method, path }) => method === 'DELETE' && path.includes('/guests/'))).toBe(true)
    })

    fireEvent.click(within(screen.getByTestId('invitations')).getByTestId('show-link'))
    expect(await screen.findByTestId('invitation-link')).toHaveValue(LINK)

    fireEvent.click(screen.getByRole('button', { name: 'Take back the invitation for cal@example.com' }))
    await waitFor(() => {
      expect(asked.some(({ method, path }) => method === 'DELETE' && path.includes('/invitations/'))).toBe(true)
    })
  })

  it('lists the addresses each key of a data request is given for, and those it is not', async () => {
    stubApi(
      read(false, [
        {
          name: 'API_KEY',
          hint: '…1234',
          updatedAt: '2026-12-27T10:00:00.000Z',
          origins: ['https://api.example.com'],
          unbound: ['https://other.example.org']
        }
      ])
    )
    await open()

    const keys = screen.getByTestId('key-origins')
    expect(keys).toHaveTextContent('{secret:API_KEY}')
    expect(keys).toHaveTextContent('Given for: https://api.example.com')
    expect(keys).toHaveTextContent('which the key is not given for')
  })

  it('copies the link to the clipboard', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    stubApi({
      ...read(false),
      [`GET /api/bots/${BOT_ID}/invitations/${INVITATION}/link`]: () => json({ link: LINK })
    })
    await open()

    fireEvent.click(screen.getByTestId('show-link'))
    await screen.findByTestId('invitation-link')
    await act(async () => {
      fireEvent.click(screen.getByTestId('copy-link'))
      await Promise.resolve()
    })

    expect(writeText).toHaveBeenCalledWith(LINK)
    expect(await screen.findByText(text.window.copied)).toBeInTheDocument()
  })
})
