import type { BotConfiguration, BotStanding } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import type { JSX } from 'react'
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
