import { type BotDraft, CHANGE_KIND, type ConfigurationChange } from '@quaerentor/contracts'
import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react'
import type { JSX } from 'react'
import { renderToString } from 'react-dom/server'
import { BotControls } from '../../src/components/bots/bot-controls'
import { ChangeList } from '../../src/components/bots/draft/change-list'
import { DraftActions } from '../../src/components/bots/draft/draft-actions'
import { DraftChannelsNote } from '../../src/components/bots/draft/draft-card'
import { DraftEditor } from '../../src/components/bots/draft/draft-scope'
import { TrySettingsCard } from '../../src/components/bots/draft/try-settings-card'
import { ScheduleForm } from '../../src/components/bots/schedule/schedule-form'
import { type DraftScope, editedBotOf } from '../../src/lib/bots/edited-bot'
import { forgetTrySettings, useTrySettings } from '../../src/lib/bots/use-try-settings'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/bots/00000000-0000-4000-8000-0000000000b1/schedule',
  useRouter: () => mockRouter
}))

const DRAFT = `PUT /api/bots/${BOT_ID}/draft`
const LIVE = `PUT /api/bots/${BOT_ID}`
const PUBLISH = `POST /api/bots/${BOT_ID}/draft/publish`
const DISCARD = `DELETE /api/bots/${BOT_ID}/draft`
const PREVIEW = `POST /api/bots/${BOT_ID}/runs/preview`
const at = '2026-12-23T10:00:00.000Z'
const draftConfiguration = { ...richBot.configuration, schedule: { times: ['09:30'] } }
const found: BotDraft = {
  draft: { revision: 2, baseVersion: richBot.version, configuration: draftConfiguration, createdAt: at, updatedAt: at },
  live: { version: richBot.version, configuration: richBot.configuration },
  base: richBot.configuration
}

const form = (scope: DraftScope, bot = richBot): JSX.Element => (
  <DraftEditor botId={BOT_ID} scope={scope}>
    <ScheduleForm bot={bot} timeZones={['Europe/Kyiv', 'UTC']} runLimit={2} dayLimit={14} />
  </DraftEditor>
)
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  forgetTrySettings(BOT_ID)
  jest.clearAllMocks()
})

describe('the settings that an editor shows', () => {
  it('are the live ones for a bot with no draft, or when they are asked for', () => {
    expect(editedBotOf(richBot, null, false)).toEqual({ bot: richBot, scope: { view: 'live', exists: false } })
    expect(editedBotOf(richBot, { ...found, draft: null }, false).scope).toEqual({ view: 'live', exists: false })
    expect(editedBotOf(richBot, found, true)).toEqual({
      bot: richBot,
      scope: { view: 'live', exists: true, revision: 2 }
    })
  })

  it('are the draft’s, over the bot, where the bot has one', () => {
    const edited = editedBotOf(richBot, found, false)

    expect(edited.scope).toEqual({ view: 'draft', exists: true, revision: 2 })
    expect(edited.bot).toEqual({ ...richBot, configuration: draftConfiguration })
  })
})

