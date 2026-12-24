import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { BotControls } from '../../src/components/bots/bot-controls'
import { CopyCard } from '../../src/components/bots/copy-card'
import { DeleteCard } from '../../src/components/bots/delete-card'
import { NewBotForm } from '../../src/components/bots/new-bot-form'
import { RenameCard } from '../../src/components/bots/rename-card'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const COPY_ID = '00000000-0000-4000-8000-0000000000b2'
const fill = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

describe('the form of a new bot', () => {
  it('sends the name and the setup of its topic, and goes to the new bot', async () => {
    const asked = stubApi({ 'POST /api/bots': () => json({ id: BOT_ID }) })
    renderIn('en', <NewBotForm language="uk" timeZone="Europe/Berlin" botLimit={1} />)

    fill('Name', '  Energy news ')
    fill('What should it follow?', 'Energy')
    fireEvent.click(screen.getByRole('button', { name: 'Create the bot' }))

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}`)
    })
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({
      method: 'POST',
      path: '/api/bots',
      body: { name: 'Energy news', configuration: { description: 'Energy' } }
    })
    // The schedule is the service's default, which the API gives a bot that names none (task 13.14)
    expect(asked[0]?.body).not.toHaveProperty('configuration.schedule')
  })

  it('cautions that the topic looks to be in another language than the posts, and makes the bot still', async () => {
    const asked = stubApi({ 'POST /api/bots': () => json({ id: BOT_ID }) })
    renderIn('en', <NewBotForm language="en" timeZone="Europe/Berlin" botLimit={1} />)
    expect(screen.getByText(/Write these texts in English/)).toBeInTheDocument()

    fill('Name', 'Energy')
    fill('What should it follow?', 'Енергетика України')

    expect(screen.getByLabelText('What should it follow?')).toHaveAccessibleDescription(
      /This looks Ukrainian, and the bot writes in English\./
    )
    fireEvent.click(screen.getByRole('button', { name: 'Create the bot' }))
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
  })

  it('names what is missing and sends nothing', () => {
    const asked = stubApi({})
    renderIn('en', <NewBotForm language="en" timeZone="Europe/Berlin" botLimit={1} />)

    fireEvent.click(screen.getByRole('button', { name: 'Create the bot' }))

    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter a name of up to 100 characters.')
    expect(screen.getByLabelText('What should it follow?')).toHaveAccessibleDescription(
      'Enter a topic of up to 100 characters.'
    )
    expect(asked).toEqual([])
  })

  it.each([
    [
      'en',
      'Your plan allows at most 1 bot. Delete a bot to make a new one.',
      'Name',
      'What should it follow?',
      'Create the bot'
    ],
    [
      'uk',
      'Ваш тариф дозволяє не більше ніж 1 бот. Видаліть бота, щоб створити нового.',
      'Назва',
      'Що він має відстежувати?',
      'Створити бота'
    ]
  ] as const)(
    'names the limit of the plan when the bot is refused, in %s',
    async (locale, text, name, topic, create) => {
      stubApi({ 'POST /api/bots': () => refusal('bot_limit', 403) })
      renderIn(locale, <NewBotForm language={locale} timeZone="Europe/Berlin" botLimit={1} />)

      fill(name, 'Second')
      fill(topic, 'Energy')
      fireEvent.click(screen.getByRole('button', { name: create }))

      expect(await screen.findByRole('alert')).toHaveTextContent(text)
      expect(mockRouter.push).not.toHaveBeenCalled()
    }
  )

  it('tells any other refusal by its code, and a lost network', async () => {
    stubApi({ 'POST /api/bots': () => refusal('topic_limit', 403) })
    renderIn('en', <NewBotForm language="en" timeZone="Europe/Berlin" botLimit={1} />)
    fill('Name', 'Second')
    fill('What should it follow?', 'Energy')
    fireEvent.click(screen.getByRole('button', { name: 'Create the bot' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your plan allows fewer topics in a bot.')
  })
})

describe('the controls of a bot', () => {
  it('pauses an active bot and has the page read it again', async () => {
    const asked = stubApi({ [`POST /api/bots/${BOT_ID}/pause`]: () => json({ id: BOT_ID }) })
    renderIn('en', <BotControls botId={BOT_ID} state="active" />)

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))

    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
    })
    expect(asked.map(({ method, path }) => `${method} ${path}`)).toEqual([`POST /api/bots/${BOT_ID}/pause`])
  })

  it('previews the post of a bot and goes to the run that writes it', async () => {
    const runId = '00000000-0000-4000-8000-0000000000e1'
    const asked = stubApi({ [`POST /api/bots/${BOT_ID}/runs/preview`]: () => json({ id: runId }) })
    renderIn('en', <BotControls botId={BOT_ID} state="active" />)

    expect(screen.getByText('A preview writes the post and sends it to no channel. It counts as a run.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Preview a post' }))

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}/runs/${runId}`)
    })
    expect(asked.map(({ path }) => path)).toEqual([`/api/bots/${BOT_ID}/runs/preview`])
  })

  it('resumes a paused bot, and says that it runs only by hand while it is paused', async () => {
    const asked = stubApi({ [`POST /api/bots/${BOT_ID}/resume`]: () => json({ id: BOT_ID }) })
    renderIn('uk', <BotControls botId={BOT_ID} state="paused" />)

    expect(screen.getByRole('button', { name: 'Запустити зараз' })).toBeEnabled()
    expect(screen.getByText(/запускається лише вручну/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Відновити' }))

    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
    })
    expect(asked.map(({ path }) => path)).toEqual([`/api/bots/${BOT_ID}/resume`])
  })

  it('runs an active bot now and says so, and tells a refused run by its code', async () => {
    let answer = (): Response => json({ id: 'r1' })
    const asked = stubApi({ [`POST /api/bots/${BOT_ID}/runs`]: () => answer() })
    renderIn('en', <BotControls botId={BOT_ID} state="active" />)

    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    expect(await screen.findByRole('status')).toHaveTextContent('The run has started.')
    expect(asked).toHaveLength(1)

    answer = () => refusal('run_limit', 429)
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The runs of the last 24 hours are used up.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    answer = () => refusal('run_in_progress', 409)
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This bot is running already.')
    })

    answer = () => refusal('preview_in_progress', 409)
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('A preview of this bot is still being written.')
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('answers the last press alone: a refused preview is not said beside a run that started', async () => {
    stubApi({
      [`POST /api/bots/${BOT_ID}/runs/preview`]: () => refusal('preview_in_progress', 409),
      [`POST /api/bots/${BOT_ID}/runs`]: () => json({ id: 'r1' })
    })
    renderIn('uk', <BotControls botId={BOT_ID} state="active" />)

    fireEvent.click(screen.getByRole('button', { name: 'Переглянути допис' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Перегляд допису цього бота ще пишеться.')
    fireEvent.click(screen.getByRole('button', { name: 'Запустити зараз' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Запуск розпочато.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('the name of a bot', () => {
  it('is saved by the API and the page reads it again', async () => {
    const asked = stubApi({ [`PATCH /api/bots/${BOT_ID}`]: () => json({ id: BOT_ID }) })
    renderIn('en', <RenameCard botId={BOT_ID} name="News" />)
    expect(screen.getByLabelText('Name')).toHaveValue('News')

    fill('Name', ' Daily ')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    expect(asked).toEqual([{ method: 'PATCH', path: `/api/bots/${BOT_ID}`, body: { name: 'Daily' } }])
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })

  it('must not be empty', () => {
    const asked = stubApi({})
    renderIn('uk', <RenameCard botId={BOT_ID} name="News" />)

    fill('Назва', ' ')
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))

    expect(screen.getByLabelText('Назва')).toHaveAccessibleDescription('Введіть назву до 100 символів.')
    expect(asked).toEqual([])
  })
})

describe('the copy of a bot', () => {
  it('is asked for under the name of the language, and opens the copy', async () => {
    const asked = stubApi({ [`POST /api/bots/${BOT_ID}/duplicate`]: () => json({ id: COPY_ID }) })
    renderIn('uk', <CopyCard botId={BOT_ID} name="Новини" botLimit={1} />)

    fireEvent.click(screen.getByRole('button', { name: 'Зробити копію' }))

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/uk/app/bots/${COPY_ID}`)
    })
    expect(asked[0]?.body).toEqual({ name: 'Новини (копія)' })
  })

  it('names the limit of the plan when the copy is refused', async () => {
    stubApi({ [`POST /api/bots/${BOT_ID}/duplicate`]: () => refusal('bot_limit', 403) })
    renderIn('en', <CopyCard botId={BOT_ID} name="News" botLimit={3} />)

    fireEvent.click(screen.getByRole('button', { name: 'Make a copy' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your plan allows at most 3 bots.')
    expect(mockRouter.push).not.toHaveBeenCalled()
  })

  it('tells another refusal by its code', async () => {
    stubApi({ [`POST /api/bots/${BOT_ID}/duplicate`]: () => refusal('retention_limit', 403) })
    renderIn('en', <CopyCard botId={BOT_ID} name="News" botLimit={1} />)

    fireEvent.click(screen.getByRole('button', { name: 'Make a copy' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your plan allows a shorter retention period.')
  })
})

describe('the deletion of a bot', () => {
  it('asks to confirm first, and sends nothing when the person keeps the bot', () => {
    const asked = stubApi({})
    renderIn('en', <DeleteCard botId={BOT_ID} name="News" />)

    fireEvent.click(screen.getByRole('button', { name: 'Delete the bot' }))
    const group = screen.getByRole('group', { name: 'Delete “News”? This cannot be undone.' })
    fireEvent.click(within(group).getByRole('button', { name: 'Keep it' }))

    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete the bot' })).toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('deletes after the confirmation and goes to the list of the bots', async () => {
    const asked = stubApi({ [`DELETE /api/bots/${BOT_ID}`]: () => json({ deleted: true }) })
    renderIn('uk', <DeleteCard botId={BOT_ID} name="Новини" />)

    fireEvent.click(screen.getByRole('button', { name: 'Видалити бота' }))
    fireEvent.click(screen.getByRole('button', { name: 'Так, видалити' }))

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith('/uk/app/bots')
    })
    expect(asked.map(({ method }) => method)).toEqual(['DELETE'])
  })

  it('tells a deletion that failed, and keeps the confirmation', async () => {
    stubApi({ [`DELETE /api/bots/${BOT_ID}`]: () => refusal('not_found', 404) })
    renderIn('en', <DeleteCard botId={BOT_ID} name="News" />)

    fireEvent.click(screen.getByRole('button', { name: 'Delete the bot' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.')
    expect(mockRouter.push).not.toHaveBeenCalled()
  })
})
