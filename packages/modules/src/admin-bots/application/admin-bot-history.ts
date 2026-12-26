import {
  AUDIT_ACTION,
  type AdminBotVersionDetail,
  type AdminBotVersionPage,
  type AreaChange,
  type ChangeItem,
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

/** Every address that a version tells as private, on either side: a site that its user made private in this very version stands on both. */
function privateAddressesIn(detail: BotVersionDetail): ReadonlySet<string> {
  return new Set([
    ...detail.changes.flatMap(({ added, removed }) =>
      [...added, ...removed].flatMap((item) => (item.private === true ? [item.value] : []))
    ),
    ...[...detail.sites.added, ...detail.sites.removed].flatMap((site) => (site.private ? [site.address] : []))
  ])
}

const hiddenLines = (changes: readonly AreaChange[], hidden: ReadonlySet<string>): AreaChange[] => {
  const hide = (item: ChangeItem): ChangeItem =>
    item.private === true || hidden.has(item.value) ? { ...item, value: HIDDEN_ADDRESS, private: true } : item
  return changes.map((change) => ({ ...change, removed: change.removed.map(hide), added: change.added.map(hide) }))
}

const hiddenSites = (sites: readonly VersionSite[], hidden: ReadonlySet<string>): VersionSite[] =>
  sites.map((site) =>
    site.private || hidden.has(site.address) ? { ...site, address: HIDDEN_ADDRESS, private: true } : site
  )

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
    const hidden = privateAddressesIn(detail)
    return {
      ...(await this.withAdmin(botId, detail)),
      changes: hiddenLines(detail.changes, hidden),
      sites: { ...sites, added: hiddenSites(sites.added, hidden), removed: hiddenSites(sites.removed, hidden) }
    }
  }

  private async withAdmin<T extends BotVersionSummary>(
    botId: string,
    version: T
  ): Promise<T & { admin: VersionAdmin | null }> {
    return { ...version, admin: version.maker === VERSION_MAKER.Admin ? await this.adminOf(botId, version.at) : null }
  }

  /**
   * The admin who made the version at that moment: the one admin whose entry, a switch of a source of this bot or a change of a feed's address, stands in
   * the minutes around it. When none stands there, or two admins' do, the log does not say which, and the version is told as an admin's alone (a version
   * keeps no admin of its own, and no column was added for it).
   */
  private async adminOf(botId: string, at: string): Promise<VersionAdmin | null> {
    const moment = new Date(at).getTime()
    const entries = await this.log.between(
      VERSION_MAKING_ACTIONS,
      new Date(moment - BEFORE_MS),
      new Date(moment + AFTER_MS)
    )
    const made = entries.filter(
      (entry) =>
        (entry.action === AUDIT_ACTION.BotSourceSwitch && entry.target.id === botId) ||
        (entry.action === AUDIT_ACTION.LibraryEntryEdit && 'host' in entry.change)
    )
    // An entry of the server's own command names no one, and then the version is not told to be anyone's
    if (made.some((entry) => entry.actor === null)) return null
    const admins = new Map(made.flatMap(({ actor }) => (actor === null ? [] : [[actor.id, actor] as const])))
    if (admins.size !== 1) return null
    const [admin] = [...admins.values()]
    return admin === undefined ? null : { id: admin.id, email: admin.email }
  }
}
