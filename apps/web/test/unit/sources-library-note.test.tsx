import type { BotProfile } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { SourcesLibraryNote } from '../../src/components/bots/library/sources-library-note'
import { json, stubApi } from './api-stub'
import { BOT_ID } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const profile = (published: boolean, differences: BotProfile['snapshot']['differences'], locked = false): BotProfile =>
  ({
    botId: BOT_ID,
    published,
    snapshot: { publicAt: null, waitingAt: null, differences, rejectedReason: null, hiddenRuns: 0, locked }
  }) as BotProfile

describe('the sources of a bot and its snapshot in the library (I-199)', () => {
  it('says that the library shows the old sources, and updates the bot there by the button', async () => {
    const asked = stubApi({ [`POST /api/bots/${BOT_ID}/profile/snapshot`]: () => json(profile(true, [])) })
    renderIn('en', <SourcesLibraryNote botId={BOT_ID} profile={profile(true, ['sources'])} />)

    expect(screen.getByTestId('sources-library-note')).toHaveTextContent(
      'still shows the sources of this bot as they were'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Update in the library' }))

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'POST', path: `/api/bots/${BOT_ID}/profile/snapshot`, body: undefined }])
    })
    await waitFor(() => {
      expect(screen.queryByTestId('sources-library-note')).toBeNull()
    })
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('locks the button while an update waits for an admin, and says why', () => {
    renderIn('en', <SourcesLibraryNote botId={BOT_ID} profile={profile(true, ['sources'], true)} />)

    expect(screen.getByRole('button', { name: 'Update in the library' })).toBeDisabled()
    expect(screen.getByTestId('sources-update-locked')).toHaveTextContent('is locked while an admin reads an update')
  })

  it('says nothing where the bot is not in the library, or the sources are what the library shows', () => {
    const { unmount } = renderIn('en', <SourcesLibraryNote botId={BOT_ID} profile={profile(false, ['sources'])} />)
    expect(screen.queryByTestId('sources-library-note')).toBeNull()
    unmount()
    renderIn('en', <SourcesLibraryNote botId={BOT_ID} profile={profile(true, ['name'])} />)
    expect(screen.queryByTestId('sources-library-note')).toBeNull()
  })

  it.each([
    ['uk', 'Бібліотека досі показує джерела цього бота'],
    ['ru', 'Библиотека пока показывает источники этого бота']
  ] as const)('is written in %s', (locale, words) => {
    renderIn(locale, <SourcesLibraryNote botId={BOT_ID} profile={profile(true, ['sources'])} />)
    expect(screen.getByTestId('sources-library-note')).toHaveTextContent(words)
  })
})
