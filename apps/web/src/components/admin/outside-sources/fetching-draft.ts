import {
  type FetchingRule,
  type FetchingServer,
  type FetchingServers,
  MAIN_FETCHER,
  readersOf,
  type ReaderOf,
  ruleReads,
  unreadSources
} from '@quaerentor/contracts'

/** What a server reads, as the form holds it while an admin edits: everything, only the sources ticked, or everything except those ticked. */
export interface Draft {
  readonly mode: FetchingRule['kind']
  readonly sources: readonly string[]
}

/** The drafts of the servers that may be given something: the main server, and each server of the list that passed a check, by name. */
export type Drafts = Readonly<Record<string, Draft>>

/** A rule as a draft: a server of the list with none reads nothing, which is "only" with none ticked. */
export function draftOf(rule: FetchingRule | null): Draft {
  if (rule === null) return { mode: 'only', sources: [] }
  return rule.kind === 'all' ? { mode: 'all', sources: [] } : { mode: rule.kind, sources: [...rule.sources] }
}

/** A draft as the rule that is saved. */
export const ruleOf = ({ mode, sources }: Draft): FetchingRule =>
  mode === 'all' ? { kind: 'all' } : { kind: mode, sources: [...sources] }

/** The drafts of a view: what each server reads now. A server that has not passed a check has no draft: it is given nothing yet. */
export function draftsOf(view: FetchingServers): Drafts {
  return Object.fromEntries(
    view.servers.filter((server) => server.main || server.checked).map((server) => [server.name, draftOf(server.reads)])
  )
}

export const sameDraft = (one: Draft, other: Draft): boolean =>
  one.mode === other.mode &&
  (one.mode === 'all' ||
    (one.sources.length === other.sources.length && one.sources.every((s) => other.sources.includes(s))))

/** Whether the form differs from what the servers read now. */
export const changed = (view: FetchingServers, drafts: Drafts): boolean => {
  const now = draftsOf(view)
  return Object.keys(drafts).some((name) => !sameDraft(drafts[name] ?? draftOf(null), now[name] ?? draftOf(null)))
}

/** The rules to save: those of the main server and of each server that has a draft. */
export const bodyOf = (drafts: Drafts): Record<string, FetchingRule> =>
  Object.fromEntries(Object.entries(drafts).map(([name, draft]) => [name, ruleOf(draft)]))

/** The servers as the form would leave them: each one's rule is its draft, and its pause and check are as they are now. */
export const readersFrom = (view: FetchingServers, drafts: Drafts): ReaderOf[] =>
  view.servers.map((server) => ({
    name: server.name,
    main: server.main,
    paused: server.paused,
    checked: server.checked,
    reads: drafts[server.name] === undefined ? server.reads : ruleOf(drafts[server.name] as Draft)
  }))

/** Who reads each source now and after the save, by name, the main server first. */
export function readingTable(
  view: FetchingServers,
  drafts: Drafts
): { source: string; now: string[]; after: string[] }[] {
  const now = readersFrom(view, draftsOf(view))
  const after = readersFrom(view, drafts)
  return view.sources.map((source) => ({ source, now: readersOf(source, now), after: readersOf(source, after) }))
}

/** The sources that no server would read after the save. */
export const unreadAfter = (view: FetchingServers, drafts: Drafts): string[] =>
  unreadSources(view.sources, readersFrom(view, drafts))

/** The sources that nobody would read if a server were paused, as the servers stand now. */
export function unreadIfPaused(view: FetchingServers, name: string): string[] {
  const servers = readersFrom(view, {}).map((server) => (server.name === name ? { ...server, paused: true } : server))
  const already = unreadSources(view.sources, readersFrom(view, {}))
  return unreadSources(view.sources, servers).filter((source) => !already.includes(source))
}

