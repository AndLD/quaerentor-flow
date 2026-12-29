import {
  DEFAULT_LANDING_SETTINGS,
  type LandingSettings,
  SITE_LANGUAGES,
  type SiteLanguage
} from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { SNAPSHOT_STATUS } from '../application/bots-library-store.js'
import type {
  LandingListsStore,
  LandingWork,
  StoredLandingBot,
  StoredLandingList
} from '../application/landing-lists-store.js'
import { lookAtBots } from './look-at-bots.js'
import { publicBotWhere } from './public-bot-where.js'

const siteLanguageOf = (language: string | null): SiteLanguage | null =>
  SITE_LANGUAGES.find((known) => known === language) ?? null

/** The ids among `botIds` that everyone sees now: the one rule of the library, never written again. */
async function publicIds(client: Client, botIds: readonly string[]): Promise<Set<string>> {
  if (botIds.length === 0) return new Set()
  const rows = await client.botProfile.findMany({
    where: { AND: [publicBotWhere, { botId: { in: [...botIds] } }] },
    select: { botId: true }
  })
  return new Set(rows.map(({ botId }) => botId))
}

type Client = Database | Prisma.TransactionClient

async function readSettings(client: Client): Promise<LandingSettings> {
  const row = await client.botLandingSettings.findUnique({ where: { id: 1 } })
  return row === null ? DEFAULT_LANDING_SETTINGS : { shown: row.shown, reserve: row.reserve }
}

/** Every language's list. The versions are read before the bots, so that a list saved in between is seen as older than it is and never newer: a save made on it is refused as stale, and never undoes another's. */
async function readLists(client: Client): Promise<readonly StoredLandingList[]> {
  const versions = await client.botLandingList.findMany({ select: { language: true, version: true } })
  const entries = await client.botLandingBot.findMany({
    where: { profile: { bot: { deletedAt: null } } },
    orderBy: [{ language: 'asc' }, { position: 'asc' }],
    select: {
      language: true,
      botId: true,
      profile: {
        select: {
          bot: { select: { name: true } },
          snapshots: { where: { status: SNAPSHOT_STATUS.Public }, select: { language: true } }
        }
      }
    }
  })
  const seen = await publicIds(
    client,
    entries.map(({ botId }) => botId)
  )
  return SITE_LANGUAGES.map((language) => ({
    language,
    version: versions.find((row) => row.language === language)?.version ?? 0,
    bots: entries
      .filter((entry) => entry.language === language)
      .map(({ botId, profile }): StoredLandingBot => ({
        botId,
        name: profile.bot.name,
        public: seen.has(botId),
        language: siteLanguageOf(profile.snapshots[0]?.language ?? null)
      }))
  }))
}

/** The work of one transaction: the lists are locked at the first read and stay so until it ends. */
class PrismaLandingWork implements LandingWork {
  constructor(private readonly transaction: Prisma.TransactionClient) {}

  async snapshot(): ReturnType<LandingWork['snapshot']> {
    return { settings: await readSettings(this.transaction), lists: await readLists(this.transaction) }
  }

  async lockAll(): ReturnType<LandingWork['lockAll']> {
    // A language that was never saved has no row yet: it is made at version 0, so that every list can be locked and compared
    await this.transaction.$executeRaw`
      insert into bot_landing_lists (language, version, updated_at)
      select unnest(${[...SITE_LANGUAGES]}::text[]), 0, now()
      on conflict (language) do nothing`
    // Always in the same order, so that two admins who lock several lists never wait for each other
    const versions = await this.transaction.$queryRaw<{ language: string; version: number }[]>`
      select language, version from bot_landing_lists where language = any(${[...SITE_LANGUAGES]}::text[]) order by language for update`
    const entries = await this.transaction.botLandingBot.findMany({
      where: { profile: { bot: { deletedAt: null } } },
      orderBy: [{ language: 'asc' }, { position: 'asc' }],
      select: { language: true, botId: true }
    })
    const listOf = (language: SiteLanguage): { version: number; botIds: string[] } => ({
      version: versions.find((row) => row.language === language)?.version ?? 0,
      botIds: entries.filter((entry) => entry.language === language).map(({ botId }) => botId)
    })
    // Written out, so that the type says that every language of the website has its list
    return {
      uk: listOf('uk'),
      en: listOf('en'),
      ru: listOf('ru'),
      fr: listOf('fr'),
      de: listOf('de'),
      pl: listOf('pl')
    }
  }

  publicAmong(botIds: readonly string[]): Promise<ReadonlySet<string>> {
    return publicIds(this.transaction, botIds)
  }

  async heldAmong(botIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (botIds.length === 0) return new Set()
    const rows = await this.transaction.botLandingBot.findMany({
      where: { botId: { in: [...botIds] }, profile: { bot: { deletedAt: null } } },
      select: { botId: true }
    })
    return new Set(rows.map(({ botId }) => botId))
  }

  async languagesOf(botIds: readonly string[]): Promise<ReadonlyMap<string, SiteLanguage>> {
    const rows = await this.transaction.botSnapshot.findMany({
      where: { botId: { in: [...botIds] }, status: SNAPSHOT_STATUS.Public },
      select: { botId: true, language: true }
    })
    return new Map(
      rows.flatMap(({ botId, language }) => {
        const known = siteLanguageOf(language)
        return known === null ? [] : [[botId, known] as const]
      })
    )
  }

  async write(language: SiteLanguage, botIds: readonly string[], at: Date): Promise<void> {
    await this.transaction.botLandingBot.deleteMany({ where: { language } })
    await this.transaction.botLandingBot.createMany({
      data: botIds.map((botId, index) => ({ language, botId, position: index + 1 }))
    })
    await this.transaction.botLandingList.update({
      where: { language },
      data: { version: { increment: 1 }, updatedAt: at }
    })
  }

  look(botIds: readonly string[], at: Date): Promise<void> {
    return lookAtBots(this.transaction, botIds, at)
  }
}

/** The store of the landing page's lists and numbers. */
export class PrismaLandingListsStore implements LandingListsStore {
  constructor(private readonly database: Database) {}

  settings(): Promise<LandingSettings> {
    return readSettings(this.database)
  }

  async setSettings({ shown, reserve }: LandingSettings, at: Date): Promise<void> {
    await this.database.botLandingSettings.upsert({
      where: { id: 1 },
      create: { id: 1, shown, reserve, updatedAt: at },
      update: { shown, reserve, updatedAt: at }
    })
  }

  lists(): Promise<readonly StoredLandingList[]> {
    return readLists(this.database)
  }

  transaction<Result>(act: (work: LandingWork) => Promise<Result>): Promise<Result> {
    return this.database.$transaction((transaction) => act(new PrismaLandingWork(transaction)))
  }
}
