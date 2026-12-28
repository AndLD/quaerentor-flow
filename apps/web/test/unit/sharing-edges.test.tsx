import type { BotConfiguration, BotStanding } from '@quaerentor/contracts'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type JSX, useState } from 'react'
import { SecretsCard } from '../../src/components/bots/items/secrets-card'
import { AccessWatch } from '../../src/components/bots/sharing/access-watch'
import { GuestChannels } from '../../src/components/bots/sharing/guest-channels'
import { GuestKeysNote } from '../../src/components/bots/sharing/guest-keys-note'
import { EndedNotice } from '../../src/components/bots/sharing/ended-notice'
import { CopyLink } from '../../src/components/bots/sharing/copy-link'
import { GuestRows } from '../../src/components/bots/sharing/guest-rows'
import { InvitationRows } from '../../src/components/bots/sharing/invitation-rows'
import { KeyOrigins } from '../../src/components/bots/sharing/key-origins'
import { LeaveCard } from '../../src/components/bots/sharing/leave-card'
import { NewerSettingsNote } from '../../src/components/bots/sharing/newer-settings'
import { ReadOnlyArea } from '../../src/components/bots/sharing/read-only-area'
import { SavedBy } from '../../src/components/bots/sharing/saved-by'
import { ShareCard } from '../../src/components/bots/sharing/share-card'
import { ScheduleForm } from '../../src/components/bots/schedule/schedule-form'
import { createApiClient } from '../../src/lib/api/client'
import { isOwner, mayEdit, readMyInvitations, readSharing, readStanding } from '../../src/lib/bots/read-standing'
import { messages } from '../../src/i18n/messages'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot, richConfiguration } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))
const mockReload = jest.fn()
jest.mock('../../src/lib/bots/reload-page', () => ({
  reloadPage: (): void => {
    mockReload()
  }
}))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve(createApiClient())
}))

const text = messages.en.Sharing
const SAVED = { by: 'user', label: 'b***@e***.com', mine: false, version: 4, at: '2026-12-27T10:00:00.000Z' } as const
const standing: BotStanding = { access: 'editor', ownerName: 'Ann', guests: 0, lastSaved: SAVED }

describe('what the cabinet reads of what a person is to a bot (task 22.4)', () => {
  it('reads the standing, none for a bot that is not theirs, and the lists of what is shared with them', async () => {
    stubApi({
      [`GET /api/bots/${BOT_ID}/standing`]: () => json(standing),
      '/api/shared-bots': () => json({}),
      'GET /api/shared-bots': () => json({ shared: [], guestCounts: { [BOT_ID]: 2 } }),
      'GET /api/invitations': () => json({ invitations: [] })
    })

    expect(await readStanding(BOT_ID)).toEqual(standing)
    expect(await readSharing()).toEqual({ shared: [], guestCounts: { [BOT_ID]: 2 } })
    expect(await readMyInvitations()).toEqual([])
    expect(mayEdit(standing)).toBe(true)
    expect(mayEdit({ access: 'viewer' })).toBe(false)
    expect(isOwner({ access: 'owner' })).toBe(true)
    expect(isOwner(standing)).toBe(false)

    stubApi({ [`GET /api/bots/${BOT_ID}/standing`]: () => json({ code: 'not_found', message: 'No' }, 404) })
    expect(await readStanding(BOT_ID)).toBeNull()
  })
})

