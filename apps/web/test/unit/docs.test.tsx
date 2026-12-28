import { screen, within } from '@testing-library/react'
import DocsIndexPage, { generateMetadata as indexMetadata } from '../../src/app/[locale]/(site)/docs/page'
import DocumentationPage, { generateMetadata as pageMetadata } from '../../src/app/[locale]/(site)/docs/[page]/page'
import { DocPageView } from '../../src/components/docs/doc-page'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { DOC_PAGES, docContent, docPieces, neighbours, parseDocContent, type DocPage } from '../../src/lib/site/docs'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({
  usePathname: () => '/en/docs',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  notFound: () => {
    throw new Error('NOT FOUND')
  }
}))

const textOf = (page: DocPage, locale: (typeof LOCALES)[number]): string => JSON.stringify(docContent(page, locale))
const props = (locale: string, page?: string): { params: Promise<{ locale: string; page: string }> } => ({
  params: Promise.resolve({ locale, page: page ?? '' })
})

describe('the texts of the documentation', () => {
  it.each(DOC_PAGES)('%s says the same in both languages: as many sections, paragraphs, steps and items', (page) => {
    const shape = (locale: (typeof LOCALES)[number]): number[][] =>
      docContent(page, locale).sections.map(({ paragraphs = [], steps = [], items = [], closing = [] }) => [
        paragraphs.length,
        steps.length,
        items.length,
        closing.length
      ])
    expect(shape('uk')).toEqual(shape('en'))
  })

  it.each(DOC_PAGES.flatMap((page) => LOCALES.map((locale) => [page, locale] as const)))(
    '%s in %s links only to pages of the documentation, and the same ones in both languages',
    (page, locale) => {
      const targets = (language: (typeof LOCALES)[number]): string[] =>
        [...textOf(page, language).matchAll(/\]\(([^)]*)\)/g)].map((match) => match[1] ?? '')
      for (const target of targets(locale))
        expect(target).toMatch(/^\/docs\/(set-up-a-bot|criteria|template|channels|bots-library)$/)
      expect(targets('uk')).toEqual(targets('en'))
    }
  )

  it('refuses a text with no section or an empty word', () => {
    expect(() => parseDocContent({ title: 't', summary: 's', lead: 'l', sections: [] })).toThrow()
    expect(() => parseDocContent({ title: ' ', summary: 's', lead: 'l', sections: [{ heading: 'h' }] })).toThrow()
  })

  // The pages name what the cabinet shows, so a rename in the messages without the text fails here and not in a reader's eyes
  it.each(LOCALES)('name, in %s, the words of the cabinet that they tell the reader to press and fill in', (locale) => {
    const { Bots, Idea, Test, Keys, PublicBotCopy, PublicBot } = messages[locale]
    const named = (page: DocPage): string => textOf(page, locale)
    expect(named('set-up-a-bot')).toContain(Idea.ask)
    expect(named('set-up-a-bot')).toContain(Idea.run)
    expect(named('set-up-a-bot')).toContain(Test.next.real)
    expect(named('set-up-a-bot')).toContain(Bots.control.run)
    expect(named('set-up-a-bot')).toContain(Bots.setup.editor.search)
    expect(named('set-up-a-bot')).toContain(Bots.setup.editor.channels)
    expect(named('set-up-a-bot')).toContain(Keys.title)
    expect(named('criteria')).toContain(Bots.criteria.descriptionLabel)
    expect(named('criteria')).toContain(Bots.criteria.words)
    expect(named('criteria')).toContain(Bots.criteria.queries)
    expect(named('criteria')).toContain(Bots.criteria.exclusions)
    expect(named('criteria')).toContain(Bots.criteria.blocked)
    expect(named('criteria')).toContain(Bots.criteria.library)
    expect(named('criteria')).toContain(Bots.criteria.source.tavily)
    expect(named('criteria')).toContain(Bots.criteria.source['google-news-rss'])
    expect(named('template')).toContain(Bots.setup.editor.post)
    expect(named('template')).toContain(Bots.post.look)
    expect(named('template')).toContain(Bots.post.prompt)
    expect(named('template')).toContain(Bots.post.fallback)
    expect(named('template')).toContain(Bots.post.itemLimit)
    expect(named('template')).toContain(Bots.channels.mode.post)
    expect(named('channels')).toContain(Bots.setup.editor.channels)
    expect(named('channels')).toContain(Bots.channels.connect.title)
    expect(named('channels')).toContain(Bots.channels.connect.joinButton)
    expect(named('channels')).toContain(Bots.channels.add.submit)
    expect(named('channels')).toContain(Bots.channels.digest.title)
    expect(named('channels')).toContain(Bots.channels.mode.post)
    expect(named('bots-library')).toContain(Bots.setup.editor.library)
    expect(named('bots-library')).toContain(Bots.library.publish.switch)
    expect(named('bots-library')).toContain(Bots.library.publish.first.publish)
    expect(named('bots-library')).toContain(PublicBotCopy.button)
    expect(named('bots-library')).toContain(PublicBot.report.link)
    expect(named('bots-library')).toContain(messages[locale].BotsLibrary.title)
  })

  it.each(LOCALES)(
    'say, in %s, what the specification holds: the 5 queries, the 15 minutes and the 48 hours',
    (locale) => {
      expect(textOf('criteria', locale)).toContain('5')
      expect(textOf('channels', locale)).toContain('15')
      expect(textOf('channels', locale)).toContain('48')
      expect(textOf('channels', locale)).toContain('@BotFather')
    }
  )
})

