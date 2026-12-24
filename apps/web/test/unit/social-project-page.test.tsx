import { CONTENT_KEY, type ContentAccessKind } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import ContentOrUnknownPage, { generateMetadata } from '../../src/app/[locale]/(site)/[...rest]/page'
import { messages } from '../../src/i18n/messages'
import { CONTENT_CATALOG, CONTENT_KIND } from '../../src/lib/site/content-catalog'
import { contentPageAt } from '../../src/lib/site/content-pages'
import { renderIn } from './render'

let mockAccess: ContentAccessKind | null = null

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
jest.mock('../../src/lib/site/social-project-texts', () => ({
  socialProjectTranslator: () => Promise.resolve((key: 'title') => messages.en.SocialProject[key])
}))
// The content is the component's own test
jest.mock('../../src/components/social-project/social-project-page', () => ({
  SocialProjectPage: () => <p data-testid="social-project-content" />
}))

const SOCIAL = { params: Promise.resolve({ rest: ['social-project'] }) }
const UNKNOWN = { params: Promise.resolve({ rest: ['no-such-page'] }) }

beforeEach(() => {
  mockAccess = null
})

describe('the page of the social project (tasks 14.14 and 14.2), one route with the unknown addresses', () => {
  it('has a page for every page of the catalog', () => {
    for (const { key, kind, path } of CONTENT_CATALOG) {
      // The page of the library itself is task 25.3's; the pages of its bots are under it already (bots-library-route.test.tsx)
      if (kind === CONTENT_KIND.Page && key !== CONTENT_KEY.BotsLibrary) {
        expect(contentPageAt(path.slice(1).split('/'))).not.toBeNull()
      }
    }
    expect(contentPageAt(['social-project'])).not.toBeNull()
    expect(contentPageAt(['social-project', 'x'])).toBeNull()
    expect(contentPageAt(['no-such-page'])).toBeNull()
  })

  it('answers a hidden page as it answers an unknown address, and has no metadata that names it', async () => {
    await expect(ContentOrUnknownPage(SOCIAL)).rejects.toThrow('NOT_FOUND')
    await expect(ContentOrUnknownPage(UNKNOWN)).rejects.toThrow('NOT_FOUND')
    expect(await generateMetadata(SOCIAL)).toEqual({})
    expect(await generateMetadata(UNKNOWN)).toEqual({})
  })

  it('shows its content to everyone once it is visible, with no notice and open to the search engines', async () => {
    mockAccess = 'visible'
    renderIn('en', await ContentOrUnknownPage(SOCIAL))

    expect(screen.getByTestId('social-project-content')).toBeInTheDocument()
    expect(screen.queryByTestId('hidden-content-notice')).not.toBeInTheDocument()
    expect(await generateMetadata(SOCIAL)).toEqual({ title: messages.en.SocialProject.title })
    // Another address stays unknown whatever is visible
    await expect(ContentOrUnknownPage(UNKNOWN)).rejects.toThrow('NOT_FOUND')
  })

  it('shows an admin who previews it the content under a notice, and tells the search engines not to index it', async () => {
    mockAccess = 'preview'
    renderIn('en', await ContentOrUnknownPage(SOCIAL))

    expect(screen.getByTestId('social-project-content')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('Visitors do not see this')
    expect(await generateMetadata(SOCIAL)).toEqual({
      title: messages.en.SocialProject.title,
      robots: { index: false, follow: false }
    })
  })
})
