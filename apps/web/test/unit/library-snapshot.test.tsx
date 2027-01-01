import type { BotProfile } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { LibraryProfile } from '../../src/components/bots/library/library-profile'
import { PublicBotRuns } from '../../src/components/bots-library/public-bot-runs'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))
jest.mock('../../src/lib/avatar/avatar-image', () => ({ avatarImageOf: jest.fn(), coverImageOf: jest.fn() }))

const PROFILE = `/api/bots/${BOT_ID}/profile`
const SNAPSHOT = `${PROFILE}/snapshot`
const UPDATED = '2026-12-20T10:00:00.000Z'
const profile = (rest: Partial<BotProfile> = {}, snapshot: Partial<BotProfile['snapshot']> = {}): BotProfile => ({
  botId: BOT_ID,
  published: true,
  publishedAt: UPDATED,
  anonymous: false,
  description: '',
  image: null,
  coverImage: null,
  coverColor: null,
  review: 'none',
  reviewReason: null,
  reviewRequired: false,
  blockedReason: null,
  blocked: false,
  mayPublish: true,
  mayPublishReason: null,
  public: true,
  blockedBy: null,
  authorName: 'Ann Smith',
  imagesAvailable: true,
  hideRuns: false,
  autoUpdate: true,
  channels: [],
  snapshot: {
    publicAt: UPDATED,
    waitingAt: null,
    differences: [],
    rejectedReason: null,
    hiddenRuns: 0,
    automatic: false,
    locked: false,
    ...snapshot
  },
  ...rest
})
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('what the library shows of a bot, in the cabinet (I-199)', () => {
  it('says that the library shows the bot as it is saved, and offers no button, while nothing differs', () => {
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile()} />)

    expect(screen.getByTestId('snapshot-made')).toHaveTextContent(
      'The library shows the bot as it was on 20 December 2026.'
    )
    expect(screen.getByTestId('snapshot-upToDate')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Update in the library' })).toBeNull()
  })

  it('says what differs, in plain words, and updates the snapshot by the press, which shows what the API answered', async () => {
    const asked = stubApi({ [`POST ${SNAPSHOT}`]: () => json(profile({ description: 'New words' })) })
    renderIn(
      'en',
      <LibraryProfile botId={BOT_ID} initial={profile({}, { differences: ['name', 'description', 'templates'] })} />
    )

    const list = within(screen.getByTestId('snapshot-differs'))
    expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'the name',
      'the description of the profile',
      'the post templates'
    ])
    expect(screen.queryByTestId('update-review-required')).toBeNull()
    press('Update in the library')

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'POST', path: SNAPSHOT, body: undefined }])
    })
    expect(await screen.findByTestId('snapshot-upToDate')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Update in the library' })).toBeNull()
  })

  it('tells that an admin reads the update first before the press, where the review of the updates is on', () => {
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ reviewRequired: true }, { differences: ['tags'], hiddenRuns: 2 })}
      />
    )

    expect(screen.getByTestId('update-review-required')).toHaveTextContent('An admin reads the update first.')
    expect(screen.getByRole('button', { name: 'Update in the library' })).toBeEnabled()
    expect(screen.queryByTestId('snapshot-take-back')).toBeNull()
  })

  it('locks the button while an update waits, says why and what waits, and offers to take the update back (I-211)', () => {
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile(
          { reviewRequired: true },
          { differences: ['tags'], waitingAt: '2026-12-21T10:00:00.000Z', hiddenRuns: 2, locked: true }
        )}
      />
    )

    expect(screen.getByTestId('snapshot-waiting')).toHaveTextContent(
      'An admin reads your update of 21 December 2026 first'
    )
    expect(screen.getByTestId('update-locked')).toHaveTextContent('is locked while an admin reads an update')
    expect(screen.queryByTestId('update-review-required')).toBeNull()
    expect(screen.getByRole('button', { name: 'Update in the library' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Take back the update' })).toBeEnabled()
    expect(screen.getByTestId('snapshot-hidden-runs')).toHaveTextContent(
      '2 posts of the bot since it was published are not shown'
    )
    expect(screen.getByTestId('snapshot-waiting').parentElement?.textContent).not.toMatch(/rule|tag of|unpaid/i)
  })

  it('keeps the button, locked with its reason, while an update waits and nothing differs from it any more', () => {
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({}, { differences: [], waitingAt: '2026-12-21T10:00:00.000Z', locked: true })}
      />
    )

    expect(screen.getByTestId('update-locked')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Update in the library' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Take back the update' })).toBeEnabled()
  })

  it('takes the update back by the button, shows what the API answered, and frees the button', async () => {
    const asked = stubApi({
      [`DELETE ${SNAPSHOT}`]: () => json(profile({}, { differences: ['tags'], waitingAt: null, locked: false }))
    })
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({}, { differences: ['tags'], waitingAt: '2026-12-21T10:00:00.000Z', locked: true })}
      />
    )

    press('Take back the update')

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'DELETE', path: SNAPSHOT, body: undefined }])
    })
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Take back the update' })).toBeNull()
    })
    expect(screen.queryByTestId('snapshot-waiting')).toBeNull()
    expect(screen.getByRole('button', { name: 'Update in the library' })).toBeEnabled()
  })

  it('says so when the API refuses a taking back because no update waits (the update was decided meanwhile)', async () => {
    stubApi({
      [`DELETE ${SNAPSHOT}`]: () => json({ code: 'no_update_waiting', message: 'Nothing waits' }, 409)
    })
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({}, { differences: ['tags'], waitingAt: '2026-12-21T10:00:00.000Z', locked: true })}
      />
    )

    press('Take back the update')

    expect(await screen.findByText(/No update of this bot waits for an admin/)).toBeVisible()
  })

  it('locks a first publishing that waits too, with no taking back here: the switch takes the request back', () => {
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile(
          { public: false },
          { publicAt: null, waitingAt: '2026-12-21T10:00:00.000Z', differences: ['tags'], locked: true }
        )}
      />
    )

    expect(screen.getByRole('button', { name: 'Update in the library' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Take back the update' })).toBeNull()
  })

  it('reads the reason of a rejected update, and a first publishing that waits says so', () => {
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({}, { rejectedReason: 'Not about news', differences: ['tags'] })}
      />
    )
    expect(screen.getByRole('alert')).toHaveTextContent('An admin rejected your last update: Not about news.')
  })

  it('shows a first publishing that waits with no public snapshot, and nothing for a bot that is not in the library', () => {
    const { unmount } = renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ public: false }, { publicAt: null, waitingAt: '2026-12-21T10:00:00.000Z' })}
      />
    )
    expect(screen.getByTestId('snapshot-waiting')).toHaveTextContent(
      'An admin reads your bot of 21 December 2026 first.'
    )
    unmount()

    renderIn(
      'en',
      <LibraryProfile botId={BOT_ID} initial={profile({ published: false, public: false }, { publicAt: null })} />
    )
    expect(screen.queryByTestId('snapshot-made')).toBeNull()
    expect(screen.queryByTestId('hide-runs')).toBeNull()
  })

  it('tells that the bot is not in the library when the press comes late', async () => {
    stubApi({ [`POST ${SNAPSHOT}`]: () => refusal('bot_not_published', 409) })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile({}, { differences: ['name'] })} />)

    press('Update in the library')

    expect(await screen.findByText(/is not in the bots library, so there is nothing to update there/)).toBeVisible()
  })

  it('is written in the three languages', () => {
    for (const [locale, button, hide] of [
      ['uk', 'Оновити в бібліотеці', 'Не показувати історію запусків на публічній сторінці'],
      ['ru', 'Обновить в библиотеке', 'Не показывать историю запусков на публичной странице']
    ] as const) {
      const { unmount } = renderIn(
        locale,
        <LibraryProfile botId={BOT_ID} initial={profile({}, { differences: ['name', 'gathers'] })} />
      )
      expect(screen.getByRole('button', { name: button })).toBeVisible()
      expect(screen.getByLabelText(hide)).toBeVisible()
      unmount()
    }
  })

  it('hides and shows the history at once, with its own checkbox that needs no update, and says what it is for', async () => {
    const asked = stubApi({ [`PUT ${PROFILE}`]: () => json(profile({ hideRuns: true })) })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile()} />)

    const box = within(screen.getByTestId('hide-runs'))
    expect(box.getByText(/We recommend to leave the history open/)).toBeVisible()
    fireEvent.click(box.getByLabelText('Do not show the history of runs on the public page'))

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { hideRuns: true } }])
    })
    expect(await screen.findByLabelText('Do not show the history of runs on the public page')).toBeChecked()
  })

  it('switches the update by itself off and on with its own checkbox, which is on by default, and says what it does', async () => {
    const asked = stubApi({ [`PUT ${PROFILE}`]: () => json(profile({ autoUpdate: false })) })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile()} />)

    const box = within(screen.getByTestId('auto-update'))
    const label = 'Update the bot in the library by itself when its runs find new sources'
    expect(box.getByLabelText(label)).toBeChecked()
    expect(box.getByText(/On by default\. When the only changes since the last update/)).toBeVisible()
    fireEvent.click(box.getByLabelText(label))

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { autoUpdate: false } }])
    })
    expect(await screen.findByLabelText(label)).not.toBeChecked()
  })

  it('offers the checkbox only for a bot that is in the library', () => {
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile({ published: false, public: false })} />)

    expect(screen.queryByTestId('auto-update')).toBeNull()
  })

  it.each([
    ['en', 'This change is an automatic one: new sources that the runs of the bot found. Updating by itself is off'],
    ['uk', 'Ця зміна автоматична: нові джерела, які знайшли запуски бота. Самостійне оновлення вимкнено'],
    [
      'ru',
      'Это изменение автоматическое: новые источники, которые нашли запуски бота. Самостоятельное обновление выключено'
    ]
  ] as const)(
    'says in %s that the change that waits is an automatic one when the update by itself is off',
    (locale, words) => {
      renderIn(
        locale,
        <LibraryProfile
          botId={BOT_ID}
          initial={profile({ autoUpdate: false }, { differences: ['sources'], automatic: true, hiddenRuns: 1 })}
        />
      )

      expect(screen.getByTestId('snapshot-automatic')).toHaveTextContent(words)
      expect(screen.getByTestId('snapshot-hidden-runs')).toBeVisible()
    }
  )

  it('says that a change by hand keeps the automatic ones with it while the update by itself is on, and says nothing when it is off', () => {
    const { unmount } = renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ autoUpdate: true }, { differences: ['sources', 'name'], automatic: false })}
      />
    )
    expect(screen.getByTestId('snapshot-automatic')).toHaveTextContent(
      'Updating by itself is on, but a change of yours waits for the button, and new sources that the bot found wait with it'
    )
    unmount()

    const second = renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ autoUpdate: false }, { differences: ['name'], automatic: false })}
      />
    )
    expect(screen.queryByTestId('snapshot-automatic')).toBeNull()
    second.unmount()

    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ autoUpdate: true }, { differences: ['sources'], automatic: true })}
      />
    )
    expect(screen.getByTestId('snapshot-automatic')).toHaveTextContent('The library takes it by itself')
  })
})