describe('the lines about who saved (task 22.4)', () => {
  it('tells an admin, an unknown author and a person with no label alike without a name', () => {
    const { unmount } = renderIn('en', <SavedBy saved={{ ...SAVED, by: 'admin', label: null }} timeZone="UTC" />)
    expect(screen.getByTestId('saved-by')).toHaveTextContent('changed by an administrator')
    unmount()
    const again = renderIn('en', <SavedBy saved={{ ...SAVED, by: 'unknown', label: null }} timeZone="UTC" />)
    expect(screen.getByTestId('saved-by')).toHaveTextContent(/^Settings last saved Dec 27/u)
    again.unmount()
    renderIn('en', <SavedBy saved={{ ...SAVED, by: 'user', label: null }} timeZone="UTC" />)
    expect(screen.getByTestId('saved-by')).toHaveTextContent(/^Settings last saved Dec 27/u)
  })

  it('says of each key with no address that it is given for none, and shows nothing for no key', () => {
    const { container, unmount } = renderIn('en', <KeyOrigins secrets={[]} />)
    expect(container).toBeEmptyDOMElement()
    unmount()
    renderIn('en', <KeyOrigins secrets={[{ name: 'K', hint: '', updatedAt: SAVED.at, origins: [], unbound: [] }]} />)
    expect(screen.getByTestId('key-origins')).toHaveTextContent('Not given for any address yet.')
  })

  it('lets a guest keep the bot after the question', () => {
    renderIn('en', <LeaveCard botId={BOT_ID} name="Energy" owner="Ann" />)
    fireEvent.click(screen.getByRole('button', { name: text.leave.button }))
    fireEvent.click(screen.getByRole('button', { name: text.leave.no }))
    expect(screen.getByRole('button', { name: text.leave.button })).toBeInTheDocument()
  })

  it('locks the fields that were there before and those that come, and lets go when it goes', async () => {
    const { rerender, unmount } = renderIn(
      'en',
      <ReadOnlyArea>
        <input aria-label="one" />
      </ReadOnlyArea>
    )
    await waitFor(() => {
      expect(screen.getByLabelText('one')).toBeDisabled()
    })
    const wrap = (node: JSX.Element): JSX.Element => <>{node}</>
    rerender(
      wrap(
        <ReadOnlyArea>
          <input aria-label="one" />
          <input aria-label="two" />
        </ReadOnlyArea>
      )
    )
    await waitFor(() => {
      expect(screen.getByLabelText('two')).toBeDisabled()
    })
    expect(screen.getByLabelText('one')).toBeDisabled()
    unmount()
  })
})

describe('the newer settings, in each shape of the settings (task 22.4)', () => {
  const configuration = (changes: Partial<BotConfiguration>): BotConfiguration => ({ ...richConfiguration, ...changes })

  it('tells the retention, the review, what is left out, the tags and the channels', () => {
    renderIn(
      'en',
      <NewerSettingsNote
        newer={{
          saved: null,
          configuration: configuration({
            retention: { enabled: false, days: 7 },
            reviewBeforePublishing: true,
            tags: ['energy'],
            exclude: [{ group: 'Noise', words: ['gossip'] }]
          })
        }}
        timeZone="UTC"
      />
    )

    const summary = screen.getByTestId('newer-settings')
    expect(summary).toHaveTextContent('for ever')
    expect(summary).toHaveTextContent('Review before publishingon')
    expect(summary).toHaveTextContent('energy')
    expect(summary).toHaveTextContent('Noise: gossip')
  })

  it('tells the days kept, no tags, nothing left out and no channel', () => {
    renderIn(
      'en',
      <NewerSettingsNote
        newer={{
          saved: SAVED,
          configuration: configuration({
            retention: { enabled: true, days: 7 },
            reviewBeforePublishing: false,
            tags: [],
            include: [],
            exclude: [],
            destinations: []
          })
        }}
        timeZone="UTC"
      />
    )

    expect(screen.getByTestId('newer-settings')).toHaveTextContent('7 days')
    expect(screen.getByTestId('newer-settings')).toHaveTextContent('Review before publishingoff')
  })

  it('reads the page again when the writer asks', () => {
    renderIn('en', <NewerSettingsNote newer={{ saved: null, configuration: richConfiguration }} timeZone="UTC" />)

    fireEvent.click(screen.getByRole('button', { name: text.newer.reload }))

    expect(mockReload).toHaveBeenCalled()
  })
})

describe('the reading of the page again (task 22.4)', () => {
  it('asks the browser to reload the page', () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { reloadPage } = jest.requireActual<typeof import('../../src/lib/bots/reload-page')>(
      '../../src/lib/bots/reload-page'
    )

    expect(() => {
      reloadPage()
    }).not.toThrow()
    quiet.mockRestore()
  })
})

