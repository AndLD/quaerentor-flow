import {
  addFetchingServerSchema,
  checkFetchingServerSchema,
  fetcherNameSchema,
  pauseFetchingServerSchema,
  readersOf,
  type ReaderOf,
  removeFetchingServerSchema,
  ruleReads,
  saveFetchingRulesSchema,
  unreadSources
} from '../../src/index.js'

const SOURCES = ['google-news', 'feeds']
const main = (reads: ReaderOf['reads'] = null): ReaderOf => ({
  name: 'main',
  main: true,
  paused: false,
  checked: true,
  reads
})
const other = (name: string, reads: ReaderOf['reads'], rest: Partial<ReaderOf> = {}): ReaderOf => ({
  name,
  main: false,
  paused: false,
  checked: true,
  reads,
  ...rest
})

describe('who reads a source by the rules of the form (task 28.10)', () => {
  it('reads by all, only the sources named, and all but them', () => {
    expect(ruleReads({ kind: 'all' }, 'feeds')).toBe(true)
    expect(ruleReads({ kind: 'only', sources: ['feeds'] }, 'feeds')).toBe(true)
    expect(ruleReads({ kind: 'only', sources: ['feeds'] }, 'google-news')).toBe(false)
    expect(ruleReads({ kind: 'except', sources: ['feeds'] }, 'feeds')).toBe(false)
    expect(ruleReads({ kind: 'except', sources: [] }, 'feeds')).toBe(true)
  })

  it('has the main server read everything with no rule, and a server of the list nothing with none', () => {
    expect(readersOf('feeds', [main(), other('second', null)])).toEqual(['main'])
  })

  it('leaves out a server that is paused or has not passed a check, whatever its rule says, and never the main server', () => {
    const all = { kind: 'all' as const }
    expect(
      readersOf('feeds', [
        main(),
        other('a', all),
        other('b', all, { paused: true }),
        other('c', all, { checked: false })
      ])
    ).toEqual(['main', 'a'])
    expect(readersOf('feeds', [main({ kind: 'only', sources: [] }), other('b', all, { paused: true })])).toEqual([])
  })

  it('names the sources that nobody reads, in the order they are given', () => {
    expect(unreadSources(SOURCES, [main({ kind: 'only', sources: [] })])).toEqual(SOURCES)
    expect(
      unreadSources(SOURCES, [
        main({ kind: 'only', sources: [] }),
        other('second', { kind: 'only', sources: ['feeds'] })
      ])
    ).toEqual(['google-news'])
    expect(unreadSources(SOURCES, [main()])).toEqual([])
  })
})

describe('what the routes of the fetching servers take', () => {
  it('takes a name of lower case letters, digits and dashes that is not `main`', () => {
    expect(fetcherNameSchema.safeParse('second-1').success).toBe(true)
    for (const bad of ['main', 'Second', '1st', '', 'a b', 'a'.repeat(41)])
      expect(fetcherNameSchema.safeParse(bad).success).toBe(false)
  })

  it('takes no more than it names', () => {
    expect(addFetchingServerSchema.safeParse({ name: 'a', address: 'http://a:1', publicAddress: 'x' }).success).toBe(
      true
    )
    expect(
      addFetchingServerSchema.safeParse({ name: 'a', address: 'http://a:1', publicAddress: 'x', secret: 's' }).success
    ).toBe(false)
    expect(saveFetchingRulesSchema.safeParse({ readAtVersion: 1, rules: { main: { kind: 'all' } } }).success).toBe(true)
    expect(saveFetchingRulesSchema.safeParse({ readAtVersion: -1, rules: {} }).success).toBe(false)
    expect(saveFetchingRulesSchema.safeParse({ readAtVersion: 1, rules: { main: { kind: 'some' } } }).success).toBe(
      false
    )
    expect(pauseFetchingServerSchema.parse({ paused: true })).toEqual({ paused: true, confirmed: false })
    expect(removeFetchingServerSchema.parse({})).toEqual({ withoutWaiting: false })
    expect(checkFetchingServerSchema.parse({})).toEqual({ trustNewCertificate: false })
  })
})