describe('the runs on the public page (I-199)', () => {
  const runs = [
    { day: '2026-12-23T00:00:00.000Z', found: 12, taken: 4, post: ['Now'], earlier: false },
    { day: '2026-12-22T00:00:00.000Z', found: 3, taken: 1, post: ['Before'], earlier: true }
  ]

  it('marks a run of an earlier version, so that its post is not taken for one of the settings shown', () => {
    renderIn('en', <PublicBotRuns runs={runs} />)

    const marks = screen.getAllByTestId('public-bot-run-earlier')
    expect(marks).toHaveLength(1)
    expect(marks[0]).toHaveTextContent('Earlier version')
    expect(screen.getAllByTestId('public-bot-run')[1]).toContainElement(marks[0] ?? null)
  })

  it.each([
    ['en', 'The author does not show the history of runs.', 'Earlier version'],
    ['uk', 'Автор не показує історію запусків.', 'Попередня версія'],
    ['ru', 'Автор не показывает историю запусков.', 'Прежняя версия']
  ] as const)(
    'says that the author hides the history, and marks the earlier version, in %s',
    (locale, hidden, earlier) => {
      const { unmount } = renderIn(locale, <PublicBotRuns runs={[]} hidden />)
      expect(screen.getByTestId('public-bot-runs-hidden')).toHaveTextContent(hidden)
      expect(screen.queryByTestId('public-bot-run')).toBeNull()
      unmount()
      renderIn(locale, <PublicBotRuns runs={runs} />)
      expect(screen.getByTestId('public-bot-run-earlier')).toHaveTextContent(earlier)
    }
  )
})
