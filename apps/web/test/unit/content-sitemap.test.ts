/**
 * @jest-environment node
 */
import { CONTENT_CATALOG } from '../../src/lib/site/content-catalog'
import { sitemapOf } from '../../src/lib/site/search'

// Another task puts a page of the content that can be hidden into the list of pages, whatever the order of the merges (I-163 adds the documentation to it)
jest.mock('../../src/lib/site/pages', () => ({
  ...jest.requireActual<object>('../../src/lib/site/pages'),
  SITEMAP_PATHS: ['', '/plans', '/social-project', '/docs']
}))

const settings = { origin: 'https://flow.example.test', token: null }
const urls = (visible?: readonly string[]): string[] => sitemapOf(settings, visible).map(({ url }) => url)

describe('the sitemap and the content that can be hidden (task 14.14)', () => {
  it('has a path of the catalog in the list of pages for this test to mean something', () => {
    expect(CONTENT_CATALOG.map(({ path }) => path)).toContain('/social-project')
  })

  it('leaves out a page of the content that no one told is visible, whatever else lists it', () => {
    expect(urls()).not.toEqual(expect.arrayContaining([expect.stringContaining('social-project')]))
    expect(urls([])).not.toEqual(expect.arrayContaining([expect.stringContaining('social-project')]))
    expect(urls()).toEqual(
      expect.arrayContaining(['https://flow.example.test/en/docs', 'https://flow.example.test/uk/plans'])
    )
  })

  it('lists it once, in each language, when it is visible', () => {
    const listed = urls(['/social-project']).filter((url) => url.includes('social-project'))
    expect(listed).toEqual([
      'https://flow.example.test/uk/social-project',
      'https://flow.example.test/en/social-project',
      'https://flow.example.test/ru/social-project',
      'https://flow.example.test/fr/social-project',
      'https://flow.example.test/de/social-project',
      'https://flow.example.test/pl/social-project'
    ])
  })
})