/** The sources that no server would read if a server were taken away, as the servers stand now and every one worked: the sources it alone is given. */
export function unreadIfRemoved(view: FetchingServers, name: string): string[] {
  const now = readersFrom(view, {})
  const working = now.map((server) => ({ ...server, paused: false }))
  // Unread as the servers work now, or once every paused one worked again: the second leaves a source unread for good
  const newly = (servers: ReaderOf[]): string[] => {
    const already = unreadSources(view.sources, servers)
    return unreadSources(
      view.sources,
      servers.filter((server) => server.name !== name)
    ).filter((source) => !already.includes(source))
  }
  return view.sources.filter((source) => newly(now).includes(source) || newly(working).includes(source))
}

/** The sources that a server reads by its draft, among those that there are. */
export const readBy = (draft: Draft, sources: readonly string[]): string[] =>
  sources.filter((source) => ruleReads(ruleOf(draft), source))

/**
 * The shortcut beside a server that is given only some sources: "Stop reading them on the main server". Whether it is ticked: the main server reads none of them. Ticking it takes
 * those sources out of the main server's part of the form, and unticking gives them back; the main server's rule is changed by hand as well.
 */
export function mainStopped(drafts: Drafts, name: string, sources: readonly string[]): boolean {
  const own = drafts[name]
  const main = drafts[MAIN_FETCHER]
  if (own === undefined || main === undefined || own.mode !== 'only') return false
  const theirs = readBy(own, sources)
  return theirs.length > 0 && theirs.every((source) => !ruleReads(ruleOf(main), source))
}

/** The main server's draft with `named` taken out of what it reads (or given back). */
export function withMainStopped(main: Draft, named: readonly string[], stop: boolean): Draft {
  const set = new Set(main.sources)
  if (stop) {
    if (main.mode === 'all') return { mode: 'except', sources: [...named] }
    for (const source of named) {
      if (main.mode === 'except') set.add(source)
      else set.delete(source)
    }
    return { mode: main.mode, sources: [...set] }
  }
  if (main.mode === 'all') return main
  for (const source of named) {
    if (main.mode === 'except') set.delete(source)
    else set.add(source)
  }
  // Nothing excepted any more is everything again
  if (main.mode === 'except' && set.size === 0) return { mode: 'all', sources: [] }
  return { mode: main.mode, sources: [...set] }
}

/** What another admin changed in the servers since the form was opened, for the one who finds out at the save. */
export type Difference = {
  readonly kind: 'added' | 'removed' | 'paused' | 'resumed' | 'checked' | 'reads'
  readonly name: string
}

export function differences(opened: FetchingServers, current: FetchingServers): Difference[] {
  const found: Difference[] = []
  const was = new Map<string, FetchingServer>(opened.servers.map((server) => [server.name, server]))
  const is = new Map<string, FetchingServer>(current.servers.map((server) => [server.name, server]))
  for (const [name, server] of is) {
    const before = was.get(name)
    if (before === undefined) found.push({ kind: 'added', name })
    else {
      if (before.paused !== server.paused) found.push({ kind: server.paused ? 'paused' : 'resumed', name })
      if (!before.checked && server.checked) found.push({ kind: 'checked', name })
      if (!sameDraft(draftOf(before.reads), draftOf(server.reads))) found.push({ kind: 'reads', name })
    }
  }
  for (const name of was.keys()) if (!is.has(name)) found.push({ kind: 'removed', name })
  return found
}

/**
 * The drafts after the servers were read again, with what the admin edited kept and what they did not edit taken from the servers as they stand: a form that was never touched never
 * puts back what another admin saved. `clashed` says that a server the admin edited was changed by another admin meanwhile.
 */
export function mergeDrafts(
  previous: FetchingServers,
  mine: Drafts,
  next: FetchingServers
): { drafts: Drafts; clashed: boolean } {
  const before = draftsOf(previous)
  let clashed = false
  const drafts = Object.fromEntries(
    next.servers
      .filter((server) => server.main || server.checked)
      .map((server): [string, Draft] => {
        const own = mine[server.name]
        const was = before[server.name]
        if (own !== undefined && was !== undefined && !sameDraft(own, was)) {
          const old = previous.servers.find((each) => each.name === server.name)
          if (old !== undefined && !sameDraft(draftOf(old.reads), draftOf(server.reads))) clashed = true
          return [server.name, own]
        }
        return [server.name, draftOf(server.reads)]
      })
  )
  return { drafts, clashed }
}