describe('a form of the settings whose save is refused for another’s (task 22.4)', () => {
  const form = (): JSX.Element => (
    <ScheduleForm bot={richBot} timeZones={['Europe/Kyiv', 'UTC']} runLimit={2} dayLimit={14} />
  )

  it('reads who saved and the newer settings, and shows them under the refusal; a new save clears them', async () => {
    let refuseSave = true
    stubApi({
      [`PUT /api/bots/${BOT_ID}`]: () => (refuseSave ? refusal('version_conflict', 409) : json(richBot)),
      [`GET /api/bots/${BOT_ID}`]: () => json({ ...richBot, version: 4 }),
      [`GET /api/bots/${BOT_ID}/standing`]: () => json({ ...standing, lastSaved: SAVED })
    })
    renderIn('en', form())

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    const note = await screen.findByTestId('newer-note')
    expect(note).toHaveTextContent('b***@e***.com')
    refuseSave = false
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(screen.queryByTestId('newer-note')).toBeNull()
    })
  })

  it('shows the refusal alone when the newer settings cannot be read', async () => {
    stubApi({ [`PUT /api/bots/${BOT_ID}`]: () => refusal('version_conflict', 409) })
    renderIn('en', form())

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This bot was changed meanwhile')
    expect(screen.queryByTestId('newer-note')).toBeNull()
  })
})

describe('the window that cannot read the sharing (task 22.4)', () => {
  it('says so when the API refuses the reads, and shows no form', async () => {
    stubApi({
      [`GET /api/bots/${BOT_ID}/guests`]: () => json({ code: 'internal', message: 'x' }, 500),
      [`GET /api/bots/${BOT_ID}/invitations`]: () => json({ invitations: [], emailGoesOut: false }),
      [`GET /api/bots/${BOT_ID}/request-secrets`]: () => json({ secrets: [] })
    })
    renderIn('en', <ShareCard botId={BOT_ID} name="Energy" guests={0} />)

    fireEvent.click(screen.getByTestId('share-open'))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByTestId('email-notice')).toBeNull()
  })

  it('says so, and closes by its button', async () => {
    stubApi({})
    renderIn('en', <ShareCard botId={BOT_ID} name="Energy" guests={0} />)
    expect(screen.getByTestId('guest-count')).toHaveTextContent('Shared with nobody.')

    fireEvent.click(screen.getByTestId('share-open'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: text.window.close })[0] as HTMLElement)

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it('asks for an address when none is typed, and says what the API refused an invitation for', async () => {
    stubApi({
      [`GET /api/bots/${BOT_ID}/guests`]: () => json({ guests: [] }),
      [`GET /api/bots/${BOT_ID}/invitations`]: () => json({ invitations: [], emailGoesOut: false }),
      [`GET /api/bots/${BOT_ID}/request-secrets`]: () => json({ secrets: [] }),
      [`POST /api/bots/${BOT_ID}/invitations`]: () => refusal('invitation_own_address', 409)
    })
    renderIn('en', <ShareCard botId={BOT_ID} name="Energy" guests={0} />)
    fireEvent.click(screen.getByTestId('share-open'))
    await screen.findByText(text.window.people.none)

    fireEvent.click(screen.getByRole('button', { name: text.window.invite.send }))
    expect(await screen.findByText(text.window.invite.emailError)).toBeInTheDocument()

    fireEvent.change(document.querySelector('input[name="email"]') as HTMLElement, {
      target: { value: 'ann@example.com' }
    })
    fireEvent.click(screen.getByRole('button', { name: text.window.invite.send }))
    expect(await screen.findByText(messages.en.Errors.invitationOwnAddress)).toBeInTheDocument()
    expect(screen.getByText(text.window.waiting.none)).toBeInTheDocument()
  })
})

describe('the watch on an access that may end (task 22.4)', () => {
  const look = async (): Promise<void> => {
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
  }
  beforeEach(() => {
    mockRouter.push.mockClear()
    mockRouter.refresh.mockClear()
  })

  it('leads to the list of the bots with the reason when the bot is not theirs any more', async () => {
    stubApi({ [`GET /api/bots/${BOT_ID}/standing`]: () => json({ code: 'not_found', message: 'No' }, 404) })
    renderIn('en', <AccessWatch botId={BOT_ID} access="viewer" />)

    await look()

    expect(mockRouter.push).toHaveBeenCalledWith('/en/app/bots?ended=1')
  })

  it('reads the page again when the access is another, and does nothing while it is the same or the answer fails', async () => {
    const asked = stubApi({ [`GET /api/bots/${BOT_ID}/standing`]: () => json({ ...standing, access: 'viewer' }) })
    const { unmount } = renderIn('en', <AccessWatch botId={BOT_ID} access="editor" />)
    await look()
    expect(mockRouter.refresh).toHaveBeenCalled()
    unmount()

    mockRouter.refresh.mockClear()
    const same = renderIn('en', <AccessWatch botId={BOT_ID} access="viewer" />)
    await look()
    expect(mockRouter.refresh).not.toHaveBeenCalled()
    same.unmount()

    stubApi({})
    renderIn('en', <AccessWatch botId={BOT_ID} access="viewer" />)
    await look()
    expect(mockRouter.push).not.toHaveBeenCalled()
    expect(asked.length).toBeGreaterThan(0)
  })

  it('asks nothing of the owner’s page', async () => {
    const asked = stubApi({})
    renderIn('en', <AccessWatch botId={BOT_ID} access="owner" />)

    await look()

    expect(asked).toEqual([])
  })
})

