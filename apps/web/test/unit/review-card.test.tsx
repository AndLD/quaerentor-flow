import { DIGEST_CHANNEL, type ReviewBlock, type Run, type RunDetail } from '@quaerentor/contracts'
import type { ReactElement } from 'react'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import { messages } from '../../src/i18n/messages'
import { ReviewCard } from '../../src/components/bots/runs/review-card'
import { RunFacts } from '../../src/components/bots/runs/run-facts'
import { RunPosts } from '../../src/components/bots/runs/run-posts'
import { RunSummary } from '../../src/components/bots/runs/run-summary'
import { WaitingCard } from '../../src/components/bots/runs/waiting-card'
import { changedDrafts, editsOf, withLine, withLineAfter, withoutLine, wrapped } from '../../src/lib/bots/review-draft'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const RUN_ID = '00000000-0000-4000-8000-0000000000c1'
const AT = '2026-12-12T09:00:00.000Z'
const UNTIL = '2026-12-13T09:00:00.000Z'
const PATH = `/api/bots/${BOT_ID}/runs/${RUN_ID}/review`
const stage = { state: 'done', attempts: 1 } as const

const post: RunDetail['posts'][number] = {
  destinationId: 'main',
  channel: '@news',
  state: 'pending',
  messages: [{ kind: 'text', body: '<b>News</b>\nFirst', sent: false, unknown: false }],
  blocks: [
    { kind: 'lines', lines: ['<b>News</b>'] },
    { kind: 'quote', heading: '<b>Economy</b>', lines: ['First'] }
  ]
}
const RULES = { waitHours: 24, atEnd: 'drop', freeItems: false, itemsFreed: false, byWait: false } as const
const WAITING = { ...RULES, state: 'waiting', expiresAt: UNTIL, edited: false } as const
const run: Run = {
  id: RUN_ID,
  botId: BOT_ID,
  trigger: 'scheduled',
  state: 'awaiting_review',
  botVersion: 1,
  stages: { search: stage, writing: stage, publishing: { state: 'waiting', attempts: 0 } },
  review: WAITING,
  createdAt: AT,
  updatedAt: AT
}

const card = (): ReactElement => (
  <ReviewCard botId={BOT_ID} runId={RUN_ID} posts={[post]} review={WAITING} timeZone="UTC" />
)
const previewOf = (body: string): Response =>
  json({ posts: [{ destinationId: 'main', messages: [{ kind: 'text', body }] }] })

beforeEach(() => {
  jest.clearAllMocks()
})

