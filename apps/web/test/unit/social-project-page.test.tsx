import type { ContentAccessKind } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import SocialProjectRoute, { generateMetadata } from '../../src/app/[locale]/(site)/social-project/page'
import { messages } from '../../src/i18n/messages'
import { renderIn } from './render'

let mockAccess: ContentAccessKind | null = null

jest.mock('../../src/lib/site/content', () => ({
  readContentAccessOf: () => Promise.resolve(mockAccess),
  requireContent: () => {
    if (mockAccess === null) throw new Error('NOT_FOUND')
    return Promise.resolve(mockAccess)
  }
}))
jest.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: 'title') => messages.en.SocialProject[key])
}))
// The content is the component's own test
jest.mock('../../src/components/social-project/social-project-page', () => ({
  SocialProjectPage: () => <p data-testid="social-project-content" />
}))

beforeEach(() => {
  mockAccess = null
})

describe('the page of the social project (task 14.14)', () => {
  it('is not found while the content is hidden from the visitor, and has no metadata that names it', async () => {
    await expect(SocialProjectRoute()).rejects.toThrow('NOT_FOUND')
    expect(await generateMetadata()).toEqual({})
  })

  it('shows its content to everyone once it is visible, with no notice and open to the search engines', async () => {
    mockAccess = 'visible'
    renderIn('en', await SocialProjectRoute())

    expect(screen.getByTestId('social-project-content')).toBeInTheDocument()
    expect(screen.queryByTestId('hidden-content-notice')).not.toBeInTheDocument()
    expect(await generateMetadata()).toEqual({ title: messages.en.SocialProject.title })
  })

  it('shows an admin who previews it the content under a notice, and tells the search engines not to index it', async () => {
    mockAccess = 'preview'
    renderIn('en', await SocialProjectRoute())

    expect(screen.getByTestId('social-project-content')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('Visitors do not see this')
    expect(await generateMetadata()).toEqual({
      title: messages.en.SocialProject.title,
      robots: { index: false, follow: false }
    })
  })
})