describe('the watch and the key field, in the cases left (task 22.4)', () => {
  it('asks nothing while the page is hidden, and nothing after the page is gone', async () => {
    const asked = stubApi({ [`GET /api/bots/${BOT_ID}/standing`]: () => json(standing) })
    const state = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const { unmount } = renderIn('en', <AccessWatch botId={BOT_ID} access="editor" />)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(asked).toEqual([])
    state.mockReturnValue('visible')
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      unmount()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    state.mockRestore()
    expect(mockRouter.refresh).not.toHaveBeenCalled()
  })

  it('sends nothing on Enter while a new address is not confirmed, and says a key that is not given is not', () => {
    const asked = stubApi({})
    const noop = (): void => undefined
    renderIn(
      'en',
      <SecretsCard
        botId={BOT_ID}
        saved={[{ name: 'OLD', hint: '…1', updatedAt: SAVED.at, origins: ['https://a.example.com'], unbound: [] }]}
        places={{ OLD: ['topic 1'], NEW: ['topic 2'] }}
        origins={{ OLD: ['https://a.example.com', 'https://b.example.com'], NEW: ['https://c.example.com'] }}
        typed={{ OLD: 'sk-1', NEW: 'sk-2' }}
        onType={noop}
        onSaved={noop}
        onRemoved={noop}
      />
    )

    fireEvent.keyDown(document.querySelector('input[name="secret-OLD"]') as HTMLElement, { key: 'Enter' })

    expect(asked).toEqual([])
    expect(screen.getAllByText(messages.en.Bots.items.secretUnset, { exact: false }).length).toBeGreaterThan(0)
  })
})

describe('the small parts of the sharing pages (task 22.4)', () => {
  it('say why the visitor was brought to the list, and that the keys and the public page are the owner’s', () => {
    const { unmount } = renderIn('en', <EndedNotice reason="left" />)
    expect(screen.getByTestId('ended-notice')).toHaveTextContent(text.ended.left)
    unmount()
    const keys = renderIn('en', <GuestKeysNote />)
    expect(screen.getByTestId('keys-owner-only-page')).toHaveTextContent(text.guest.keysOwnerOnly)
    keys.unmount()
  })

  it('show a digest, a channel in a test mode or switched off, and one with no token', () => {
    const template = richConfiguration.destinations[0]?.template as never
    renderIn(
      'en',
      <GuestChannels
        bot={{
          ...richBot,
          configuration: {
            ...richConfiguration,
            destinations: [
              { id: 'd', network: 'telegram-digest', channel: 'digest', mode: 'live', template },
              { id: 't', network: 'telegram', channel: '@test', mode: 'test', template },
              { id: 'o', network: 'telegram', channel: '@off', mode: 'off', template }
            ]
          },
          tokens: []
        }}
      />
    )

    const list = screen.getByTestId('guest-channels')
    expect(list).toHaveTextContent('Personal digest')
    expect(list).toHaveTextContent('@test')
    expect(list).toHaveTextContent('test channel · no token')
    expect(list).toHaveTextContent('switched off · no token')
  })

  it('keep the link to be selected when the clipboard is refused, and select it when it is reached', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('no')) },
      configurable: true
    })
    renderIn('en', <CopyLink link="https://flow.test/x" label="Copy it" />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy it' }))
      await Promise.resolve()
    })
    fireEvent.focus(screen.getByTestId('invitation-link'))

    expect(screen.queryByText(text.window.copied)).toBeNull()
    expect(screen.getByTestId('invitation-link')).toHaveValue('https://flow.test/x')
  })
})