describe('the save of an editor beside a draft', () => {
  it('has a second button for a bot with no draft, and makes the draft over the live version', async () => {
    const asked = stubApi({ [DRAFT]: () => json(found) })
    renderIn('en', form({ view: 'live', exists: false }))

    expect(screen.queryByTestId('draft-banner')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Time 1'), { target: { value: '09:30' } })
    press('Save as a draft')

    expect(await screen.findByRole('status')).toHaveTextContent('Saved to the draft')
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({
      method: 'PUT',
      path: `/api/bots/${BOT_ID}/draft`,
      body: { version: 3, configuration: { schedule: { times: ['09:30', '16:00'] } } }
    })
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('still saves to the live settings by its first button', async () => {
    const asked = stubApi({ [LIVE]: () => json(richBot) })
    renderIn('en', form({ view: 'live', exists: false }))

    press('Save')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ method: 'PUT', path: `/api/bots/${BOT_ID}`, body: { version: 3 } })
  })

  it('has one button for the draft, which saves over the revision it read, and says it is the draft', async () => {
    const asked = stubApi({ [DRAFT]: () => json({ ...found, draft: { ...found.draft, revision: 3 } }) })
    const shown = editedBotOf(richBot, found, false)
    renderIn('en', form(shown.scope, shown.bot))

    expect(screen.getByTestId('draft-banner')).toHaveTextContent(
      'You are editing the draft. The live settings are others.'
    )
    expect(screen.queryByRole('button', { name: 'Save as a draft' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    expect(screen.getByTestId('to-live')).toHaveAttribute(
      'href',
      '/en/app/bots/00000000-0000-4000-8000-0000000000b1/schedule?live=1'
    )
    press('Save to the draft')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ path: `/api/bots/${BOT_ID}/draft`, body: { revision: 2 } })
    expect(asked[0]?.body).not.toHaveProperty('version')
  })

  it('has the live button alone beside the live settings of a bot with a draft, and leads to the draft', () => {
    stubApi({})
    renderIn('en', form({ view: 'live', exists: true, revision: 2 }))

    expect(screen.getByTestId('draft-banner')).toHaveTextContent('A draft of this bot stands beside them.')
    expect(screen.getByTestId('to-draft')).toHaveAttribute(
      'href',
      '/en/app/bots/00000000-0000-4000-8000-0000000000b1/schedule'
    )
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save as a draft' })).not.toBeInTheDocument()
  })

  it('tells a draft saved meanwhile in another window', async () => {
    stubApi({ [DRAFT]: () => refusal('draft_stale', 409) })
    const shown = editedBotOf(richBot, found, false)
    renderIn('en', form(shown.scope, shown.bot))

    press('Save to the draft')

    expect(await screen.findByText(/The draft was saved, published or discarded meanwhile/)).toBeInTheDocument()
  })

  it('speaks Ukrainian', () => {
    stubApi({})
    renderIn('uk', form({ view: 'live', exists: false }))

    expect(screen.getByRole('button', { name: 'Зберегти як чернетку' })).toBeInTheDocument()
  })
})

describe('the changes of a draft in plain words', () => {
  const changes: ConfigurationChange[] = [
    { kind: CHANGE_KIND.TopicAdded, subject: 'Trains' },
    { kind: CHANGE_KIND.Schedule, from: '09:00', to: '08:00, 18:00' },
    { kind: CHANGE_KIND.Retention, from: 'off', to: '30' },
    { kind: CHANGE_KIND.Review, from: 'off', to: 'on' },
    { kind: CHANGE_KIND.SourceAdded, subject: 'rss' },
    { kind: CHANGE_KIND.TemplateChanged, subject: 'private-chat' },
    { kind: CHANGE_KIND.FixedItemAdded, subject: 'rates', to: 'Economy' },
    { kind: CHANGE_KIND.TopicItemLimit, subject: 'Economy', from: 'off', to: '5' },
    { kind: CHANGE_KIND.TopicItemLimit, subject: 'Economy', from: '5', to: 'off' }
  ]

  it('say what changes, in English', () => {
    renderIn('en', <ChangeList changes={changes} label="Changes" />)

    expect(
      within(screen.getByRole('list', { name: 'Changes' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual([
      '+ topic Trains',
      'The schedule: 09:00 → 08:00, 18:00',
      'Posts are kept: off → 30 days',
      'Review before publishing: off → on',
      '+ source feeds',
      'The post template of the digest changed',
      '+ fixed item rates in Economy',
      'The limit of items of the topic Economy: no limit → 5',
      'The limit of items of the topic Economy: 5 → no limit'
    ])
  })

  it('say it in Ukrainian', () => {
    renderIn('uk', <ChangeList changes={changes.slice(0, 2)} label="Зміни" />)

    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '+ тема Trains',
      'Розклад: 09:00 → 08:00, 18:00'
    ])
  })
})

describe('the publishing and the discarding of a draft', () => {
  it('publishes the revision that was read, and says the change holds from the next run', async () => {
    const asked = stubApi({ [PUBLISH]: () => json(richBot) })
    renderIn('en', <DraftActions botId={BOT_ID} revision={2} behind={false} />)

    press('Publish the draft')

    expect(await screen.findByText('Published. It holds from the next run.')).toBeInTheDocument()
    expect(asked[0]).toMatchObject({ path: `/api/bots/${BOT_ID}/draft/publish`, body: { revision: 2 } })
    expect(asked[0]?.body).not.toHaveProperty('overwrite')
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('writes over the live settings saved meanwhile only when the button says so', async () => {
    const asked = stubApi({ [PUBLISH]: () => json(richBot) })
    renderIn('en', <DraftActions botId={BOT_ID} revision={2} behind />)

    expect(screen.queryByRole('button', { name: 'Publish the draft' })).not.toBeInTheDocument()
    press('Publish over the live changes')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ body: { revision: 2, overwrite: true } })
  })

  it('tells any other refusal and leaves the page as it is', async () => {
    stubApi({ [PUBLISH]: () => refusal('topic_limit', 403) })
    renderIn('en', <DraftActions botId={BOT_ID} revision={2} behind={false} />)

    press('Publish the draft')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(mockRouter.refresh).not.toHaveBeenCalled()
  })

  it('tells a draft that moved on, and reads the page again', async () => {
    stubApi({ [PUBLISH]: () => refusal('draft_behind', 409) })
    renderIn('en', <DraftActions botId={BOT_ID} revision={2} behind={false} />)

    press('Publish the draft')

    expect(await screen.findByText(/The live settings were saved after this draft was made/)).toBeInTheDocument()
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('discards after one question, and keeps it when the answer is no', async () => {
    const asked = stubApi({ [DISCARD]: () => json({ deleted: true }) })
    renderIn('en', <DraftActions botId={BOT_ID} revision={2} behind={false} />)

    press('Discard the draft')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('The live settings stay as they are')
    expect(asked).toEqual([])
    press('Keep it')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    press('Discard the draft')
    press('Yes, discard it')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ method: 'DELETE', path: `/api/bots/${BOT_ID}/draft` })
  })
})

describe('the settings that the tests take', () => {
  it('are the draft’s until the user chooses the live ones, and then a preview asks for them', async () => {
    const asked = stubApi({ [PREVIEW]: () => json({ id: 'run-1' }) })
    renderIn(
      'en',
      <>
        <TrySettingsCard botId={BOT_ID} />
        <BotControls botId={BOT_ID} state="active" />
      </>
    )

    expect(screen.getByTestId('try-settings')).toHaveTextContent('Tests now take the draft.')
    press('Preview a post')
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({})

    act(() => {
      press('Test the live settings instead')
    })
    expect(screen.getByTestId('try-settings')).toHaveTextContent('Tests now take the live settings.')
    press('Preview a post')

    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(asked[1]?.body).toEqual({ settings: 'live' })
  })
})

describe('the choice of the settings for tests on a device', () => {
  it('is told on the channels page, where a test post goes by it, and goes back to the draft by one press', () => {
    renderIn('en', <DraftChannelsNote botId={BOT_ID} />)

    expect(screen.getByRole('region', { name: 'Draft of the settings' })).toBeInTheDocument()
    press('Test the live settings instead')
    expect(screen.getByTestId('try-settings')).toHaveTextContent('Tests now take the live settings.')
    press('Test the draft')
    expect(screen.getByTestId('try-settings')).toHaveTextContent('Tests now take the draft.')
  })

  it('is kept for one bot only, and forgotten when a draft is published or made again', () => {
    const { result } = renderHook(() => useTrySettings(BOT_ID))
    const other = renderHook(() => useTrySettings('00000000-0000-4000-8000-0000000000b2'))

    act(() => {
      result.current.choose('live')
    })
    expect(result.current.body).toEqual({ settings: 'live' })
    expect(other.result.current.body).toEqual({})
    act(() => {
      forgetTrySettings(BOT_ID)
    })
    expect(result.current.body).toEqual({})
  })

  it('is the draft’s on the server, which knows no device', () => {
    function Choice(): JSX.Element {
      return <p>{useTrySettings(BOT_ID).settings}</p>
    }

    expect(renderToString(<Choice />)).toContain('draft')
  })

  it('is the draft’s where the browser keeps nothing', () => {
    const broken = (): never => {
      throw new Error('no storage')
    }
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(broken)
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(broken)
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(broken)
    const { result } = renderHook(() => useTrySettings(BOT_ID))

    act(() => {
      result.current.choose('live')
    })
    act(() => {
      result.current.choose('draft')
    })
    act(() => {
      forgetTrySettings(BOT_ID)
    })

    expect(result.current.settings).toBe('draft')
    jest.restoreAllMocks()
  })
})
