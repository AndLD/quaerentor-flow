import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { useState } from 'react'
import { EmojiField } from '../../src/components/bots/emoji-field'
import type { WrittenLanguage } from '@quaerentor/contracts'
import type { Locale } from '../../src/i18n/locales'
import { renderIn } from './render'

/** The lists of the website as they are written, served by the stub of `fetch` the way the website serves them. */
const list = (locale: Locale): string => readFileSync(`${__dirname}/../../public/emoji/${locale}.json`, 'utf8')

const answer = (body: string, status = 200): Response => new Response(body, { status })

function Harness({ initial = '' }: { initial?: string }): React.JSX.Element {
  const [value, setValue] = useState(initial)
  return <EmojiField name="emoji" label="Emoji" value={value} onChange={setValue} />
}

const input = (): HTMLInputElement => screen.getByRole('textbox', { name: 'Emoji' })

async function openPicker(locale: WrittenLanguage, initial = ''): Promise<HTMLElement> {
  const opener = {
    en: /Choose an emoji for/,
    uk: /Обрати емодзі для/,
    ru: /Выбрать эмодзи для/,
    fr: /Choisir un émoji pour/,
    de: /Ein Emoji für .* wählen/,
    pl: /Wybierz emoji dla pola/
  }[locale]
  renderIn(locale, <Harness initial={initial} />)
  fireEvent.click(screen.getByRole('button', { name: opener }))
  const panel = screen.getByRole('dialog')
  await waitFor(() => {
    expect(within(panel).queryByRole('status')).not.toBeInTheDocument()
  })
  return panel
}

