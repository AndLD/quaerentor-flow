import { randomUUID } from 'node:crypto'
import { SOURCE_KIND, snapshotSettingsSchema } from '@quaerentor/contracts'
import {
  isHidden,
  keptOf,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  type LibraryKind,
  type LibraryVisibility,
  normalizedAddress,
  type SourceUse
} from '@quaerentor/kernel'
import { z } from 'zod'
import type { Prisma } from '../../generated/prisma/client.js'

// **What a mark "private" does to the update that waits for a review** (I-210): the snapshot that waits holds the sources as they were at the press, and its
// approval would make them public, one that its user has marked private since too. So the writing of a use takes from that snapshot, in its own transaction and
// under the hold of the bot's row, every source that is private now by the one rule of the kernel (`isHidden`): a site or a feed of its sources and a feed of its
// settings. The snapshot is then another one (a new row, so that an approval of the page that an admin read before is refused as stale), and nothing is told again.
// It only takes away: a mark taken off adds nothing, and the snapshot that is public stays as it was until the next update.

const WAITING = 'waiting'

const storedSourcesSchema = z.array(
  z.object({ kind: z.string(), address: z.string(), name: z.string(), found: z.boolean().default(false) })
)

const kindOf = (kind: string): LibraryKind =>
  Object.values(LIBRARY_KIND).find((known) => known === kind) ?? LIBRARY_KIND.Outlet

const visibilityOf = (visibility: string): LibraryVisibility =>
  // A state that this version does not know is kept from the public, as the rule reads a private entry
  Object.values(LIBRARY_VISIBILITY).find((known) => known === visibility) ?? LIBRARY_VISIBILITY.Private

/** What the snapshot puts in place of the bot's own channel in a text (`own-channels.ts` of the bots library). */
const MASKED_CHANNEL = '[channel]'

const hostOf = (address: string): string[] => {
  const host = URL.parse(address)?.hostname
  return host === undefined ? [] : [host.toLowerCase().replace(/^www\./, '')]
}

/**
 * Takes what a bot's user keeps private out of the snapshot of the bot that waits for a review, when it holds any. The bot's row is held by the caller, so no
 * snapshot is made meanwhile; the profile's row is locked here, after it (record 0002: the bot's row, then the library's rows), as a decision of an admin and a press
 * lock it. A snapshot that an admin decided on meanwhile is not waiting any more, and is left as it is.
 */
export async function withdrawPrivateFromWaiting(transaction: Prisma.TransactionClient, botId: string): Promise<void> {
  const waits = await transaction.botSnapshot.count({ where: { botId, status: WAITING } })
  if (waits === 0) return
  await transaction.$queryRaw`select 1 from bot_profiles where bot_id = ${botId}::uuid for update`
  const waiting = await transaction.botSnapshot.findFirst({ where: { botId, status: WAITING } })
  if (waiting === null) return
  const uses = await transaction.libraryUse.findMany({
    where: { botId },
    select: { found: true, private: true, entry: { select: { kind: true, address: true, visibility: true } } }
  })
  const sourceUses: SourceUse[] = uses.map(({ found, private: marked, entry }) => ({
    found,
    private: marked,
    entry: { kind: kindOf(entry.kind), address: entry.address, visibility: visibilityOf(entry.visibility) }
  }))
  const kept = keptOf(sourceUses)
  const stored = storedSourcesSchema.safeParse(waiting.sources)
  const settings = snapshotSettingsSchema.safeParse(waiting.settings)
  // What cannot be read is not shown by anything, and nothing is guessed of it
  if (!stored.success || !settings.success) return
  // Each source that the snapshot holds is read by the rule as the library's source of its kind and address, whether the bot still has a use of it or not: a
  // site whose use went (a run erased, the user took it away) is kept with a private feed all the same, and a use that changed its kind does not hide it
  const sources = stored.data.filter(
    ({ kind, address, found }) =>
      !isHidden(
        {
          found,
          private: false,
          entry: { kind: kindOf(kind), address, visibility: LIBRARY_VISIBILITY.Approved }
        },
        kept
      )
  )
  // The bot's own channel is masked in the url that a snapshot keeps (`[channel]`), so such a feed is known by its site
  const privateHosts = new Set([...kept.feeds].flatMap((address) => hostOf(address)))
  const isPrivateFeed = (url: string, domain: string): boolean =>
    kept.feeds.has(normalizedAddress(LIBRARY_KIND.Feed, url) ?? url) ||
    (url.includes(MASKED_CHANNEL) && privateHosts.has(domain.toLowerCase().replace(/^www\./, '')))
  const sourcesOfSettings = settings.data.sources.sources.map((source) =>
    source.kind === SOURCE_KIND.Rss
      ? { ...source, feeds: source.feeds.filter(({ url, domain }) => !isPrivateFeed(url, domain)) }
      : source
  )
  const feedsOf = (list: typeof sourcesOfSettings): number =>
    list.reduce((count, source) => count + (source.kind === SOURCE_KIND.Rss ? source.feeds.length : 0), 0)
  if (sources.length === stored.data.length && feedsOf(sourcesOfSettings) === feedsOf(settings.data.sources.sources)) {
    return
  }
  const last = await transaction.botSnapshot.aggregate({ where: { botId }, _max: { number: true } })
  // Another row, with the same pictures, so that no file goes and an approval of the old one is stale
  await transaction.botSnapshot.delete({ where: { id: waiting.id } })
  await transaction.botSnapshot.create({
    data: {
      id: randomUUID(),
      botId,
      status: WAITING,
      // The snapshot that waits is a row of the bot, so there is a number
      number: (last._max.number as number) + 1,
      madeAt: waiting.madeAt,
      botVersion: waiting.botVersion,
      fingerprint: waiting.fingerprint,
      name: waiting.name,
      tags: waiting.tags,
      tagKeys: waiting.tagKeys,
      language: waiting.language,
      description: waiting.description,
      imageKey: waiting.imageKey,
      coverImageKey: waiting.coverImageKey,
      coverColor: waiting.coverColor,
      settings: { ...settings.data, sources: { ...settings.data.sources, sources: sourcesOfSettings } },
      sources
    }
  })
}
