import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  type AreaChange,
  type BotVersionSummary,
  VERSION_MAKER,
  type VersionMaker
} from '@quaerentor/contracts'
import type { AuditRecord } from '../../src/access/application/audit-repository.js'
import { AdminBotHistory } from '../../src/admin-bots/application/admin-bot-history.js'
import type { BotHistory } from '../../src/bots/application/bot-history.js'

// The history of a bot's versions for the admin area (I-205): the admin who made a version, found in the audit log, and the address of a private source that is never given.

const BOT = '00000000-0000-4000-8000-0000000000b1'
const OTHER_BOT = '00000000-0000-4000-8000-0000000000b2'
const at = '2026-12-26T10:00:00.000Z'
const minute = (offset: number): Date => new Date(new Date(at).getTime() + offset * 60_000)

const summary = (version: number, maker: VersionMaker, when = at): BotVersionSummary => ({
  version,
  at: when,
  maker,
  byGuest: null,
  first: version === 1,
  areas: [],
  unreadable: false
})

const entry = (
  action: string,
  actor: string | null,
  targetId: string | null,
  when: Date,
  change: Record<string, unknown> = {}
): AuditRecord => ({
  id: `${action}-${actor ?? 'none'}-${String(when.getTime())}`,
  at: when,
  actor: actor === null ? null : { id: actor, email: `${actor}@example.com` },
  action,
  target: { type: targetId === BOT ? AUDIT_TARGET.Bot : AUDIT_TARGET.LibraryEntry, id: targetId, email: null },
  change
})

function setUp(log: readonly AuditRecord[]): { history: AdminBotHistory; asked: unknown[][]; reads: unknown[][] } {
  const asked: unknown[][] = []
  const reads: unknown[][] = []
  const privateLine: AreaChange = {
    area: 'sources',
    removed: [],
    added: [
      { key: 'feed', value: 'https://hidden.example/feed', private: true },
      { key: 'feed', value: 'https://open.example/feed' }
    ]
  }
  const fake: Pick<BotHistory, 'page' | 'detail'> = {
    page: (userId, botId, after) => {
      reads.push([userId, botId, after])
      return Promise.resolve(
        botId === BOT
          ? {
              versions: [
                summary(3, VERSION_MAKER.Admin),
                summary(2, VERSION_MAKER.User, new Date(minute(-30)).toISOString()),
                summary(1, VERSION_MAKER.Unknown, new Date(minute(-90)).toISOString())
              ],
              next: null
            }
          : null
      )
    },
    detail: (userId, botId, version) => {
      reads.push([userId, botId, version])
      return Promise.resolve(
        botId === BOT
          ? {
              ...summary(version, VERSION_MAKER.Admin),
              changes: [privateLine],
              sites: {
                known: true,
                added: [
                  { kind: 'feed', address: 'https://hidden.example/feed', private: true, runId: null },
                  { kind: 'feed', address: 'https://open.example/feed', private: false, runId: null }
                ],
                removed: [{ kind: 'site', address: 'https://gone.example', private: true, runId: null }]
              },
              previous: version - 1
            }
          : null
      )
    }
  }
  const history = new AdminBotHistory(fake, {
    between: (actions, from, to) => {
      asked.push([actions, from, to])
      return Promise.resolve(
        log.filter((each) => actions.includes(each.action as never) && each.at >= from && each.at <= to)
      )
    }
  })
  return { history, asked, reads }
}

