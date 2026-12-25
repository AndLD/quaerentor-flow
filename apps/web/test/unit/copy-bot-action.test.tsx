import type { CopyCheck } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { CopiedCard } from '../../src/components/bots/copied-card'
import { CopyBotAction } from '../../src/components/bots-library/copy-bot-action'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/bots-library', useRouter: () => mockRouter }))

const BOT = '00000000-0000-4000-8000-0000000000b1'
const COPY = '00000000-0000-4000-8000-0000000000b2'
const CHECK_PATH = `GET /api/bots-library/bots/${BOT}/copy`
const COPY_PATH = `POST /api/bots-library/bots/${BOT}/copy`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const fits: CopyCheck = { name: 'News', own: false, fits: true, breaches: [], secrets: [] }

beforeEach(() => {
  mockRouter.push.mockClear()
})

describe('the button that copies a public bot (task 25.6)', () => {
  it('leads a visitor to the sign-in, which brings them back to the page of the bot', async () => {
    stubApi({ [CHECK_PATH]: () => refusal('unauthenticated', 401) })
    renderIn('en', <CopyBotAction botId={BOT} />)

    const link = await screen.findByRole('link', { name: 'Sign in to copy this bot' })

    expect(link).toHaveAttribute('href', `/en/sign-in?next=${encodeURIComponent(`/bots-library/${BOT}`)}`)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('copies with an id of its own and goes to the copy, which says what it lacks', async () => {
    const asked = stubApi({ [CHECK_PATH]: () => json(fits), [COPY_PATH]: () => json({ botId: COPY }) })
    renderIn('en', <CopyBotAction botId={BOT} />)

    const button = await screen.findByRole('button', { name: 'Copy to my bots' })
    await waitFor(() => {
      expect(button).toBeEnabled()
    })
    fireEvent.click(button)

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${COPY}?copied=1`)
    })
    const [, press] = asked
    expect(press).toMatchObject({ method: 'POST', path: `/api/bots-library/bots/${BOT}/copy` })
    expect((press?.body as { id: string }).id).toMatch(UUID)
  })

  it('sends the same id with every press of the button, so that two presses are one copy', async () => {
    let answers = 0
    const asked = stubApi({
      [CHECK_PATH]: () => json(fits),
      [COPY_PATH]: () => (++answers === 1 ? refusal('internal', 500) : json({ botId: COPY }))
    })
    renderIn('en', <CopyBotAction botId={BOT} />)
    const button = await screen.findByRole('button', { name: 'Copy to my bots' })
    await waitFor(() => {
      expect(button).toBeEnabled()
    })

    fireEvent.click(button)
    await screen.findByRole('alert')
    fireEvent.click(button)

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledTimes(1)
    })
    const ids = asked.filter(({ method }) => method === 'POST').map(({ body }) => (body as { id: string }).id)
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBe(ids[1])
  })

  it('says before anything is made that the plan has no room for another bot, and makes no press', async () => {
    const asked = stubApi({
      [CHECK_PATH]: () =>
        json({ ...fits, fits: false, breaches: [{ limit: 'bots', needed: 2, allowed: 1 }] } satisfies CopyCheck)
    })
    renderIn('en', <CopyBotAction botId={BOT} />)

    expect(await screen.findByTestId('copy-limit-bots')).toHaveTextContent(
      'Your plan allows at most 1 bot, and you have made them all. Delete one to copy this bot.'
    )
    expect(screen.getByRole('button', { name: 'Copy to my bots' })).toBeDisabled()
    expect(asked.map(({ method }) => method)).toEqual(['GET'])
  })

  it('says before anything is made that the fixed items or the retention of the bot pass the plan (I-193)', async () => {
    stubApi({
      [CHECK_PATH]: () =>
        json({
          ...fits,
          fits: false,
          breaches: [
            { limit: 'fixedItemsPerBot', needed: 3, allowed: 1 },
            { limit: 'retentionDays', needed: 30, allowed: 14 }
          ]
        } satisfies CopyCheck)
    })
    renderIn('en', <CopyBotAction botId={BOT} />)

    expect(await screen.findByTestId('copy-limit-fixedItemsPerBot')).toHaveTextContent('3 fixed items')
    expect(screen.getByTestId('copy-limit-retentionDays')).toHaveTextContent('30 days')
    expect(screen.getByRole('button', { name: 'Copy to my bots' })).toBeDisabled()
  })

  it('names each secret of the bot with the host its value would go to, before any value is asked, and fills none in (I-193)', async () => {
    const asked = stubApi({
      [CHECK_PATH]: () =>
        json({
          ...fits,
          secrets: [{ name: 'RATES_KEY', hosts: ['rates.example', 'other.example'] }]
        } satisfies CopyCheck)
    })
    renderIn('en', <CopyBotAction botId={BOT} />)

    const secrets = await screen.findByTestId('copy-secrets')
    expect(secrets).toHaveTextContent('RATES_KEY → rates.example, other.example')
    expect(secrets).toHaveTextContent('no value')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(asked.map(({ method }) => method)).toEqual(['GET'])
  })

  it('says before anything is made that the bot has more topics than the plan allows', async () => {
    stubApi({
      [CHECK_PATH]: () =>
        json({
          ...fits,
          fits: false,
          breaches: [{ limit: 'topicsPerBot', needed: 8, allowed: 2 }]
        } satisfies CopyCheck)
    })
    renderIn('uk', <CopyBotAction botId={BOT} />)

    expect(await screen.findByTestId('copy-limit-topicsPerBot')).toHaveTextContent(
      'У цьому боті 8 тем, а ваш тариф дозволяє не більше ніж 2 теми в одному боті, тож його не можна скопіювати.'
    )
    expect(screen.getByRole('button', { name: 'Скопіювати до моїх ботів' })).toBeDisabled()
  })

  it('offers no copy of the own bot of the user, and leads to it in the cabinet', async () => {
    stubApi({ [CHECK_PATH]: () => json({ ...fits, own: true }) })
    renderIn('en', <CopyBotAction botId={BOT} />)

    expect(await screen.findByRole('link', { name: 'Open it in your cabinet' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT}`
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('answers as for a bot that is not there when the bot stops being public while the page is open', async () => {
    stubApi({ [CHECK_PATH]: () => json(fits), [COPY_PATH]: () => refusal('not_found', 404) })
    renderIn('en', <CopyBotAction botId={BOT} />)
    const button = await screen.findByRole('button', { name: 'Copy to my bots' })
    await waitFor(() => {
      expect(button).toBeEnabled()
    })

    fireEvent.click(button)

    expect(await screen.findByTestId('copy-gone')).toHaveTextContent('This bot is no longer in the library.')
    expect(screen.getByRole('link', { name: 'Back to the library' })).toHaveAttribute('href', '/en/bots-library')
    expect(mockRouter.push).not.toHaveBeenCalled()
  })

  it('says so when the plan cannot be checked, and offers no press', async () => {
    stubApi({})
    renderIn('en', <CopyBotAction botId={BOT} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Your plan cannot be checked now.')
    expect(screen.getByRole('button', { name: 'Copy to my bots' })).toBeDisabled()
  })
})

describe('the button of the copy when the answers are odd (task 25.6)', () => {
  it('says that the plan cannot be checked when the API answers with an error', async () => {
    stubApi({ [CHECK_PATH]: () => refusal('internal', 500) })
    renderIn('en', <CopyBotAction botId={BOT} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Your plan cannot be checked now.')
  })

  it('answers as for a bot that is not there when the first answer is a 404', async () => {
    stubApi({ [CHECK_PATH]: () => refusal('not_found', 404) })
    renderIn('en', <CopyBotAction botId={BOT} />)

    expect(await screen.findByTestId('copy-gone')).toBeInTheDocument()
  })

  it('shows nothing of an answer that comes after the page is left', async () => {
    let answer: (response: Response) => void = () => undefined
    stubApi({ [CHECK_PATH]: () => new Promise<Response>((resolve) => (answer = resolve)) })
    const { unmount } = renderIn('en', <CopyBotAction botId={BOT} />)

    unmount()
    answer(json(fits))

    await waitFor(() => {
      expect(screen.queryByTestId('copy-limit-bots')).not.toBeInTheDocument()
    })
  })

  it('names a limit that the plan has lifted as none rather than failing', async () => {
    stubApi({
      [CHECK_PATH]: () =>
        json({
          ...fits,
          fits: false,
          breaches: [{ limit: 'bots', needed: 2, allowed: 'unlimited' }]
        } satisfies CopyCheck)
    })
    renderIn('en', <CopyBotAction botId={BOT} />)

    expect(await screen.findByTestId('copy-limit-bots')).toBeInTheDocument()
  })
})

describe('what a copy lacks, told on its page (task 25.6)', () => {
  it('lists the key, the place of the posts and the switching on, and leads to the guide that asks where the posts go', () => {
    renderIn('en', <CopiedCard botId={COPY} facts={{ geminiKey: false }} />)

    expect(screen.getByRole('heading', { name: 'The copy is made' })).toBeInTheDocument()
    expect(screen.getByText('A key of Gemini, which writes its posts')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Say where its posts go' })).toHaveAttribute(
      'href',
      `/en/app/welcome?step=where&bot=${COPY}`
    )
  })

  it('leaves the key out for a user who has one', () => {
    renderIn('ru', <CopiedCard botId={COPY} facts={{ geminiKey: true }} />)

    expect(screen.queryByText('Ключа Gemini, который пишет его посты')).not.toBeInTheDocument()
    expect(screen.getByText(/Куда идут его посты/)).toBeInTheDocument()
  })
})