describe('the picker of an emoji', () => {
  beforeEach(() => {
    window.localStorage.clear()
    jest.spyOn(globalThis, 'fetch').mockImplementation((address) => {
      const locale = String(address instanceof Request ? address.url : address)
        .replace('/emoji/', '')
        .replace('.json', '') as Locale
      return Promise.resolve(answer(list(locale)))
    })
  })

  // The first two tests of the picker meet a language that nothing has loaded yet: the lists are kept for the page once they are loaded
  it('says so when the list does not load, and loads it at a new try', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(answer('', 500))
      .mockResolvedValueOnce(answer(list('ru')))
    renderIn('ru', <Harness />)
    fireEvent.click(screen.getByRole('button', { name: /Выбрать эмодзи для/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Список эмодзи не загрузился.')
    fireEvent.click(screen.getByRole('button', { name: 'Попробовать ещё раз' }))

    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('loads the list of a language when the picker opens, once, and from the website only', async () => {
    renderIn('en', <Harness />)
    expect(globalThis.fetch).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /Choose an emoji for/ }))
    await screen.findByRole('searchbox')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /Choose an emoji for/ }))
    await screen.findByRole('searchbox')

    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
    expect(globalThis.fetch).toHaveBeenCalledWith('/emoji/en.json')
  })

  it.each([
    ['en', 'ukraine', 'flag: Ukraine', '🇺🇦'],
    ['uk', 'україна', 'прапор: Україна', '🇺🇦'],
    ['ru', 'украина', 'флаг: Украина', '🇺🇦']
  ] as const)(
    'finds an emoji by its name in %s, and a press puts it in the field and closes the picker',
    async (locale, word, name, emoji) => {
      const panel = await openPicker(locale)

      fireEvent.change(within(panel).getByRole('searchbox'), { target: { value: word } })

      fireEvent.click(await within(panel).findByRole('button', { name }))
      expect(input()).toHaveValue(emoji)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    }
  )

  it('finds the Russian words with "ё" however they are typed', async () => {
    const panel = await openPicker('ru')

    fireEvent.change(within(panel).getByRole('searchbox'), { target: { value: 'ёлка' } })

    expect((await within(panel).findAllByRole('button', { name: /ёлка|елка/i })).length).toBeGreaterThan(0)
  })

  it('says that nothing is found, and finds a pasted emoji by itself', async () => {
    const panel = await openPicker('en')
    const search = within(panel).getByRole('searchbox')

    fireEvent.change(search, { target: { value: 'qqqzzz' } })
    expect(within(panel).getByText('No emoji found.')).toBeInTheDocument()

    fireEvent.change(search, { target: { value: '🔥' } })
    expect(within(panel).getByRole('button', { name: 'fire' })).toBeInTheDocument()
  })

  it('shows the emoji by groups, each a button with a name', async () => {
    const panel = await openPicker('en')
    const groups = within(panel).getByRole('group', { name: 'Groups of emoji' })

    expect(within(groups).getAllByRole('button')).toHaveLength(9)
    fireEvent.click(within(groups).getByRole('button', { name: 'Flags' }))

    expect(within(groups).getByRole('button', { name: 'Flags' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel).getByRole('button', { name: 'flag: Ukraine' })).toBeInTheDocument()
  })

  it('applies the skin tone that was chosen, and keeps it for the next time', async () => {
    const panel = await openPicker('en')

    fireEvent.click(within(panel).getByRole('button', { name: 'Dark skin tone' }))
    fireEvent.change(within(panel).getByRole('searchbox'), { target: { value: 'thumbs up' } })
    fireEvent.click(await within(panel).findByRole('button', { name: 'thumbs up' }))

    expect(input()).toHaveValue('👍🏿')
    expect(window.localStorage.getItem('quaerentor.emoji-tone')).toBe('5')
  })

  it('keeps the emoji used last, newest first and with no repeat, and offers them at the next opening', async () => {
    for (const word of ['fire', 'rocket', 'fire']) {
      const panel = await openPicker('en')
      fireEvent.change(within(panel).getByRole('searchbox'), { target: { value: word } })
      fireEvent.click(await within(panel).findByRole('button', { name: word }))
      cleanup()
    }

    const panel = await openPicker('en')
    const recent = await within(panel).findByRole('region', { name: 'Used last' })

    expect(
      within(recent)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual(['fire', 'rocket'])
  })

  it('clears the field, where it holds something', async () => {
    const panel = await openPicker('en', '🔥')

    fireEvent.click(within(panel).getByRole('button', { name: 'Clear the field' }))

    expect(input()).toHaveValue('')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('has no clearing where the field is empty', async () => {
    const panel = await openPicker('en')

    expect(within(panel).queryByRole('button', { name: 'Clear the field' })).not.toBeInTheDocument()
  })

  it('keeps a value that is no emoji, shows it, and still takes typing', async () => {
    const panel = await openPicker('en', 'abc ▪')
    expect(input()).toHaveValue('abc ▪')

    fireEvent.keyDown(panel, { key: 'Escape' })
    fireEvent.change(input(), { target: { value: 'x1' } })

    expect(input()).toHaveValue('x1')
  })

  it('names the button and the panel after the field, for a screen reader', async () => {
    const panel = await openPicker('uk')

    expect(panel).toHaveAccessibleName('Емодзі для «Emoji»')
    expect(within(panel).getByRole('searchbox', { name: 'Шукати емодзі' })).toBeInTheDocument()
    expect(within(panel).getByRole('group', { name: 'Відтінок шкіри' })).toBeInTheDocument()
  })

  it('reaches every press by the keyboard: a button is a tab stop, and Escape shuts the panel', async () => {
    const panel = await openPicker('en')

    for (const button of within(panel).getAllByRole('button')) expect(button).not.toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(panel, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('the lists of emoji that the website serves', () => {
  it.each(['uk', 'en', 'ru'] as const)(
    'holds the groups of the %s list, with names and no skin-tone swatches',
    (locale) => {
      const file = JSON.parse(list(locale)) as { groups: { key: string; emoji: string[][] }[] }

      expect(file.groups.map((group) => group.key)).toEqual([
        'smileys-emotion',
        'people-body',
        'animals-nature',
        'food-drink',
        'travel-places',
        'activities',
        'objects',
        'symbols',
        'flags'
      ])
      expect(file.groups.every((group) => group.emoji.every((row) => (row[1] ?? '') !== ''))).toBe(true)
      expect(file.groups.flatMap((group) => group.emoji).length).toBeGreaterThan(1800)
    }
  )
})

describe('the emoji used last that the list does not name', () => {
  it('shows such an emoji under its own character', async () => {
    window.localStorage.setItem('quaerentor.recent-emoji', '["abc"]')
    jest.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(answer(list('en'))))

    const panel = await openPicker('en')

    const recent = await within(panel).findByRole('region', { name: 'Used last' })
    expect(within(recent).getByRole('button', { name: 'abc' })).toBeInTheDocument()
  })
})
