import type { FetchingServer, FetchingServers } from '@quaerentor/contracts'
import { called, NO_ANSWER } from '../../src/components/admin/outside-sources/fetching-call'
import {
  bodyOf,
  changed,
  differences,
  draftOf,
  draftsOf,
  mainStopped,
  mergeDrafts,
  readBy,
  readingTable,
  ruleOf,
  unreadAfter,
  unreadIfPaused,
  unreadIfRemoved,
  withMainStopped
} from '../../src/components/admin/outside-sources/fetching-draft'

const NONE = { requests: 0, refused: 0, failed: 0 }
const server = (name: string, rest: Partial<FetchingServer> = {}): FetchingServer => ({
  name,
  main: false,
  address: null,
  publicAddress: null,
  paused: false,
  checked: true,
  pinned: false,
  answers: true,
  since: null,
  reads: { kind: 'only', sources: ['google-news'] },
  open: 0,
  day: NONE,
  week: NONE,
  ...rest
})
const MAIN = server('main', { main: true, reads: { kind: 'all' } })
const view = (servers: FetchingServer[]): FetchingServers => ({
  version: 1,
  sources: ['google-news', 'feeds'],
  servers,
  now: '2026-12-30T10:00:00.000Z'
})

describe('the drafts of the form of the fetching servers', () => {
  it('turns a rule into a draft and back, a server with no rule reading nothing', () => {
    expect(draftOf(null)).toEqual({ mode: 'only', sources: [] })
    expect(draftOf({ kind: 'all' })).toEqual({ mode: 'all', sources: [] })
    expect(draftOf({ kind: 'except', sources: ['feeds'] })).toEqual({ mode: 'except', sources: ['feeds'] })
    expect(ruleOf({ mode: 'all', sources: [] })).toEqual({ kind: 'all' })
    expect(ruleOf({ mode: 'only', sources: ['feeds'] })).toEqual({ kind: 'only', sources: ['feeds'] })
  })

  it('gives a draft to the main server and to the servers that passed a check, and no body for the others', () => {
    const shown = view([MAIN, server('a'), server('b', { checked: false, reads: null })])
    expect(Object.keys(draftsOf(shown))).toEqual(['main', 'a'])
    expect(bodyOf(draftsOf(shown))).toEqual({ main: { kind: 'all' }, a: { kind: 'only', sources: ['google-news'] } })
  })

  it('says whether the form differs from the servers, in the order of the sources or not', () => {
    const shown = view([MAIN, server('a', { reads: { kind: 'only', sources: ['google-news', 'feeds'] } })])
    const drafts = draftsOf(shown)
    expect(changed(shown, drafts)).toBe(false)
    expect(changed(shown, { ...drafts, a: { mode: 'only', sources: ['feeds', 'google-news'] } })).toBe(false)
    expect(changed(shown, { ...drafts, a: { mode: 'only', sources: ['feeds'] } })).toBe(true)
    expect(changed(shown, { ...drafts, a: { mode: 'all', sources: [] } })).toBe(true)
  })

  it('says who reads each source now and after, and what would be left unread', () => {
    const shown = view([MAIN, server('a')])
    const drafts = { ...draftsOf(shown), main: { mode: 'except' as const, sources: ['google-news'] } }
    expect(readingTable(shown, drafts)).toEqual([
      { source: 'google-news', now: ['main', 'a'], after: ['a'] },
      { source: 'feeds', now: ['main'], after: ['main'] }
    ])
    expect(unreadAfter(shown, { ...drafts, a: { mode: 'only', sources: [] } })).toEqual(['google-news'])
    expect(readBy({ mode: 'except', sources: ['feeds'] }, shown.sources)).toEqual(['google-news'])
  })

  it('says what a pause or a taking away would leave unread, counted as the servers work now and as they would once all worked', () => {
    const shown = view([{ ...MAIN, reads: { kind: 'except', sources: ['google-news'] } }, server('a')])
    expect(unreadIfPaused(shown, 'a')).toEqual(['google-news'])
    expect(unreadIfRemoved(shown, 'a')).toEqual(['google-news'])
    const paused = view([
      { ...MAIN, reads: { kind: 'except', sources: ['google-news'] } },
      server('a'),
      server('b', { paused: true })
    ])
    expect(unreadIfRemoved(paused, 'a')).toEqual(['google-news'])
    expect(unreadIfPaused(view([MAIN, server('a')]), 'a')).toEqual([])
  })

  it('fills the main server`s part from the shortcut, and gives it back', () => {
    const only = { mode: 'only' as const, sources: ['google-news'] }
    expect(withMainStopped({ mode: 'all', sources: [] }, ['google-news'], true)).toEqual({
      mode: 'except',
      sources: ['google-news']
    })
    expect(withMainStopped({ mode: 'except', sources: ['feeds'] }, ['google-news'], true)).toEqual({
      mode: 'except',
      sources: ['feeds', 'google-news']
    })
    expect(withMainStopped({ mode: 'only', sources: ['google-news', 'feeds'] }, ['google-news'], true)).toEqual({
      mode: 'only',
      sources: ['feeds']
    })
    expect(withMainStopped({ mode: 'except', sources: ['google-news'] }, ['google-news'], false)).toEqual({
      mode: 'all',
      sources: []
    })
    expect(withMainStopped({ mode: 'except', sources: ['google-news', 'feeds'] }, ['google-news'], false)).toEqual({
      mode: 'except',
      sources: ['feeds']
    })
    expect(withMainStopped({ mode: 'only', sources: ['feeds'] }, ['google-news'], false)).toEqual({
      mode: 'only',
      sources: ['feeds', 'google-news']
    })
    expect(withMainStopped({ mode: 'all', sources: [] }, ['google-news'], false)).toEqual({ mode: 'all', sources: [] })
    const drafts = { main: { mode: 'except' as const, sources: ['google-news'] }, a: only }
    expect(mainStopped(drafts, 'a', ['google-news', 'feeds'])).toBe(true)
    expect(mainStopped({ ...drafts, a: { mode: 'all', sources: [] } }, 'a', ['google-news'])).toBe(false)
    expect(mainStopped({ main: { mode: 'all', sources: [] }, a: only }, 'a', ['google-news'])).toBe(false)
    expect(mainStopped({ main: drafts.main }, 'a', ['google-news'])).toBe(false)
  })

  it('names what another admin changed since the form was opened', () => {
    const opened = view([MAIN, server('a'), server('gone'), server('wait', { checked: false })])
    const current = view([
      MAIN,
      server('a', { paused: true, reads: { kind: 'all' } }),
      server('wait', { checked: true }),
      server('new')
    ])
    expect(differences(opened, current)).toEqual([
      { kind: 'paused', name: 'a' },
      { kind: 'reads', name: 'a' },
      { kind: 'checked', name: 'wait' },
      { kind: 'added', name: 'new' },
      { kind: 'removed', name: 'gone' }
    ])
    expect(differences(current, view([MAIN, server('a', { paused: false, reads: { kind: 'all' } })]))).toContainEqual({
      kind: 'resumed',
      name: 'a'
    })
  })

  it('keeps what an admin edited over the servers as they stand, and takes the rest from them', () => {
    const before = view([MAIN, server('a'), server('b')])
    const mine = { ...draftsOf(before), a: { mode: 'all' as const, sources: [] } }
    const now = view([MAIN, server('a'), server('b', { reads: { kind: 'all' } })])

    const kept = mergeDrafts(before, mine, now)

    expect(kept.clashed).toBe(false)
    expect(kept.drafts['a']).toEqual({ mode: 'all', sources: [] })
    expect(kept.drafts['b']).toEqual({ mode: 'all', sources: [] })
    const clash = mergeDrafts(
      before,
      mine,
      view([MAIN, server('a', { reads: { kind: 'only', sources: ['feeds'] } }), server('b')])
    )
    expect(clash.clashed).toBe(true)
    expect(clash.drafts['a']).toEqual({ mode: 'all', sources: [] })
  })
})

describe('the calls of the fetching servers', () => {
  it('says what a call came to: its answer, the code of a refusal with its message, an answer that is none, and no answer', async () => {
    expect(await called(Promise.resolve({ data: { x: 1 } }))).toEqual({ ok: true, data: { x: 1 } })
    expect(await called(Promise.resolve({ error: { code: 'fetcher_refused', message: 'name-taken' } }))).toEqual({
      ok: false,
      code: 'fetcher_refused',
      message: 'name-taken'
    })
    expect(await called(Promise.resolve({ error: 'what is this' }))).toEqual({
      ok: false,
      code: 'internal',
      message: ''
    })
    expect(await called(Promise.reject(new Error('down')))).toEqual({ ok: false, code: NO_ANSWER, message: '' })
  })
})
