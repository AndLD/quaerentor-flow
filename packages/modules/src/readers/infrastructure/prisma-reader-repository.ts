import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import { type Person, type Reader, type ReaderOfBot, READER_STATE, type ReaderState } from '../domain/reader.js'
import { isReaderLanguage, type ReaderLanguage, readerLanguageOf } from '../domain/reader-language.js'
import {
  type Admitted,
  type Arrival,
  ARRIVAL,
  type NewLink,
  type ReaderRepository,
  type StoredLink
} from '../application/reader-repository.js'

type Client = Database | Prisma.TransactionClient

interface ReaderRow {
  readonly telegramId: bigint
  readonly nickname: string | null
  readonly name: string
  readonly language: string
  readonly state: string
  readonly wantsBack: boolean
}

interface LinkRow {
  readonly id: string
  readonly digest: string
  readonly botId: string | null
  readonly bot: { readonly name: string; readonly deletedAt: Date | null; readonly language: string | null } | null
  readonly language: string
  readonly createdBy: string | null
  readonly creator: { readonly name: string | null; readonly email: string | null } | null
  readonly createdAt: Date
  readonly cancelledAt: Date | null
  readonly _count: { readonly readers: number }
}

const LINK_SELECT = {
  id: true,
  digest: true,
  botId: true,
  bot: { select: { name: true, deletedAt: true, language: true } },
  language: true,
  createdBy: true,
  creator: { select: { name: true, email: true } },
  createdAt: true,
  cancelledAt: true,
  _count: { select: { readers: true } }
} as const

// Only this repository writes the columns of the language and the state, from the typed values
const languageOf = (value: string): ReaderLanguage => (isReaderLanguage(value) ? value : readerLanguageOf(value))

const linkOf = (row: LinkRow): StoredLink => ({
  id: row.id,
  digest: row.digest,
  ...(row.botId !== null && { botId: row.botId }),
  ...(row.bot !== null && row.bot.deletedAt === null && { botName: row.bot.name }),
  botDeleted: row.bot !== null && row.bot.deletedAt !== null,
  ...(row.bot?.language != null && isReaderLanguage(row.bot.language) && { botLanguage: row.bot.language }),
  language: languageOf(row.language),
  ...(row.createdBy !== null && { createdBy: row.createdBy }),
  ...(row.creator !== null &&
    (row.creator.name ?? row.creator.email) !== null && { madeBy: (row.creator.name ?? row.creator.email) as string }),
  createdAt: row.createdAt,
  ...(row.cancelledAt !== null && { cancelledAt: row.cancelledAt }),
  came: row._count.readers
})

/** The account's language, for a chat that is joined to one: the account wins over what the reader said. */
async function accountLanguages(client: Client, telegramIds: readonly bigint[]): Promise<Map<bigint, ReaderLanguage>> {
  const chats = await client.telegramChat.findMany({
    where: { chatId: { in: [...telegramIds] } },
    select: { chatId: true, user: { select: { language: true } } }
  })
  return new Map(chats.map((chat) => [chat.chatId, readerLanguageOf(chat.user.language)]))
}

async function readerOf(client: Client, row: ReaderRow): Promise<Reader> {
  const language = (await accountLanguages(client, [row.telegramId])).get(row.telegramId) ?? languageOf(row.language)
  return {
    telegramId: String(row.telegramId),
    ...(row.nickname !== null && { nickname: row.nickname }),
    name: row.name,
    language,
    state: row.state as ReaderState,
    wantsBack: row.wantsBack
  }
}

const labelsOf = ({
  nickname,
  name,
  phoneLanguage
}: Person): { nickname: string | null; name: string; phoneLanguage: string | null } => ({
  nickname: nickname ?? null,
  name,
  phoneLanguage: phoneLanguage ?? null
})

export class PrismaReaderRepository implements ReaderRepository {
  constructor(private readonly database: Database) {}