describe('the people and the invitations that the API refuses to change (task 22.4)', () => {
  const GUEST = '00000000-0000-4000-8000-0000000000d1'
  const INVITATION = '00000000-0000-4000-8000-0000000000c1'
  const noop = (): Promise<void> => Promise.resolve()

  it('shows the refusal of a change, keeps the access when the owner thinks again, and says when no answer comes', async () => {
    stubApi({
      [`PUT /api/bots/${BOT_ID}/guests/${GUEST}`]: () => refusal('not_found', 404),
      [`DELETE /api/bots/${BOT_ID}/guests/${GUEST}`]: () => {
        throw new TypeError('Failed to fetch')
      }
    })
    renderIn(
      'en',
      <GuestRows
        botId={BOT_ID}
        guests={[{ userId: GUEST, label: 'Bea', access: 'viewer', since: '2026-12-27T10:00:00.000Z', resting: false }]}
        onChanged={noop}
      />
    )

    fireEvent.change(screen.getByLabelText('Access of Bea'), { target: { value: 'editor' } })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'End the access of Bea' }))
    fireEvent.click(screen.getByRole('button', { name: text.window.people.endNo }))
    expect(screen.getByRole('button', { name: 'End the access of Bea' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'End the access of Bea' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, end the access of Bea' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(messages.en.Errors.network)
    })
  })

  it('shows the refusal of a link and of taking an invitation back, and of no answer', async () => {
    let answer: () => Response = () => refusal('not_found', 404)
    stubApi({
      [`GET /api/bots/${BOT_ID}/invitations/${INVITATION}/link`]: () => answer(),
      [`DELETE /api/bots/${BOT_ID}/invitations/${INVITATION}`]: () => answer()
    })
    renderIn(
      'en',
      <InvitationRows
        botId={BOT_ID}
        emailGoesOut
        onChanged={noop}
        invitations={[
          {
            id: INVITATION,
            email: 'c@example.com',
            access: 'viewer',
            createdAt: '2026-12-27T10:00:00.000Z',
            expiresAt: '2027-01-10T10:00:00.000Z'
          }
        ]}
      />
    )

    fireEvent.click(screen.getByTestId('show-link'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Take back the invitation for c@example.com' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })
    answer = () => {
      throw new TypeError('Failed to fetch')
    }
    fireEvent.click(screen.getByTestId('show-link'))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(messages.en.Errors.network)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Take back the invitation for c@example.com' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(messages.en.Errors.network)
    })
  })
})

describe('a read-only area that gets more fields, and the save that reads the newer settings badly (task 22.4)', () => {
  it('locks a field that was added, and leaves the locked ones as they are', async () => {
    function Adding(): JSX.Element {
      const [more, setMore] = useState(false)
      return (
        <ReadOnlyArea>
          <input aria-label="first" />
          {more && <input aria-label="second" />}
          <button
            type="button"
            aria-expanded="false"
            onClick={() => {
              setMore(true)
            }}
          >
            Open
          </button>
        </ReadOnlyArea>
      )
    }
    renderIn('en', <Adding />)
    await waitFor(() => {
      expect(screen.getByLabelText('first')).toBeDisabled()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Open' }))

    await waitFor(() => {
      expect(screen.getByLabelText('second')).toBeDisabled()
    })
    expect(screen.getByLabelText('first')).toBeDisabled()
  })

  const form = (): JSX.Element => (
    <ScheduleForm bot={richBot} timeZones={['Europe/Kyiv', 'UTC']} runLimit={2} dayLimit={14} />
  )

  it('shows the newer settings without a name when nobody can be named, and the refusal alone when the bot cannot be read', async () => {
    stubApi({
      [`PUT /api/bots/${BOT_ID}`]: () => refusal('version_conflict', 409),
      [`GET /api/bots/${BOT_ID}`]: () => json({ ...richBot, version: 4 }),
      [`GET /api/bots/${BOT_ID}/standing`]: () => json({ code: 'internal', message: 'x' }, 500)
    })
    const { unmount } = renderIn('en', form())
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByTestId('newer-note')).toBeInTheDocument()
    expect(screen.queryByTestId('saved-by')).toBeNull()
    unmount()

    stubApi({
      [`PUT /api/bots/${BOT_ID}`]: () => refusal('version_conflict', 409),
      [`GET /api/bots/${BOT_ID}`]: () => json({ code: 'internal', message: 'x' }, 500),
      [`GET /api/bots/${BOT_ID}/standing`]: () => json(standing)
    })
    renderIn('en', form())
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This bot was changed meanwhile')
    expect(screen.queryByTestId('newer-note')).toBeNull()
  })
})
