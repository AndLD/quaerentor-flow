import type { BotProfile } from '@quaerentor/contracts'
import type { ReactElement } from 'react'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { LibraryProfile } from '../../src/components/bots/library/library-profile'
import { TagsForm } from '../../src/components/bots/library/tags-form'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
const mockAvatar = jest.fn()
const mockCover = jest.fn()

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))
jest.mock('../../src/lib/avatar/avatar-image', () => ({
  avatarImageOf: (file: Blob) => mockAvatar(file) as Promise<string>,
  coverImageOf: (file: Blob) => mockCover(file) as Promise<string>
}))

const PROFILE = `/api/bots/${BOT_ID}/profile`
const profile = (rest: Partial<BotProfile> = {}): BotProfile => ({
  botId: BOT_ID,
  published: false,
  publishedAt: null,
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
  public: false,
  blockedBy: null,
  authorName: 'Ann Smith',
  imagesAvailable: true,
  hideRuns: false,
  autoUpdate: true,
  channels: [],
  snapshot: {
    publicAt: null,
    waitingAt: null,
    differences: [],
    rejectedReason: null,
    hiddenRuns: 0,
    automatic: false,
    locked: false
  },
  ...rest
})
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('the tags in the settings of a bot (task 25.2)', () => {
  const form = (suggested: string[] = ['news', 'sport', 'ukraine']): ReactElement => (
    <TagsForm bot={{ ...richBot, configuration: { ...richBot.configuration, tags: ['News'] } }} suggested={suggested} />
  )

  it('adds a tag typed or suggested, takes one away, and saves them with the settings of the bot', async () => {
    const asked = stubApi({
      [`PUT /api/bots/${BOT_ID}`]: () =>
        json({ ...richBot, version: 4, configuration: { ...richBot.configuration, tags: ['Sport', 'ukraine'] } })
    })
    renderIn('en', form())

    expect(screen.getByRole('list', { name: 'The tags of this bot' })).toHaveTextContent('News')
    expect(screen.getByRole('button', { name: '+ sport' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ news' })).toBeNull()
    press('Remove the tag “News”')
    fireEvent.change(screen.getByLabelText('New tag'), { target: { value: 'Sport' } })
    fireEvent.keyDown(screen.getByLabelText('New tag'), { key: 'Enter' })
    press('+ ukraine')
    expect(screen.getByLabelText('New tag')).toHaveValue('')
    press('Save')

    expect(await screen.findByRole('status')).toHaveTextContent('Saved. The next run uses it.')
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ body: { version: 3, configuration: { tags: ['Sport', 'ukraine'] } } })
  })

  it('says what is wrong with a tag on its field, and keeps what was typed', () => {
    stubApi({})
    renderIn('en', form())
    const field = screen.getByLabelText('New tag')

    fireEvent.change(field, { target: { value: 'news' } })
    press('Add')
    expect(field).toHaveAccessibleDescription('The bot has this tag already.')
    expect(field).toHaveValue('news')

    fireEvent.change(field, { target: { value: 'https://t.me/x' } })
    press('Add')
    expect(field).toHaveAccessibleDescription(/A tag is letters, digits, spaces/)
  })

  it('shows the suggestions that hold what is typed, and none that the bot has', () => {
    stubApi({})
    renderIn('en', form(['news', 'newsletter', 'sport']))

    expect(screen.getAllByRole('button', { name: /^\+ / })).toHaveLength(2)
    fireEvent.change(screen.getByLabelText('New tag'), { target: { value: 'letter' } })
    expect(screen.getAllByRole('button', { name: /^\+ / }).map((button) => button.textContent)).toEqual([
      '+ newsletter'
    ])
  })

  it('has the switch of a draft where the bot has none, as the other editors do', () => {
    stubApi({})
    renderIn('en', form())

    expect(screen.getByTestId('save-as-draft')).toBeInTheDocument()
  })
})

describe('the tags field of the settings (task 25.2)', () => {
  const tagged = (tags: string[]): ReactElement => (
    <TagsForm bot={{ ...richBot, configuration: { ...richBot.configuration, tags } }} suggested={['news']} />
  )

  it('does nothing for Enter on an empty field or another key, and keeps the field off for a bot that has all the tags it may have', () => {
    stubApi({})
    const { unmount } = renderIn('en', tagged(['News']))
    const field = screen.getByLabelText('New tag')

    fireEvent.keyDown(field, { key: 'Enter' })
    fireEvent.change(field, { target: { value: 'sport' } })
    fireEvent.keyDown(field, { key: 'a' })
    expect(screen.getByRole('list', { name: 'The tags of this bot' })).toHaveTextContent('News')
    expect(screen.queryByText('sport', { selector: 'span' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled()
    unmount()

    const full = Array.from({ length: 10 }, (_unused, index) => `tag ${String(index)}`)
    renderIn('en', tagged(full))
    expect(screen.getByLabelText('New tag')).toBeDisabled()
    expect(screen.queryByRole('button', { name: /^\+ / })).toBeNull()
  })

  it('says a bot has at most ten tags, where the tenth was added and another is typed', () => {
    stubApi({})
    const nine = Array.from({ length: 9 }, (_unused, index) => `tag ${String(index)}`)
    renderIn('en', tagged(nine))

    fireEvent.change(screen.getByLabelText('New tag'), { target: { value: 'tenth' } })
    press('Add')
    fireEvent.change(screen.getByLabelText('New tag'), { target: { value: 'eleventh' } })
    fireEvent.keyDown(screen.getByLabelText('New tag'), { key: 'Enter' })

    expect(screen.getByLabelText('New tag')).toHaveAccessibleDescription('A bot has at most 10 tags.')
  })

  it('says there are none for a bot without tags', () => {
    stubApi({})
    renderIn('en', tagged([]))

    expect(screen.getByText('The bot has no tags yet.')).toBeVisible()
  })
})

describe('the public profile of a bot in the cabinet (task 25.2)', () => {
  it('asks what everyone will see before the first publishing, names the author, and publishes after the user agrees', async () => {
    const asked = stubApi({
      [`PUT ${PROFILE}`]: () =>
        json(profile({ published: true, publishedAt: '2026-12-24T10:00:00.000Z', public: true }))
    })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile()} />)

    fireEvent.click(screen.getByLabelText('Publish to the bots library'))
    const panel = screen.getByTestId('first-publishing')
    expect(asked).toEqual([])
    expect(panel).toHaveTextContent('the values of your secrets, your keys and your tokens')
    // What the author is told of what is shown and copied (I-193): the data requests, a key outside a secret, the sources that are not private
    expect(panel).toHaveTextContent('its fixed items and their data requests, as you typed them')
    expect(screen.getByTestId('first-typed')).toHaveTextContent('A key typed outside a secret would be public')
    expect(screen.getByTestId('first-sources')).toHaveTextContent(
      'Every source of the bot that you have not marked private is public'
    )
    expect(panel).toHaveTextContent('Whoever copies the bot gets all of it but your secrets')
    // The last posts are shown as the channel got them, fixed lines and the news of own sources included: both lists say it
    expect(panel).toHaveTextContent('its last posts, as its channel got them')
    expect(panel).toHaveTextContent('the news of your own sources that stand in them')
    expect(panel).not.toHaveTextContent('and its fixed lines')
    expect(panel).not.toHaveTextContent('your own sources, and its drafts')
    expect(panel).toHaveTextContent('The author shown is “Ann Smith” with your avatar')
    fireEvent.click(within(panel).getByRole('button', { name: 'Publish' }))

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { published: true } }])
    })
    expect(await screen.findByText('The bot is in the library: everyone can see it.')).toBeInTheDocument()
    expect(screen.queryByTestId('first-publishing')).toBeNull()
  })

  it('does not ask again once the bot was published, and takes it out at once', async () => {
    const asked = stubApi({ [`PUT ${PROFILE}`]: () => json(profile({ publishedAt: '2026-12-24T10:00:00.000Z' })) })
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ published: true, publishedAt: '2026-12-24T10:00:00.000Z', public: true })}
      />
    )

    fireEvent.click(screen.getByLabelText('Publish to the bots library'))

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { published: false } }])
    })
    expect(screen.queryByTestId('first-publishing')).toBeNull()
  })

  it('cancels the first publishing, and refuses it for a user with no name unless the bot is anonymous', async () => {
    const asked = stubApi({ [`PUT ${PROFILE}`]: () => json(profile({ anonymous: true, authorName: null })) })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile({ authorName: null })} />)

    expect(screen.getByRole('link', { name: 'Set a name' })).toHaveAttribute('href', '/en/app/settings')
    fireEvent.click(screen.getByLabelText('Publish to the bots library'))
    expect(within(screen.getByTestId('first-publishing')).getByRole('button', { name: 'Publish' })).toBeDisabled()
    press('Cancel')
    expect(screen.queryByTestId('first-publishing')).toBeNull()

    fireEvent.click(screen.getByLabelText('Publish anonymously, with no name and no avatar'))
    await waitFor(() => {
      expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { anonymous: true } }])
    })
    expect(await screen.findByText('Nothing tells who made the bot, nor that two bots have one author.')).toBeVisible()
  })

  describe('the review before the library (task 25.10)', () => {
    it('says before the first publishing that an admin reads the bot first, and asks for a review instead of publishing', async () => {
      const asked = stubApi({
        [`PUT ${PROFILE}`]: () =>
          json(
            profile({
              published: true,
              publishedAt: '2026-12-24T10:00:00.000Z',
              review: 'waiting',
              reviewRequired: true
            })
          )
      })
      renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile({ reviewRequired: true })} />)

      expect(screen.getByTestId('review-required')).toHaveTextContent(
        'An admin reads a bot before it is in the library'
      )
      fireEvent.click(screen.getByLabelText('Publish to the bots library'))
      const panel = screen.getByTestId('first-publishing')
      expect(screen.queryByTestId('review-required')).toBeNull()
      expect(within(panel).getByTestId('first-review')).toHaveTextContent(
        'It is in the library only after they approve it'
      )
      expect(within(panel).queryByRole('button', { name: 'Publish' })).toBeNull()
      fireEvent.click(within(panel).getByRole('button', { name: 'Ask for a review' }))

      await waitFor(() => {
        expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { published: true } }])
      })
      // The bot waits: it is not told to be in the library, and its owner can take the request back
      expect(await screen.findByText('The bot waits for a review.')).toBeInTheDocument()
      expect(screen.queryByText('The bot is in the library: everyone can see it.')).toBeNull()
      expect(screen.getByTestId('review-waiting')).toHaveTextContent('You can take the request back at any time.')
    })

    it('says nothing of a review where none holds, so that the first publishing reads as before', () => {
      stubApi({})
      renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile()} />)

      expect(screen.queryByTestId('review-required')).toBeNull()
      fireEvent.click(screen.getByLabelText('Publish to the bots library'))
      expect(screen.queryByTestId('first-review')).toBeNull()
      expect(within(screen.getByTestId('first-publishing')).getByRole('button', { name: 'Publish' })).toBeEnabled()
    })

    it('takes the request back, which switches the bot off', async () => {
      const asked = stubApi({ [`PUT ${PROFILE}`]: () => json(profile({ review: 'none' })) })
      renderIn(
        'en',
        <LibraryProfile
          botId={BOT_ID}
          initial={profile({ published: true, publishedAt: '2026-12-24T10:00:00.000Z', review: 'waiting' })}
        />
      )

      press('Take the request back')

      await waitFor(() => {
        expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { published: false } }])
      })
      expect(screen.queryByTestId('review-waiting')).toBeNull()
    })

    it('reads the reason of a rejection, and asks again after the bot is changed', async () => {
      const asked = stubApi({
        [`PUT ${PROFILE}`]: () =>
          json(profile({ published: true, publishedAt: '2026-12-24T10:00:00.000Z', review: 'waiting' }))
      })
      renderIn(
        'en',
        <LibraryProfile
          botId={BOT_ID}
          initial={profile({
            published: true,
            publishedAt: '2026-12-24T10:00:00.000Z',
            review: 'rejected',
            reviewReason: 'Too thin'
          })}
        />
      )

      expect(screen.getByRole('alert')).toHaveTextContent('An admin rejected the bot: Too thin')
      press('Ask again')

      await waitFor(() => {
        expect(asked).toEqual([{ method: 'PUT', path: PROFILE, body: { published: true } }])
      })
      expect(await screen.findByTestId('review-waiting')).toBeInTheDocument()
      expect(screen.queryByTestId('review-rejected')).toBeNull()
    })

    it('is written in the three languages', () => {
      stubApi({})
      for (const [locale, text] of [
        ['uk', 'Адміністратор читає бота'],
        ['ru', 'Администратор читает бота']
      ] as const) {
        const { unmount } = renderIn(
          locale,
          <LibraryProfile botId={BOT_ID} initial={profile({ reviewRequired: true })} />
        )
        expect(screen.getByTestId('review-required')).toHaveTextContent(text)
        unmount()
      }
    })
  })

  it('tells why the bot is not seen, and cannot be switched on while an admin blocks it', () => {
    stubApi({})
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ blocked: true, blockedReason: 'Spam', blockedBy: 'bot-blocked' })}
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent('An admin blocked this bot: Spam')
    expect(screen.getByLabelText('Publish to the bots library')).toBeDisabled()
  })

  it.each([
    [
      'user-may-not-publish',
      { mayPublish: false, mayPublishReason: 'Abuse' },
      'took away your right to publish bots: Abuse'
    ],
    ['account-not-active', {}, 'Your account cannot publish bots now.'],
    ['none', { published: true, review: 'waiting' }, 'waits for an admin’s review'],
    ['none', { published: true, review: 'rejected', reviewReason: 'Too thin' }, 'rejected the bot: Too thin']
  ] as const)('says %s to the owner', (blockedBy, rest, text) => {
    stubApi({})
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ ...rest, blockedBy: blockedBy === 'none' ? null : blockedBy })}
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent(text)
  })

  it('may still switch off a published bot that an admin blocked', () => {
    stubApi({})
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ published: true, blocked: true, blockedReason: null, blockedBy: 'bot-blocked' })}
      />
    )

    expect(screen.getByLabelText('Publish to the bots library')).toBeEnabled()
    expect(screen.getByRole('alert')).toHaveTextContent('no reason given')
  })

  it('saves the description, and a colour of the cover that takes the place of a picture', async () => {
    const answers = [
      profile({ description: 'Daily news', coverImage: '/api/files/bot-images/c.jpg' }),
      profile({ description: 'Daily news', coverColor: 'teal' })
    ]
    const asked = stubApi({ [`PUT ${PROFILE}`]: () => json(answers.shift()) })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile({ coverImage: '/api/files/bot-images/c.jpg' })} />)

    expect(screen.getByText('A picture is the cover now. Choosing a colour takes the picture away.')).toBeVisible()
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Daily news' } })
    press('Save the description')
    await waitFor(() => {
      expect(asked[0]).toMatchObject({ body: { description: 'Daily news' } })
    })
    await screen.findByText('Saved.')
    fireEvent.click(screen.getByLabelText('Teal'))

    await waitFor(() => {
      expect(asked[1]).toMatchObject({ body: { coverColor: 'teal' } })
    })
    expect(screen.getByLabelText('Teal')).toBeChecked()
    expect(screen.getByRole('button', { name: 'No colour' })).toBeEnabled()
  })

  it('draws a chosen file to the size of its place, sends it, and shows the answer; a refused one says so', async () => {
    mockAvatar.mockResolvedValue('AVATAR')
    mockCover.mockResolvedValue('COVER')
    const asked = stubApi({
      [`PUT ${PROFILE}/images/image`]: () => json(profile({ image: '/api/files/bot-images/a.jpg' })),
      [`PUT ${PROFILE}/images/cover`]: () => refusal('image_refused'),
      [`DELETE ${PROFILE}/images/image`]: () => json(profile())
    })
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile()} />)
    const [image, cover] = screen.getAllByLabelText(/Choose a picture/)

    act(() => {
      fireEvent.change(image as HTMLElement, { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })
    })
    await waitFor(() => {
      expect(asked[0]).toEqual({ method: 'PUT', path: `${PROFILE}/images/image`, body: { image: 'AVATAR' } })
    })
    act(() => {
      fireEvent.change(cover as HTMLElement, { target: { files: [new File(['x'], 'b.png', { type: 'image/png' })] } })
    })
    await waitFor(() => {
      expect(asked[1]).toEqual({ method: 'PUT', path: `${PROFILE}/images/cover`, body: { image: 'COVER' } })
    })
    expect(await screen.findByText('This picture cannot be used. Choose another one.')).toBeVisible()

    press('Remove')
    await waitFor(() => {
      expect(asked[2]).toMatchObject({ method: 'DELETE', path: `${PROFILE}/images/image` })
    })
  })

  it('says that a file that is no picture is not one, and sends nothing', async () => {
    mockAvatar.mockRejectedValue(new Error('not an image'))
    const asked = stubApi({})
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile()} />)

    act(() => {
      fireEvent.change(screen.getAllByLabelText(/Choose a picture/)[0] as HTMLElement, {
        target: { files: [new File(['x'], 'a.txt')] }
      })
    })

    expect(await screen.findByText('This file is not a picture.')).toBeVisible()
    expect(asked).toEqual([])
  })

  it('offers the colours alone, and says why, where the service keeps no pictures', () => {
    stubApi({})
    renderIn('en', <LibraryProfile botId={BOT_ID} initial={profile({ imagesAvailable: false })} />)

    expect(screen.getByTestId('no-images')).toHaveTextContent('no file storage is set up')
    expect(screen.queryByLabelText(/Choose a picture/)).toBeNull()
    expect(screen.getByLabelText('Blue')).toBeInTheDocument()
  })

  it('takes the colour of the cover away, and takes each picture away by its own button', async () => {
    const asked = stubApi({
      [`PUT ${PROFILE}`]: () =>
        json(profile({ image: '/api/files/bot-images/a.jpg', coverImage: '/api/files/bot-images/c.jpg' })),
      [`DELETE ${PROFILE}/images/image`]: () => json(profile({ coverImage: '/api/files/bot-images/c.jpg' })),
      [`DELETE ${PROFILE}/images/cover`]: () => json(profile())
    })
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({
          coverColor: 'blue',
          image: '/api/files/bot-images/a.jpg',
          coverImage: '/api/files/bot-images/c.jpg'
        })}
      />
    )

    press('No colour')
    await waitFor(() => {
      expect(asked[0]).toMatchObject({ body: { coverColor: null } })
    })
    await screen.findByText('Saved.')
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0] as HTMLElement)
    await waitFor(() => {
      expect(asked[1]).toMatchObject({ method: 'DELETE', path: `${PROFILE}/images/image` })
    })
    await screen.findAllByText('Saved.')
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' }).at(-1) as HTMLElement)
    await waitFor(() => {
      expect(asked[2]).toMatchObject({ method: 'DELETE', path: `${PROFILE}/images/cover` })
    })
  })

  it('shows no picture for a file that cannot be read, and a choice of none changes nothing', () => {
    const asked = stubApi({})
    renderIn(
      'en',
      <LibraryProfile
        botId={BOT_ID}
        initial={profile({ image: '/api/files/bot-images/lost.jpg', coverImage: '/api/files/bot-images/c.jpg' })}
      />
    )
    const [lost] = document.querySelectorAll('img')

    fireEvent.error(lost as HTMLImageElement)
    expect(document.querySelectorAll('img')).toHaveLength(1)
    fireEvent.change(screen.getAllByLabelText(/Choose another/)[0] as HTMLElement, { target: { files: [] } })
    expect(asked).toEqual([])
  })
})