describe('the review of a post that waits', () => {
  it('shows the post as the channel will show it, with the count of its messages and until when it waits', () => {
    renderIn('en', card())

    expect(screen.getByRole('heading', { name: '@news' })).toBeVisible()
    expect(screen.getByText('1 message')).toBeVisible()
    expect(screen.getByText(/It waits until Dec 13, 2026/)).toBeVisible()
    expect(screen.getAllByText('First', { exact: false }).length).toBeGreaterThan(0)
  })

  it('previews the text as it is typed, from the service, and shows the new count of messages', async () => {
    const asked = stubApi({ [`POST ${PATH}/preview`]: () => previewOf('Changed') })
    renderIn('en', card())

    fireEvent.change(screen.getByLabelText('Part 1, line 1'), { target: { value: 'Changed' } })

    await waitFor(() => {
      expect(asked.map(({ path }) => path)).toEqual([`${PATH}/preview`])
    })
    expect(asked[0]?.body).toEqual({
      edits: [
        {
          destinationId: 'main',
          blocks: [
            { kind: 'lines', lines: ['Changed'] },
            { kind: 'quote', heading: '<b>Economy</b>', lines: ['First'] }
          ]
        }
      ]
    })
    expect((await screen.findAllByText('Changed')).length).toBeGreaterThan(1)
  })

  it('wraps the selected text in a tag of the toolbar, and a link in an escaped address', async () => {
    renderIn('en', card())
    const line = screen.getByLabelText<HTMLTextAreaElement>('Part 1, line 1')
    line.setSelectionRange(3, 7)
    fireEvent.select(line)

    fireEvent.click(screen.getAllByRole('button', { name: 'Italic' })[0] as HTMLElement)
    expect(line.value).toBe('<b><i>News</i></b>')

    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve))
    })
    line.setSelectionRange(0, 0)
    fireEvent.select(line)
    jest.spyOn(window, 'prompt').mockReturnValue('https://a.example/?x=1&y="2"')
    fireEvent.click(screen.getAllByRole('button', { name: 'Link' })[0] as HTMLElement)
    expect(line.value).toBe('<a href="https://a.example/?x=1&amp;y=&quot;2&quot;"></a><b><i>News</i></b>')
  })

  it('puts a link in only when the user gives an address', () => {
    renderIn('en', card())
    const line = screen.getByLabelText<HTMLTextAreaElement>('Part 1, line 1')
    const ask = jest.spyOn(window, 'prompt')

    ask.mockReturnValueOnce(null).mockReturnValueOnce('  ')
    fireEvent.click(screen.getAllByRole('button', { name: 'Link' })[0] as HTMLElement)
    fireEvent.click(screen.getAllByRole('button', { name: 'Link' })[0] as HTMLElement)

    expect(line.value).toBe('<b>News</b>')
  })

  it('adds a line after another and takes one out, and keeps a line a line', () => {
    renderIn('en', card())

    fireEvent.click(screen.getAllByRole('button', { name: 'Add a line' })[0] as HTMLElement)
    expect(screen.getAllByLabelText(/^Part 1, line/)).toHaveLength(2)
    fireEvent.change(screen.getByLabelText('Part 1, line 2'), { target: { value: 'a\nb' } })
    expect(screen.getByLabelText<HTMLTextAreaElement>('Part 1, line 2').value).toBe('a b')
    fireEvent.click(screen.getByRole('button', { name: 'Remove line 2' }))
    expect(screen.getAllByLabelText(/^Part 1, line/)).toHaveLength(1)
  })

  it('asks once before it publishes, then sends the edits it made and the post as it is for the rest', async () => {
    const asked = stubApi({
      [`POST ${PATH}/preview`]: () => previewOf('Changed'),
      [`POST ${PATH}/publish`]: () => json({ queued: true })
    })
    renderIn('en', card())
    fireEvent.change(screen.getByLabelText('Part 1, line 1'), { target: { value: 'Changed' } })

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    expect(screen.getByText(/Publish this post now/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, publish it' }))

    await waitFor(() => {
      expect(asked.at(-1)?.path).toBe(`${PATH}/publish`)
    })
    expect(asked.at(-1)?.body).toMatchObject({ edits: [{ destinationId: 'main' }] })
    expect(await screen.findByText(/Asked to publish it/)).toBeVisible()
    expect(mockRouter.refresh).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull()
  })

  it('discards after one question, and leaves the question when the user says not yet', async () => {
    const asked = stubApi({ [`POST ${PATH}/discard`]: () => json(run) })
    renderIn('en', card())

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Not yet' }))
    expect(screen.getByRole('button', { name: 'Publish' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, discard it' }))

    await waitFor(() => {
      expect(asked.map(({ path }) => path)).toEqual([`${PATH}/discard`])
    })
    expect(await screen.findByText('The post was discarded.')).toBeVisible()
  })

  it('keeps the card and says why when the post cannot go out for another reason, such as no live channel', async () => {
    stubApi({ [`POST ${PATH}/publish`]: () => refusal('review_no_live_channel', 409) })
    renderIn('en', card())

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, publish it' }))

    expect(await screen.findByText(/is live now/)).toBeVisible()
    expect(mockRouter.refresh).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Publish' })).toBeVisible()
  })

  it('shows the private chat by its name, a channel that the preview left out as written, and a post that came later', () => {
    const digest = { ...post, destinationId: 'digest', channel: DIGEST_CHANNEL }
    const { rerender } = renderIn(
      'en',
      <ReviewCard botId={BOT_ID} runId={RUN_ID} posts={[post]} review={WAITING} timeZone="UTC" />
    )
    expect(screen.getByRole('heading', { name: '@news' })).toBeVisible()

    rerender(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <ReviewCard botId={BOT_ID} runId={RUN_ID} posts={[post, digest]} review={WAITING} timeZone="UTC" />
      </NextIntlClientProvider>
    )

    expect(screen.getByRole('heading', { name: 'Your private chat' })).toBeVisible()
    expect(screen.getAllByText('1 message')).toHaveLength(2)
  })

  it('shows what was written of a post that the preview does not answer for', async () => {
    stubApi({
      [`POST ${PATH}/preview`]: () =>
        json({ posts: [{ destinationId: 'other', messages: [{ kind: 'text', body: 'x' }] }] })
    })
    renderIn('en', card())

    fireEvent.change(screen.getByLabelText('Part 1, line 1'), { target: { value: 'Changed' } })

    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull()
    })
    expect(screen.getByText('1 message')).toBeVisible()
  })

  it('says that the post was decided meanwhile, changing nothing, and refreshes to show what became of it', async () => {
    stubApi({ [`POST ${PATH}/publish`]: () => refusal('review_decided', 409) })
    renderIn('en', card())

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, publish it' }))

    expect(await screen.findByText(/already/)).toBeVisible()
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('refuses to publish while the service refuses the text, and says why', async () => {
    stubApi({ [`POST ${PATH}/preview`]: () => refusal('review_edit_refused') })
    renderIn('en', card())

    fireEvent.change(screen.getByLabelText('Part 1, line 1'), { target: { value: 'a < b' } })

    expect(await screen.findByText(/cannot be sent as it is/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled()
  })

  it('asks before the page is left with a change that was not sent, and not otherwise', () => {
    const { unmount } = renderIn('en', card())
    const leave = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(leave()).toBe(false)

    fireEvent.change(screen.getByLabelText('Part 1, line 1'), { target: { value: 'Changed' } })
    expect(leave()).toBe(true)
    const link = document.body.appendChild(document.createElement('a'))
    link.href = '/en/app/bots'
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    expect(fireEvent.click(link)).toBe(false)
    expect(fireEvent.click(link)).toBe(true)
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Leave this page'))
    unmount()
    expect(leave()).toBe(false)
  })

  it('edits the heading of a topic and a quote with no line left', () => {
    renderIn('en', card())

    fireEvent.change(screen.getByLabelText('Heading of topic 2'), { target: { value: 'Money\n' } })
    expect(screen.getByLabelText<HTMLTextAreaElement>('Heading of topic 2').value).toBe('Money ')
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove line 1' })[1] as HTMLElement)
    expect(screen.queryByLabelText('Part 2, line 1')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Add a line' })).toHaveLength(2)
  })
})

describe('what a run says of its review', () => {
  const decided = (review: NonNullable<Run['review']>): Run => ({ ...run, state: 'published', review })

  it('says, for its user, that a post was published and whether it was changed, discarded or expired', () => {
    const facts = (review: NonNullable<Run['review']>): (() => void) =>
      renderIn('en', <RunFacts run={decided(review)} timeZone="UTC" />).unmount
    const base = { ...RULES, expiresAt: UNTIL, decidedAt: AT, decidedBy: 'u' }

    let unmount = facts({ ...base, state: 'published', edited: true })
    expect(screen.getByText(/You published it/)).toBeVisible()
    expect(screen.getByText('Changed before it was published')).toBeVisible()
    unmount()
    unmount = facts({ ...base, state: 'published', edited: false })
    expect(screen.getByText('Published as it was written')).toBeVisible()
    unmount()
    unmount = facts({ ...base, state: 'discarded', edited: false })
    expect(screen.getByText(/You discarded it/)).toBeVisible()
    unmount()
    facts({ ...RULES, expiresAt: UNTIL, state: 'expired', edited: false })
    expect(screen.getByText('Not reviewed in time: it was dropped and never published')).toBeVisible()
  })

  it('says to an admin that the bot’s user did it, and shows no button of the review', () => {
    renderIn(
      'en',
      <RunFacts
        run={decided({ ...RULES, state: 'discarded', expiresAt: UNTIL, edited: false, decidedAt: AT, decidedBy: 'u' })}
        timeZone="UTC"
        reviewer="user"
      />
    )

    expect(screen.getByText(/The bot’s user discarded it/)).toBeVisible()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('lists a waiting run with until when in the runs and on the bot’s page, and nothing when none waits', () => {
    const { container } = renderIn('en', <RunSummary run={run} timeZone="UTC" />)
    expect(screen.getByText(/Waits for your review until Dec 13, 2026/)).toBeVisible()
    expect(container).toHaveTextContent('Waits for your review')

    renderIn('en', <WaitingCard botId={BOT_ID} runs={[run, { ...run, id: 'r2', review: undefined }]} timeZone="UTC" />)
    expect(screen.getByRole('link', { name: /The post of Dec 12, 2026/ })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/runs/${RUN_ID}`
    )
    expect(screen.getByText('A post waits for your review')).toBeVisible()
  })

  it('shows nothing of a bot with no post that waits', () => {
    const { container } = renderIn(
      'en',
      <WaitingCard botId={BOT_ID} runs={[{ ...run, review: undefined }]} timeZone="UTC" />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('says that a discarded or an expired post is in no channel', () => {
    renderIn(
      'en',
      <RunPosts
        botId={BOT_ID}
        runId={RUN_ID}
        state="discarded"
        preview={false}
        posts={[{ ...post, blocks: undefined }]}
        timeZone="UTC"
      />
    )

    expect(screen.getByText('Discarded: it is in no channel')).toBeVisible()
  })
})

describe('the drafts of a review', () => {
  const first: ReviewBlock = { kind: 'lines', lines: ['a', 'b'] }
  const initial = { main: [first] }

  it('tell what changed, and send only the posts that differ', () => {
    const changed = { main: [withLine(first, 0, 'x')] }

    expect(changedDrafts(initial, initial)).toBe(false)
    expect(changedDrafts(initial, changed)).toBe(true)
    expect(editsOf(initial, initial)).toEqual([])
    expect(editsOf(initial, changed)).toEqual([{ destinationId: 'main', blocks: changed.main }])
  })

  it('wrap a selection, or nothing, in a tag, and keep the lines in order', () => {
    expect(wrapped('hello', 1, 3, '<b>', '</b>')).toEqual({ text: 'h<b>el</b>lo', caret: 10 })
    expect(wrapped('hello', 2, 2, '<i>', '</i>')).toEqual({ text: 'he<i></i>llo', caret: 5 })
    expect(withLineAfter(first, 0).lines).toEqual(['a', '', 'b'])
    expect(withoutLine(first, 0).lines).toEqual(['b'])
  })
})

describe('the rules a post waits under (task 24.4)', () => {
  const rulesOf = (change: Partial<NonNullable<Run['review']>>): NonNullable<Run['review']> => ({
    ...WAITING,
    ...change
  })
  const noExpiry: NonNullable<Run['review']> = { ...WAITING, expiresAt: undefined }

  it('says in the card how long the post waits and what happens then, for each end', () => {
    const { unmount } = renderIn(
      'en',
      <ReviewCard botId={BOT_ID} runId={RUN_ID} posts={[post]} review={WAITING} timeZone="UTC" />
    )
    expect(screen.getByText(/then it is dropped and never published/)).toBeVisible()
    expect(screen.getByText('It waits 24 hours from when it was written.')).toBeVisible()
    expect(screen.getByText('The items of a dropped post stay taken.')).toBeVisible()
    unmount()

    renderIn(
      'uk',
      <ReviewCard
        botId={BOT_ID}
        runId={RUN_ID}
        posts={[post]}
        review={rulesOf({ atEnd: 'publish', waitHours: 3 })}
        timeZone="UTC"
      />
    )
    expect(screen.getByText(/потім його буде опубліковано само/)).toBeVisible()
    expect(screen.getByText(/Чекає 3 години/)).toBeVisible()
    expect(screen.queryByText(/Новини відкинутого допису/)).toBeNull()
  })

  it('says that a post with no expiry waits until its user decides, and that its items are freed when they are', () => {
    const { unmount } = renderIn(
      'en',
      <ReviewCard botId={BOT_ID} runId={RUN_ID} posts={[post]} review={{ ...noExpiry, waitHours: 5 }} timeZone="UTC" />
    )
    expect(screen.getByText(/It has no expiry: it waits until you decide/)).toBeVisible()
    expect(screen.getByText(/You are reminded once after 5 hours/)).toBeVisible()
    unmount()

    renderIn(
      'en',
      <ReviewCard botId={BOT_ID} runId={RUN_ID} posts={[post]} review={rulesOf({ freeItems: true })} timeZone="UTC" />
    )
    expect(screen.getByText(/The items of a dropped post are freed/)).toBeVisible()
  })

  it('tells what became of a post published at the end of its wait, a dropped one with freed items, and the reminder', () => {
    const facts = (review: NonNullable<Run['review']>): (() => void) =>
      renderIn('en', <RunFacts run={{ ...run, state: 'published', review }} timeZone="UTC" />).unmount
    let unmount = facts(rulesOf({ state: 'published', atEnd: 'publish', decidedAt: AT, byWait: true }))
    expect(screen.getByText('Published by itself at the end of its wait, not by a person')).toBeVisible()
    expect(screen.getByText(/published by itself, as it stands/)).toBeVisible()
    unmount()
    unmount = facts(rulesOf({ state: 'expired', freeItems: true, itemsFreed: true, decidedAt: AT }))
    expect(screen.getByText(/Its items were freed/)).toBeVisible()
    unmount()
    unmount()
    // A post that still waits says it in its own card, not among the facts of the run
    facts({ ...noExpiry, remindedAt: AT })
    expect(screen.queryByText(/You were reminded/)).toBeNull()
    unmount()
    renderIn(
      'en',
      <ReviewCard
        botId={BOT_ID}
        runId={RUN_ID}
        posts={[post]}
        review={{ ...noExpiry, remindedAt: AT }}
        timeZone="UTC"
      />
    )
    expect(screen.getByText(/You were reminded at Dec 12, 2026/)).toBeVisible()
  })

  it('lists a post with no expiry by its age, and the post that ends in a publishing by that end', () => {
    const aged = { ...run, updatedAt: new Date(Date.now() - 50 * 3_600_000).toISOString(), review: noExpiry }
    renderIn(
      'en',
      <WaitingCard
        botId={BOT_ID}
        runs={[aged, { ...run, id: 'r3', review: rulesOf({ atEnd: 'publish' }) }]}
        timeZone="UTC"
      />
    )
    expect(screen.getByText('No expiry: waiting for 2 days')).toBeVisible()
    expect(screen.getByText(/then it is published by itself/)).toBeVisible()
    renderIn('en', <RunSummary run={{ ...run, review: noExpiry }} timeZone="UTC" />)
    expect(screen.getByText('Waits for your review, with no expiry')).toBeVisible()
  })

  it('tells no age on the server, where no clock is read, and the age in hours before two days in the browser', () => {
    const aged = {
      ...run,
      updatedAt: new Date(Date.now() - 5 * 3_600_000).toISOString(),
      review: noExpiry
    }
    const onServer = renderToString(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <WaitingCard botId={BOT_ID} runs={[aged]} timeZone="UTC" />
      </NextIntlClientProvider>
    )
    expect(onServer).toContain('No expiry: waiting for …')

    renderIn('en', <WaitingCard botId={BOT_ID} runs={[aged]} timeZone="UTC" />)
    expect(screen.getByText(/No expiry: waiting for [45] hours/)).toBeVisible()
  })
})
