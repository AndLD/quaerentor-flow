import { LIBRARY_KIND, SOURCE_KIND } from '@quaerentor/contracts'
import { LibraryCopies } from '../../../src/library/application/library-copies.js'
import { normalizedAddress } from '../../../src/library/domain/library-entry.js'
import type { BotEntry, LibraryRepository } from '../../../src/library/application/library-repository.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'

const use = (address: string, isPrivate: boolean, kind: string = LIBRARY_KIND.Feed): BotEntry =>
  ({ entry: { id: address, kind, address }, found: false, private: isPrivate }) as unknown as BotEntry

const copiesOf = (uses: BotEntry[], copied: string[] = []): LibraryCopies =>
  new LibraryCopies(
    {
      usesOf: () => Promise.resolve(uses),
      copyUses: (from: string, to: string) => {
        copied.push(`${from}>${to}`)
        return Promise.resolve()
      }
    } as unknown as LibraryRepository,
    { now: () => new Date('2026-12-27T10:00:00Z') }
  )

const feedsOf = (configuration: typeof ownerConfiguration): string[] =>
  configuration.sources.sources.flatMap((source) =>
    source.kind === SOURCE_KIND.Rss ? source.feeds.map(({ url }) => url) : []
  )

describe('what a copy of a bot takes of the library (22.1)', () => {
  it('gives the set of the original to the copy', async () => {
    const copied: string[] = []
    await copiesOf([], copied).copy('from', 'to')

    expect(copied).toEqual(['from>to'])
  })

  it('leaves out of the settings the feeds that the original keeps private, and nothing else', async () => {
    const [first, second] = feedsOf(ownerConfiguration)
    const kept = await copiesOf([
      use(normalizedAddress(LIBRARY_KIND.Feed, first ?? '') ?? '', true),
      use(second ?? '', false),
      use('hidden.example', true, LIBRARY_KIND.Domain)
    ]).withoutPrivate('from', ownerConfiguration)

    expect(feedsOf(kept)).toEqual(feedsOf(ownerConfiguration).filter((url) => url !== first))
    expect(kept.destinations).toEqual(ownerConfiguration.destinations)
  })

  it('leaves out a private feed whose address is not one that the library can read, by the address as it stands', async () => {
    const odd = {
      ...ownerConfiguration,
      sources: {
        sources: [
          { kind: 'rss', id: 'rss', enabled: true, maxCandidates: 10, feeds: [{ domain: 'x', url: 'not an address' }] }
        ]
      }
    }

    const kept = await copiesOf([use('not an address', true)]).withoutPrivate(
      'from',
      odd as unknown as typeof ownerConfiguration
    )

    expect(feedsOf(kept)).toEqual([])
  })

  it('returns the settings as they are when no feed is private', async () => {
    expect(await copiesOf([use('x', false)]).withoutPrivate('from', ownerConfiguration)).toBe(ownerConfiguration)
  })
})