describe("the admin area's history of a bot's versions", () => {
  it('reads any bot, for the user it names none, and has nothing for a bot that is not there', async () => {
    const { history, reads } = setUp([])

    expect(await history.page(OTHER_BOT)).toBeNull()
    expect(await history.detail(OTHER_BOT, 1)).toBeNull()
    await history.page(BOT, 7)

    expect(reads).toEqual([
      [null, OTHER_BOT, undefined],
      [null, OTHER_BOT, 1],
      [null, BOT, 7]
    ])
  })

  it('names the admin who switched a source of that bot at that moment, and asks the log for no other version', async () => {
    const { history, asked } = setUp([
      entry(AUDIT_ACTION.BotSourceSwitch, 'ann-admin', BOT, minute(0)),
      entry(AUDIT_ACTION.BotSourceSwitch, 'ben-admin', OTHER_BOT, minute(0))
    ])

    const page = await history.page(BOT)

    expect(page?.versions.map(({ version, admin }) => [version, admin])).toEqual([
      [3, { id: 'ann-admin', email: 'ann-admin@example.com' }],
      [2, null],
      [1, null]
    ])
    expect(asked).toHaveLength(1)
  })

  it('names the one admin who changed an address of a feed within the minutes, and no one when two did or the log has none', async () => {
    const edit = (actor: string, offset: number): AuditRecord =>
      entry(AUDIT_ACTION.LibraryEntryEdit, actor, 'entry-1', minute(offset), { host: 'feed.example' })
    const named = await setUp([edit('ann-admin', 1), edit('ann-admin', 1.5)]).history.page(BOT)
    const two = await setUp([edit('ann-admin', 1), edit('ben-admin', 1.5)]).history.page(BOT)
    const none = await setUp([]).history.page(BOT)
    const late = await setUp([edit('ann-admin', 3)]).history.page(BOT)
    const nameOnly = await setUp([
      entry(AUDIT_ACTION.LibraryEntryEdit, 'ann-admin', 'entry-1', minute(1), { name: 'Another' })
    ]).history.page(BOT)

    expect(named?.versions[0]?.admin?.id).toBe('ann-admin')
    expect(two?.versions[0]?.admin).toBeNull()
    expect(none?.versions[0]?.admin).toBeNull()
    expect(late?.versions[0]?.admin).toBeNull()
    expect(nameOnly?.versions[0]?.admin).toBeNull()
    // The version is still an admin's: only who is not told
    expect(two?.versions[0]?.maker).toBe(VERSION_MAKER.Admin)
  })

  it('names no one when a switch of a source and an edit of a feed of two admins stand together, or an entry is the server’s own', async () => {
    const both = setUp([
      entry(AUDIT_ACTION.LibraryEntryEdit, 'ben-admin', 'entry-1', minute(0.5), { host: 'feed.example' }),
      entry(AUDIT_ACTION.BotSourceSwitch, 'ann-admin', BOT, minute(1))
    ])
    const same = setUp([
      entry(AUDIT_ACTION.LibraryEntryEdit, 'ann-admin', 'entry-1', minute(0.5), { host: 'feed.example' }),
      entry(AUDIT_ACTION.BotSourceSwitch, 'ann-admin', BOT, minute(1))
    ])
    const commanded = setUp([entry(AUDIT_ACTION.BotSourceSwitch, null, BOT, minute(1))])

    expect((await both.history.page(BOT))?.versions[0]?.admin).toBeNull()
    expect((await same.history.page(BOT))?.versions[0]?.admin?.id).toBe('ann-admin')
    expect((await commanded.history.page(BOT))?.versions[0]?.admin).toBeNull()
  })

  it('gives the address of a private source to no admin, in a line or a site, and the rest as it is', async () => {
    const { history } = setUp([entry(AUDIT_ACTION.BotSourceSwitch, 'ann-admin', BOT, minute(0))])

    const detail = await history.detail(BOT, 3)

    expect(detail?.changes[0]?.added).toEqual([
      { key: 'feed', value: '', private: true },
      { key: 'feed', value: 'https://open.example/feed' }
    ])
    expect(detail?.sites.added.map(({ address, private: isPrivate }) => [address, isPrivate])).toEqual([
      ['', true],
      ['https://open.example/feed', false]
    ])
    expect(detail?.sites.removed[0]?.address).toBe('')
    expect(JSON.stringify(detail)).not.toContain('hidden.example')
    expect(JSON.stringify(detail)).not.toContain('gone.example')
    expect(detail?.admin?.id).toBe('ann-admin')
  })
})

describe('a site that became private in the very version that is opened (I-205)', () => {
  it('is hidden on the side where it was still public too', async () => {
    const address = 'https://turned.example/rss'
    const { history } = setUp([])
    const fake = history as unknown as { history: { detail: unknown } }
    fake.history.detail = () =>
      Promise.resolve({
        ...summary(2, VERSION_MAKER.User),
        changes: [
          {
            area: 'sources',
            removed: [{ key: 'feed', value: address }],
            added: [{ key: 'feed', value: address, private: true }]
          }
        ],
        sites: {
          known: true,
          added: [{ kind: 'feed', address, private: true, runId: null }],
          removed: [{ kind: 'feed', address, private: false, runId: null }]
        },
        previous: 1
      })

    const detail = await history.detail(BOT, 2)

    expect(JSON.stringify(detail)).not.toContain('turned.example')
    expect(detail?.sites.removed[0]).toMatchObject({ address: '', private: true })
  })
})
