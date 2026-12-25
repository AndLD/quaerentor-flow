import type { ContentAccessKind, PublicBot } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import ContentOrUnknownPage, { generateMetadata } from '../../src/app/[locale]/(site)/[...rest]/page'
import { LibraryBusyError } from '../../src/lib/bots-library/library-busy'
import { PublicBotRoute } from '../../src/components/bots-library/public-bot-route'
import { contentPageAt } from '../../src/lib/site/content-pages'
import { renderIn } from './render'

const ID = '00000000-0000-4000-8000-0000000000b1'
let mockAccess: ContentAccessKind | null = null
let mockOwner: { name: string; email: string; address: null } | null = null
let mockBot: { bot: Partial<PublicBot>; runs: unknown[] } | Error | null = null

jest.mock('../../src/lib/site/content', () => ({
  readContentAccessOf: () => Promise.resolve(mockAccess),
  requireContent: () => {
    if (mockAccess === null) throw new Error('NOT_FOUND')
    return Promise.resolve(mockAccess)
  }
}))
jest.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))
jest.mock('../../src/lib/bots-library/likes', () => ({
  ...jest.requireActual<object>('../../src/lib/bots-library/likes'),
  readLikeViewer: () => Promise.resolve({ kind: 'visitor' })
}))
jest.mock('../../src/lib/legal/read-legal', () => ({
  readLegalNotice: () => Promise.resolve({ owner: mockOwner, versions: {} })
}))
jest.mock('../../src/lib/bots-library/read-public-bot', () => ({
  readPublicBot: () => (mockBot instanceof Error ? Promise.reject(mockBot) : Promise.resolve(mockBot))
}))
jest.mock('../../src/components/bots-library/public-bot-view', () => ({
  PublicBotView: ({ bot, reportAction }: { bot: PublicBot; reportAction?: ReactNode }) => (
    <>
      <p data-testid="public-bot-view">{bot.name}</p>
      {reportAction}
    </>
  )
}))

const page = (
  ...rest: string[]
): { params: Promise<{ rest: string[] }>; searchParams: Promise<Record<string, string>> } => ({
  params: Promise.resolve({ rest }),
  searchParams: Promise.resolve({})
})

beforeEach(() => {
  mockAccess = null
  mockOwner = { name: 'Owner', email: 'owner@example.com', address: null }
  mockBot = { bot: { name: 'Kyiv news', description: 'Daily news.' }, runs: [] }
})

describe('the page of a public bot in the route of the public content (task 25.4)', () => {
  it('is under the library: the id of a bot after its path, and no other address', () => {
    expect(contentPageAt(['bots-library', ID])?.key).toBe('bots-library')
    expect(contentPageAt(['bots-library'])?.key).toBe('bots-library')
    for (const rest of [
      ['bots-library', 'x'],
      ['bots-library', ID, 'x'],
      ['other', ID]
    ]) {
      expect(contentPageAt(rest)).toBeNull()
    }
  })

  it('is as hidden as the library: not found, and no metadata that names the bot', async () => {
    await expect(ContentOrUnknownPage(page('bots-library', ID))).rejects.toThrow('NOT_FOUND')
    expect(await generateMetadata(page('bots-library', ID))).toEqual({})
  })

  it('shows a public bot to everyone once the library is visible, in the head too', async () => {
    mockAccess = 'visible'
    renderIn('en', await PublicBotRoute({ access: 'visible', botId: ID }))

    expect(screen.getByTestId('public-bot-view')).toHaveTextContent('Kyiv news')
    expect(screen.queryByTestId('hidden-content-notice')).not.toBeInTheDocument()
    expect(await generateMetadata(page('bots-library', ID))).toEqual({ title: 'Kyiv news', description: 'Daily news.' })
  })

  it('has the link that reports the bot, to the email of the legal pages, or to the terms where they name none', async () => {
    mockAccess = 'visible'
    renderIn('en', await PublicBotRoute({ access: 'visible', botId: ID }))
    expect(screen.getByRole('link', { name: 'Report this bot' }).getAttribute('href')).toContain(
      'mailto:owner@example.com?subject='
    )
  })

  it('leads the link that reports it to the terms of use where the legal pages name no owner', async () => {
    mockAccess = 'visible'
    mockOwner = null
    renderIn('en', await PublicBotRoute({ access: 'visible', botId: ID }))
    expect(screen.getByRole('link', { name: 'Report this bot' })).toHaveAttribute('href', '/en/terms')
  })

  it('shows it under the notice to an admin who previews the library, and keeps it from the search engines', async () => {
    mockAccess = 'preview'
    renderIn('en', await PublicBotRoute({ access: 'preview', botId: ID }))

    expect(screen.getByTestId('hidden-content-notice')).toBeInTheDocument()
    expect(await generateMetadata(page('bots-library', ID))).toMatchObject({ robots: { index: false, follow: false } })
  })

  it('does not find a bot that is not public, whoever asks', async () => {
    mockAccess = 'visible'
    mockBot = null

    await expect(PublicBotRoute({ access: 'visible', botId: ID })).rejects.toThrow('NOT_FOUND')
    expect(await generateMetadata(page('bots-library', ID))).toEqual({})
  })

  it('asks the visitor whose address opened too many pages to wait, with no bot and no robots of its own in the head (I-198)', async () => {
    mockAccess = 'visible'
    mockBot = new LibraryBusyError(15)

    renderIn('en', await PublicBotRoute({ access: 'visible', botId: ID }))

    expect(screen.getByTestId('library-busy')).toBeInTheDocument()
    expect(screen.getByTestId('library-busy-wait')).toHaveTextContent('15')
    expect(screen.queryByTestId('public-bot-view')).not.toBeInTheDocument()
    expect(await generateMetadata(page('bots-library', ID))).toEqual({})
  })

  it('throws any other failure of the reading, for the error page', async () => {
    mockAccess = 'visible'
    mockBot = new Error('The API answered 503')

    await expect(PublicBotRoute({ access: 'visible', botId: ID })).rejects.toThrow('503')
    await expect(generateMetadata(page('bots-library', ID))).rejects.toThrow('503')
  })
})