  admit({ person, linkId, botId, language, now }: Arrival): Promise<Admitted> {
    const telegramId = BigInt(person.telegramId)
    return this.database.$transaction(async (transaction) => {
      const own = (await accountLanguages(transaction, [telegramId])).get(telegramId) ?? language
      // Two presses at once: the second waits for the first, finds the row, and does nothing here
      const { count } = await transaction.telegramReader.createMany({
        data: [
          {
            telegramId,
            ...labelsOf(person),
            language: own,
            state: READER_STATE.Active,
            stateAt: now,
            joinedAt: now,
            linkId
          }
        ],
        skipDuplicates: true
      })
      // The row is held until the end, so that an admin's removal and this arrival do not cross
      await transaction.$queryRaw`select 1 from telegram_readers where telegram_id = ${telegramId} for update`
      const row = await transaction.telegramReader.findUniqueOrThrow({ where: { telegramId } })
      if (row.state === READER_STATE.Removed) {
        const marked = await transaction.telegramReader.update({
          where: { telegramId },
          // A person who presses Start after they stopped has come back by themselves: the stop no longer holds
          data: { ...labelsOf(person), wantsBack: true, stoppedWhileRemoved: false }
        })
        return { outcome: ARRIVAL.Removed, reader: await readerOf(transaction, marked) }
      }
      const returned = row.state === READER_STATE.Stopped
      const updated = await transaction.telegramReader.update({
        where: { telegramId },
        data: { ...labelsOf(person), ...(returned && { state: READER_STATE.Active, stateAt: now }) }
      })
      if (botId !== undefined) {
        await transaction.readerBot.createMany({ data: [{ telegramId, botId, addedAt: now }], skipDuplicates: true })
      }
      const outcome = count === 1 ? ARRIVAL.Came : returned ? ARRIVAL.Returned : ARRIVAL.Again
      return { outcome, reader: await readerOf(transaction, updated) }
    })
  }

  async noted(person: Person, wantsBack: boolean): Promise<Reader | null> {
    const telegramId = BigInt(person.telegramId)
    return this.database.$transaction(async (transaction) => {
      await transaction.telegramReader.updateMany({ where: { telegramId }, data: labelsOf(person) })
      if (wantsBack) {
        await transaction.telegramReader.updateMany({
          where: { telegramId, state: READER_STATE.Removed },
          data: { wantsBack: true, stoppedWhileRemoved: false }
        })
      }
      const row = await transaction.telegramReader.findUnique({ where: { telegramId } })
      return row && (await readerOf(transaction, row))
    })
  }

  async activeOfBot(botId: string): Promise<readonly ReaderOfBot[]> {
    const rows = await this.database.readerBot.findMany({
      where: { botId, bot: { deletedAt: null }, reader: { state: READER_STATE.Active } },
      select: { telegramId: true, reader: { select: { language: true } } },
      orderBy: { telegramId: 'asc' }
    })
    const accounts = await accountLanguages(
      this.database,
      rows.map((row) => row.telegramId)
    )
    return rows.map(({ telegramId, reader }) => ({
      telegramId: String(telegramId),
      language: accounts.get(telegramId) ?? languageOf(reader.language)
    }))
  }

  async linkByDigest(digest: string): Promise<StoredLink | null> {
    const row = await this.database.readerLink.findUnique({ where: { digest }, select: LINK_SELECT })
    return row && linkOf(row)
  }

  async linkById(id: string): Promise<StoredLink | null> {
    const row = await this.database.readerLink.findUnique({ where: { id }, select: LINK_SELECT })
    return row && linkOf(row)
  }

  async links(): Promise<readonly StoredLink[]> {
    const rows = await this.database.readerLink.findMany({
      select: LINK_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]
    })
    return rows.map(linkOf)
  }

  async addLink({ botId, ...link }: NewLink): Promise<boolean> {
    if (botId !== undefined) {
      const bot = await this.database.bot.count({ where: { id: botId, userId: link.createdBy, deletedAt: null } })
      if (bot === 0) return false
    }
    try {
      await this.database.readerLink.create({ data: { ...link, botId: botId ?? null } })
      return true
    } catch (error) {
      // The bot was erased between the two: no link is made
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') return false
      throw error
    }
  }

  async sealedCodeOf(id: string): Promise<string | null> {
    const row = await this.database.readerLink.findFirst({
      where: { id, cancelledAt: null },
      select: { sealedCode: true }
    })
    return row?.sealedCode ?? null
  }

  async cancelLink(id: string, at: Date): Promise<boolean> {
    const { count } = await this.database.readerLink.updateMany({
      where: { id, cancelledAt: null },
      data: { cancelledAt: at }
    })
    return count === 1
  }
}
