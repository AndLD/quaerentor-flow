import {
  AUDIT_ACTION,
  type AdminBotVersionDetail,
  type AdminBotVersionPage,
  type AreaChange,
  type BotVersionDetail,
  type BotVersionPage,
  type BotVersionSummary,
  VERSION_MAKER,
  type VersionAdmin,
  type VersionSite
} from '@quaerentor/contracts'
import type { AuditLog } from '../../access/index.js'
import type { BotHistory } from '../../bots/index.js'

// The history of a bot's versions in the admin area (I-205): the user's own table and comparison (`BotHistory`, I-204) read for any bot, with the admin who
// made a version that an admin made, and no address of a source that its user keeps private. The permission is the route's; this reads what it is asked.

/** The token of `AdminBotHistory` among the providers. */
export const ADMIN_BOT_HISTORY = Symbol('AdminBotHistory')

/** The actions of the log that make a version of a bot in the name of its user: switching one of its sources, and changing the address of a feed that it uses. */
const VERSION_MAKING_ACTIONS = [AUDIT_ACTION.BotSourceSwitch, AUDIT_ACTION.LibraryEntryEdit] as const

/** How long before a version's moment and after it an entry of the log may stand: the log is written when the action has ended, a little after the version. */
const BEFORE_MS = 5000
const AFTER_MS = 120_000

/** What an admin sees of a source that its user keeps private: that there is one, never where. */
const HIDDEN_ADDRESS = ''

const hiddenLines = (changes: readonly AreaChange[]): AreaChange[] =>
  changes.map((change) => ({
    ...change,
    removed: change.removed.map((item) => (item.private === true ? { ...item, value: HIDDEN_ADDRESS } : item)),
    added: change.added.map((item) => (item.private === true ? { ...item, value: HIDDEN_ADDRESS } : item))
  }))

const hiddenSites = (sites: readonly VersionSite[]): VersionSite[] =>
  sites.map((site) => (site.private ? { ...site, address: HIDDEN_ADDRESS } : site))

/** Reads the history of any bot for the admin area, and names the admin of each version that an admin made, by the audit log. */
export class AdminBotHistory {
  constructor(
    private readonly history: Pick<BotHistory, 'page' | 'detail'>,
    private readonly log: Pick<AuditLog, 'between'>
  ) {}

  async page(botId: string, after?: number): Promise<AdminBotVersionPage | null> {
    const page: BotVersionPage | null = await this.history.page(null, botId, after)
    if (page === null) return null
    const versions = await Promise.all(page.versions.map((version) => this.withAdmin(botId, version)))
    return { ...page, versions }
  }

  async detail(botId: string, version: number): Promise<AdminBotVersionDetail | null> {
    const detail: BotVersionDetail | null = await this.history.detail(null, botId, version)
    if (detail === null) return null
    const { sites } = detail
    return {
      ...(await this.withAdmin(botId, detail)),
      changes: hiddenLines(detail.changes),
      sites: { ...sites, added: hiddenSites(sites.added), removed: hiddenSites(sites.removed) }
    }
  }

  private async withAdmin<T extends BotVersionSummary>(
    botId: string,
    version: T
  ): Promise<T & { admin: VersionAdmin | null }> {
    return { ...version, admin: version.maker === VERSION_MAKER.Admin ? await this.adminOf(botId, version.at) : null }
  }

  /**
   * The admin who made the version at that moment: the one who switched a source of this bot (the first entry from just before the version), else the one
   * who changed a feed's address when only one admin did within those minutes. A version keeps no admin of its own (no column was added for it), so when
   * the log says nothing sure the version is told as an admin's alone.
   */
  private async adminOf(botId: string, at: string): Promise<VersionAdmin | null> {
    const moment = new Date(at).getTime()
    const entries = await this.log.between(
      VERSION_MAKING_ACTIONS,
      new Date(moment - BEFORE_MS),
      new Date(moment + AFTER_MS)
    )
    const switched = entries.find((entry) => entry.action === AUDIT_ACTION.BotSourceSwitch && entry.target.id === botId)
    const candidates = switched
      ? [switched]
      : entries.filter((entry) => entry.action === AUDIT_ACTION.LibraryEntryEdit && 'host' in entry.change)
    const admins = new Map(candidates.flatMap(({ actor }) => (actor === null ? [] : [[actor.id, actor] as const])))
    if (admins.size !== 1) return null
    const [admin] = [...admins.values()]
    return admin === undefined ? null : { id: admin.id, email: admin.email }
  }
}
