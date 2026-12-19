import { jest } from '@jest/globals'
import { DropKnownLinks } from '../../../../../src/writing/application/deduplication/drop-known-links.js'
import { aCandidate } from '../../../../support/writing/builders/selected-candidate.js'

describe('DropKnownLinks', () => {
  it('keeps the first candidate of each link and drops the ones whose link is stored', async () => {
    const asked: string[][] = []
    const dropKnownLinks = new DropKnownLinks({
      storedLinks: (links) => {
        asked.push([...links])
        return Promise.resolve(new Set(['example.com/news/stored']))
      }
    })
    const first = aCandidate('a', { link: 'https://example.com/news/a?utm_medium=rss' })
    const twin = aCandidate('a-twin', { link: 'https://www.example.com/news/a/' })
    const stored = aCandidate('stored', { link: 'http://example.com/news/stored' })
    const fresh = aCandidate('b')

    await expect(dropKnownLinks.drop([first, twin, stored, fresh])).resolves.toEqual([first, fresh])
    expect(asked).toEqual([['example.com/news/a', 'example.com/news/stored', 'example.com/news/b']])
  })

  it('reads nothing when no candidate has a link', async () => {
    const storedLinks = jest.fn<(links: readonly string[]) => Promise<ReadonlySet<string>>>()
    await expect(
      new DropKnownLinks({ storedLinks }).drop([aCandidate('broken', { link: 'not a link' })])
    ).resolves.toEqual([])
    expect(storedLinks).not.toHaveBeenCalled()
  })
})
