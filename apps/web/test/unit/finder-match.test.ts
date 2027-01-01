import { match, piecesOf, typedWordsOf } from '../../src/lib/finder/match'
import { suggest } from '../../src/lib/finder/suggest'
import { BOT_SLOT, type FinderAnswer, type FinderItem } from '../../src/lib/finder/types'

const entry = (name: string, text = '', words = '', trail: string[] = []): FinderItem & { name: string } => ({
  name,
  trail,
  text,
  words,
  href: `/x/${name}`
})

describe('the matching of the header search (I-246)', () => {
  it('finds nothing for a query of spaces, and marks the typed part of the name', () => {
    expect(match('   ', entry('Channels'))).toBeNull()
    const hit = match('chan', entry('Channels'))
    expect(hit?.marks).toEqual([{ from: 0, to: 4 }])
    expect(piecesOf('Channels', hit?.marks ?? [])).toEqual([
      { text: 'Chan', marked: true },
      { text: 'nels', marked: false }
    ])
    expect(typedWordsOf('  Двофакторна  ВХІД ')).toEqual(['двофакторна', 'вхід'])
  })

  it('needs every typed word, and weighs the name over the words people use, the path and the description', () => {
    const channels = entry('Channels', 'Where the bot posts', 'telegram destination', ['Bot'])
    expect(match('bot posts', channels)).not.toBeNull()
    expect(match('bot nothing', channels)).toBeNull()
    const byName = match('channels', channels)?.score ?? 0
    const byWords = match('telegram', channels)?.score ?? 0
    const byPath = match('bot', entry('Other', '', '', ['Bot']))?.score ?? 0
    const byText = match('posts', channels)?.score ?? 0
    expect(byName).toBeGreaterThan(byWords)
    expect(byWords).toBeGreaterThan(byPath)
    expect(byPath).toBeGreaterThan(byText)
  })

  it.each([
    ['en', 'channels', 'Channel'],
    ['en', 'chanel', 'Channel'],
    ['en', 'shedule', 'Schedule'],
    ['uk', 'канали', 'Каналів'],
    ['uk', 'розкалд', 'Розклад'],
    ['ru', 'расписан', 'Расписание'],
    ['ru', 'ёлка', 'Елка'],
    ['fr', 'parametre', 'Paramètres'],
    ['fr', 'securite', 'Sécurité'],
    ['de', 'einstellung', 'Einstellungen'],
    ['de', 'sicherheit', 'Sicherheit'],
    ['de', 'strasse', 'Straße'],
    ['pl', 'ustawienie', 'Ustawienia'],
    ['pl', 'łączenie', 'laczenie'],
    ['pl', 'harmonogrma', 'Harmonogram']
  ])('forgives the endings and the small slips of words in %s: %s finds %s', (_language, typed, name) => {
    expect(match(typed, entry(name))).not.toBeNull()
  })

  it('does not take a different word for a slip', () => {
    expect(match('keys', entry('Keyboard'))).toBeNull()
    expect(match('ab', entry('Zebra'))).toBeNull()
  })
})

describe('the suggestions of the header search', () => {
  const answer: FinderAnswer = {
    items: [
      { ...entry('Settings'), href: '/app/settings' },
      { ...entry('Search of a bot', '', 'criteria'), href: `/app/bots/${BOT_SLOT}/search#topics`, bots: [0, 1] },
      { ...entry('Channels of a bot', '', 'criteria'), href: `/app/bots/${BOT_SLOT}/channels`, bots: [1] },
      { ...entry('Schedule', '', 'criteria'), href: `/app/bots/${BOT_SLOT}/schedule`, bots: [0, 1] }
    ],
    bots: [
      { id: 'a', name: 'News of Kyiv' },
      { id: 'b', name: 'Weather' }
    ]
  }

  it('leads straight to the only bot, asks which of several, and puts the open bot first', () => {
    expect(suggest(answer, 'channels', null, 'Bots')[0]).toMatchObject({ href: '/app/bots/b/channels' })
    const asks = suggest(answer, 'search', null, 'Bots')[0]
    expect(asks).toMatchObject({ href: null, template: `/app/bots/${BOT_SLOT}/search#topics` })
    expect(asks?.choose.map(({ name }) => name)).toEqual(['News of Kyiv', 'Weather'])
    expect(suggest(answer, 'search', 'b', 'Bots')[0]).toMatchObject({ href: '/app/bots/b/search#topics' })
    // On the page of a bot its own settings come before a page that matches as well
    const first = suggest(answer, 'criteria', 'a', 'Bots').map(({ href }) => href)
    expect(first.slice(0, 2)).toEqual(['/app/bots/a/search#topics', '/app/bots/a/schedule'])
  })

  it('finds the names of the bots, and shows eight at most', () => {
    expect(suggest(answer, 'kyiv', null, 'Bots')).toEqual([
      expect.objectContaining({ name: 'News of Kyiv', href: '/app/bots/a', trail: ['Bots'] })
    ])
    const many: FinderAnswer = {
      items: Array.from({ length: 12 }, (_, index) => ({
        ...entry(`Page ${String(index)}`),
        href: `/p/${String(index)}`
      })),
      bots: []
    }
    expect(suggest(many, 'page', null, 'Bots')).toHaveLength(8)
    expect(suggest(many, 'nothing', null, 'Bots')).toEqual([])
  })

  it('leaves out a place whose bot is not in the list', () => {
    const broken: FinderAnswer = { items: [{ ...entry('Search'), href: `/b/${BOT_SLOT}`, bots: [5] }], bots: [] }
    expect(suggest(broken, 'search', null, 'Bots')[0]).toMatchObject({ href: null, choose: [] })
  })
})

describe('the letters that a language writes by habit as another (I-246)', () => {
  it.each([
    ['елка', 'Ёлка'],
    ['ґанок', 'Ганок'],
    ['strasse', 'Straße'],
    ['lodz', 'Łódź'],
    ['oslo', 'Øslo'],
    ['aesop', 'Æsop'],
    ['oeuvre', 'Œuvre'],
    ["l'ete", 'L’été'],
    ["l'ete", 'Lʼété']
  ])('finds %s in %s', (typed, name) => {
    expect(match(typed, entry(name))).not.toBeNull()
  })

  it('makes one mark of the parts of the name that touch or overlap', () => {
    const hit = match('chan channels', entry('Channels'))
    expect(hit?.marks).toEqual([{ from: 0, to: 8 }])
    const apart = match('chan all', entry('Channels and all'))
    expect(apart?.marks).toEqual([
      { from: 0, to: 4 },
      { from: 13, to: 16 }
    ])
  })
})