describe('the links inside a text', () => {
  it('splits a text at its links to pages of the documentation', () => {
    expect(docPieces('See [the criteria](/docs/criteria) now')).toEqual([
      { text: 'See ', page: null },
      { text: 'the criteria', page: 'criteria' },
      { text: ' now', page: null }
    ])
  })

  it('keeps no empty piece when a link opens or closes the text', () => {
    expect(docPieces('[template](/docs/template)')).toEqual([{ text: 'template', page: 'template' }])
    expect(docPieces('[a](/docs/criteria) and [b](/docs/channels)')).toEqual([
      { text: 'a', page: 'criteria' },
      { text: ' and ', page: null },
      { text: 'b', page: 'channels' }
    ])
  })

  it('leaves a link to a page that does not exist as words, and a text with no link whole', () => {
    expect(docPieces('See [it](/docs/nowhere).')).toEqual([{ text: 'See [it](/docs/nowhere).', page: null }])
    expect(docPieces('no links')).toEqual([{ text: 'no links', page: null }])
  })

  it('names the neighbours of a page, and none beyond the ends', () => {
    expect(neighbours('set-up-a-bot')).toEqual({ previous: null, next: 'criteria' })
    expect(neighbours('template')).toEqual({ previous: 'criteria', next: 'channels' })
    expect(neighbours('channels')).toEqual({ previous: 'template', next: 'sharing' })
    expect(neighbours('sharing')).toEqual({ previous: 'channels', next: 'bots-library' })
    expect(neighbours('bots-library')).toEqual({ previous: 'sharing', next: null })
  })
})

describe('the pages of the documentation', () => {
  it.each([
    ['en', 'Documentation', 'Set up your first bot'],
    ['uk', 'Документація', 'Налаштуйте свого першого бота']
  ] as const)('show in %s the index, with a card for each page in order', async (locale, title, first) => {
    renderIn(locale, await DocsIndexPage(props(locale)))

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    const cards = within(screen.getAllByRole('list').at(-1) as HTMLElement).getAllByRole('link')
    expect(cards).toHaveLength(DOC_PAGES.length)
    expect(cards[0]).toHaveTextContent(first)
    expect(cards.map((card) => card.getAttribute('href'))).toEqual(DOC_PAGES.map((page) => `/${locale}/docs/${page}`))
    expect(await indexMetadata(props(locale))).toEqual({ title, description: messages[locale].Docs.lead })
  })

  it.each(DOC_PAGES.flatMap((page) => LOCALES.map((locale) => [page, locale] as const)))(
    'show %s in %s with its title, its sections and the navigation',
    async (page, locale) => {
      const content = docContent(page, locale)
      renderIn(locale, await DocumentationPage(props(locale, page)))

      expect(screen.getByRole('heading', { level: 1, name: content.title })).toBeInTheDocument()
      expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(content.sections.length)
      const nav = screen.getByRole('navigation', { name: messages[locale].Docs.navLabel })
      expect(within(nav).getAllByRole('link')).toHaveLength(DOC_PAGES.length + 1)
      expect(within(nav).getByRole('link', { current: 'page' })).toHaveAttribute('href', `/${locale}/docs/${page}`)
      expect(await pageMetadata(props(locale, page))).toEqual({ title: content.title, description: content.summary })
    }
  )

  it('link, inside a text, to the other pages and inside the pager to the page before and after', async () => {
    renderIn('en', await DocumentationPage(props('en', 'template')))

    expect(screen.getByRole('link', { name: 'channels' })).toHaveAttribute('href', '/en/docs/channels')
    expect(screen.getByRole('link', { name: /Previous: / })).toHaveAttribute('href', '/en/docs/criteria')
    expect(screen.getByRole('link', { name: /Next: / })).toHaveAttribute('href', '/en/docs/channels')
  })

  it('end the first page without a previous link, and the last with the way to the cabinet', async () => {
    renderIn('en', await DocumentationPage(props('en', 'set-up-a-bot')))
    expect(screen.queryByRole('link', { name: /Previous: / })).toBeNull()
  })

  it('end the last page with the way to the cabinet, in place of a next page', async () => {
    renderIn('uk', await DocumentationPage(props('uk', 'bots-library')))

    expect(screen.queryByRole('link', { name: /Далі: / })).toBeNull()
    expect(screen.getByRole('link', { name: 'Відкрити кабінет' })).toHaveAttribute('href', '/uk/app')
  })

  it('do not exist for an address that names no page or no language', async () => {
    await expect(DocumentationPage(props('en', 'nowhere'))).rejects.toThrow('NOT FOUND')
    await expect(DocumentationPage(props('ja', 'criteria'))).rejects.toThrow('NOT FOUND')
    await expect(DocsIndexPage(props('ja'))).rejects.toThrow('NOT FOUND')
    expect(await pageMetadata(props('en', 'nowhere'))).toEqual({})
    expect(await pageMetadata(props('ja', 'criteria'))).toEqual({})
    expect(await indexMetadata(props('ja'))).toEqual({})
  })

  it('render a page given its content directly', () => {
    const titles = Object.fromEntries(DOC_PAGES.map((page) => [page, page])) as Record<DocPage, string>
    renderIn('en', <DocPageView page="criteria" content={docContent('criteria', 'en')} titles={titles} />)

    expect(screen.getByRole('link', { name: /Next: template/ })).toBeInTheDocument()
  })
})
