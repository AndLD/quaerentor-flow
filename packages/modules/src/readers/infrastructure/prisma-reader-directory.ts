import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import {
  DIRECTORY_OUTCOME,
  type DirectoryBot,
  type DirectoryOutcome,
  type DirectoryPerson,
  type DirectoryQuery,
  type DirectoryState,
  type OwnBot,
  type ReaderCleanupSettings,
  type ReaderDirectory
} from '../application/reader-directory.js'
import { READER_STATE } from '../domain/reader.js'
import { isReaderLanguage, type ReaderLanguage, readerLanguageOf } from '../domain/reader-language.js'

const { Done, NotFound, NotActive, NotRemoved, HasAccount } = DIRECTORY_OUTCOME

/** What the store's bigint holds: a longer number is no Telegram id. */
const LARGEST_ID = 9_223_372_036_854_775_807n

/** The days the clean-up waits until an admin sets them. */
const DEFAULT_DAYS = 30

interface PersonRow {
  readonly telegram_id: bigint
  readonly nickname: string | null
  readonly name: string
  readonly language: string
  readonly account_language: string | null
  readonly state: string
  readonly state_at: Date | null
  readonly wants_back: boolean
  readonly stopped_while_removed: boolean
  readonly since: Date
  readonly account_id: string | null
  readonly account_email: string | null
}

/** The readers, and the accounts that joined a chat and are no reader, in one list: a reader and an account meet by Telegram's id. */
const PEOPLE = Prisma.sql`(
  select r.telegram_id, r.nickname, r.name, r.language, u.language as account_language, r.state, r.state_at, r.wants_back,
         r.stopped_while_removed, r.joined_at as since, c.user_id as account_id, u.email as account_email
  from telegram_readers r
  left join telegram_chats c on c.chat_id = r.telegram_id
  left join users u on u.id = c.user_id
  union all
  select c.chat_id, null::text, c.name, u.language, u.language, 'none'::text, null::timestamptz, false, false, c.joined_at, c.user_id, u.email
  from telegram_chats c
  join users u on u.id = c.user_id
  where not exists (select 1 from telegram_readers r where r.telegram_id = c.chat_id)
) p`

/** A text for `ilike` that matches itself and nothing wider. */
const likeOf = (text: string): string => `%${text.replace(/[\\%_]/g, (letter) => `\\${letter}`)}%`

const stateOf = (value: string): DirectoryState =>
  value === READER_STATE.Active || value === READER_STATE.Stopped || value === READER_STATE.Removed ? value : 'none'

const botLanguageOf = (value: string | null): ReaderLanguage | undefined =>
  value !== null && isReaderLanguage(value) ? value : undefined

const personOf = (row: PersonRow, bots: readonly DirectoryBot[]): DirectoryPerson => ({
  telegramId: String(row.telegram_id),
  ...(row.nickname !== null && { nickname: row.nickname }),
  name: row.name,
  // An account's language wins over what the reader said, as the sending reads it
  language: row.account_language !== null ? readerLanguageOf(row.account_language) : readerLanguageOf(row.language),
  languageOfAccount: row.account_id !== null,
  state: stateOf(row.state),
  wantsBack: row.wants_back,
  stoppedWhileRemoved: row.stopped_while_removed,
  since: row.since,
  ...(row.state_at !== null && { stateAt: row.state_at }),
  bots,
  ...(row.account_id !== null && {
    account: { id: row.account_id, ...(row.account_email !== null && { email: row.account_email }) }
  })
})

export class PrismaReaderDirectory implements ReaderDirectory {
  constructor(private readonly database: Database) {}

  list(query: DirectoryQuery): Promise<readonly DirectoryPerson[]> {
    const conditions: Prisma.Sql[] = []
    const { search, account, botId, accountId, state, after } = query
    if (search !== undefined && search !== '') {
      const like = likeOf(search)
      const matches = [Prisma.sql`p.name ilike ${like}`, Prisma.sql`p.nickname ilike ${like}`]
      if (query.byEmail) matches.push(Prisma.sql`p.account_email ilike ${like}`)
      if (/^[1-9][0-9]{0,18}$/.test(search) && BigInt(search) <= LARGEST_ID)
        matches.push(Prisma.sql`p.telegram_id = ${BigInt(search)}`)
      conditions.push(Prisma.sql`(${Prisma.join(matches, ' or ')})`)
    }
    if (account === 'with') conditions.push(Prisma.sql`p.account_id is not null`)
    if (account === 'without') conditions.push(Prisma.sql`p.account_id is null`)
    if (accountId !== undefined) conditions.push(Prisma.sql`p.account_id = ${accountId}::uuid`)
    if (state !== undefined) conditions.push(Prisma.sql`p.state = ${state}`)
    if (botId !== undefined) {
      conditions.push(
        Prisma.sql`exists (select 1 from reader_bots b where b.telegram_id = p.telegram_id and b.bot_id = ${botId}::uuid)`
      )
    }
    if (after !== undefined) {
      conditions.push(Prisma.sql`(p.since, p.telegram_id) < (${after.at}::timestamptz, ${BigInt(after.id)}::bigint)`)
    }
    return this.read(conditions, query.limit)
  }

  async one(telegramId: string): Promise<DirectoryPerson | null> {
    return (await this.read([Prisma.sql`p.telegram_id = ${BigInt(telegramId)}`], 1))[0] ?? null
  }

  private async read(conditions: readonly Prisma.Sql[], limit: number): Promise<readonly DirectoryPerson[]> {
    const where = conditions.length > 0 ? Prisma.sql`where ${Prisma.join(conditions, ' and ')}` : Prisma.empty
    const rows = await this.database.$queryRaw<PersonRow[]>(
      Prisma.sql`select p.* from ${PEOPLE} ${where} order by p.since desc, p.telegram_id desc limit ${limit}`
    )
    const held = await this.database.readerBot.findMany({
      where: { telegramId: { in: rows.map((row) => row.telegram_id) }, bot: { deletedAt: null } },
      select: { telegramId: true, bot: { select: { id: true, name: true, language: true } } },
      orderBy: [{ addedAt: 'asc' }, { botId: 'asc' }]
    })
    return rows.map((row) =>
      personOf(
        row,
        held
          .filter((each) => each.telegramId === row.telegram_id)
          .map(({ bot }) => {
            const language = botLanguageOf(bot.language)
            return { id: bot.id, name: bot.name, ...(language !== undefined && { language }) }
          })
      )
    )
  }

  async ownBots(ownerId: string): Promise<readonly OwnBot[]> {
    const bots = await this.database.bot.findMany({
      where: { userId: ownerId, deletedAt: null },
      select: { id: true, name: true, language: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }]
    })
    return bots.map(({ id, name, language }) => {
      const known = botLanguageOf(language)
      return { id, name, ...(known !== undefined && { language: known }) }
    })
  }

  async languageOf(userId: string): Promise<ReaderLanguage | null> {
    const user = await this.database.user.findUnique({ where: { id: userId }, select: { language: true } })
    return user && readerLanguageOf(user.language)
  }

  addBot(telegramId: string, botId: string, ownerId: string, at: Date): Promise<DirectoryOutcome> {
    const id = BigInt(telegramId)
    return this.database.$transaction(async (transaction) => {
      const held = await this.hold(transaction, id)
      if (held === null) {
        const chat = await transaction.telegramChat.count({ where: { chatId: id } })
        return chat > 0 ? NotActive : NotFound
      }
      if ((await transaction.bot.count({ where: { id: botId, userId: ownerId, deletedAt: null } })) === 0)
        return NotFound
      if (held.state !== READER_STATE.Active) return NotActive
      await transaction.readerBot.createMany({ data: [{ telegramId: id, botId, addedAt: at }], skipDuplicates: true })
      return Done
    })
  }

  async takeBot(telegramId: string, botId: string, ownerId: string): Promise<DirectoryOutcome> {
    const id = BigInt(telegramId)
    return this.database.$transaction(async (transaction) => {
      if ((await this.hold(transaction, id)) === null) return NotFound
      if ((await transaction.bot.count({ where: { id: botId, userId: ownerId, deletedAt: null } })) === 0)
        return NotFound
      await transaction.readerBot.deleteMany({ where: { telegramId: id, botId } })
      return Done
    })
  }

  remove(telegramId: string, at: Date): Promise<DirectoryOutcome> {
    const id = BigInt(telegramId)
    return this.database.$transaction(async (transaction) => {
      const held = await this.hold(transaction, id)
      if (held === null) return NotFound
      if (held.state === READER_STATE.Removed) return Done
      await transaction.telegramReader.update({
        where: { telegramId: id },
        data: {
          state: READER_STATE.Removed,
          stateAt: at,
          wantsBack: false,
          // A person who had stopped by themselves stays stopped when they are added back
          stoppedWhileRemoved: held.state === READER_STATE.Stopped
        }
      })
      return Done
    })
  }

  addBack(telegramId: string, at: Date): Promise<DirectoryOutcome> {
    const id = BigInt(telegramId)
    return this.database.$transaction(async (transaction) => {
      const held = await this.hold(transaction, id)
      if (held === null) return NotFound
      if (held.state !== READER_STATE.Removed) return NotRemoved
      await transaction.telegramReader.update({
        where: { telegramId: id },
        data: {
          state: held.stoppedWhileRemoved ? READER_STATE.Stopped : READER_STATE.Active,
          stateAt: at,
          wantsBack: false,
          stoppedWhileRemoved: false
        }
      })
      return Done
    })
  }

  setLanguage(telegramId: string, language: ReaderLanguage): Promise<DirectoryOutcome> {
    const id = BigInt(telegramId)
    return this.database.$transaction(async (transaction) => {
      if ((await this.hold(transaction, id)) === null) return NotFound
      if ((await transaction.telegramChat.count({ where: { chatId: id } })) > 0) return HasAccount
      await transaction.telegramReader.update({ where: { telegramId: id }, data: { language } })
      return Done
    })
  }

  /** The record and what was sent to the person (`reader_deliveries`, by Telegram's id), which is theirs as much as the record is (task 27.6). */
  delete(telegramId: string): Promise<DirectoryOutcome> {
    const id = BigInt(telegramId)
    return this.database.$transaction(async (transaction) => {
      const { count } = await transaction.telegramReader.deleteMany({ where: { telegramId: id } })
      if (count === 0) return NotFound
      await transaction.readerDelivery.deleteMany({ where: { telegramId: id } })
      return Done
    })
  }

  async cleanup(): Promise<ReaderCleanupSettings> {
    const row = await this.database.readerSettings.findUnique({ where: { id: 1 } })
    return { enabled: row?.cleanupEnabled ?? false, days: row?.cleanupDays ?? DEFAULT_DAYS }
  }

  async saveCleanup({ enabled, days }: ReaderCleanupSettings, at: Date): Promise<void> {
    await this.database.readerSettings.upsert({
      where: { id: 1 },
      create: { id: 1, cleanupEnabled: enabled, cleanupDays: days, updatedAt: at },
      update: { cleanupEnabled: enabled, cleanupDays: days, updatedAt: at }
    })
  }

  /** The records of the stopped and the removed before the cutoff, with what was sent to each (task 27.6). */
  deleteEnded(cutoff: Date): Promise<number> {
    return this.database.$transaction(async (transaction) => {
      // The rows are held while they are still ended, so that a Start by a link in between keeps its person; the records go before what was sent to them, as in `delete`
      const ended = await transaction.$queryRaw<{ telegram_id: bigint }[]>`
        select telegram_id from telegram_readers
        where state in (${READER_STATE.Stopped}, ${READER_STATE.Removed}) and state_at < ${cutoff} for update`
      const ids = ended.map(({ telegram_id }) => telegram_id)
      const { count } = await transaction.telegramReader.deleteMany({ where: { telegramId: { in: ids } } })
      await transaction.readerDelivery.deleteMany({ where: { telegramId: { in: ids } } })
      return count
    })
  }

  /** The row of a reader, held until the end of the transaction so that an admin's change and a person's Start do not cross. */
  private async hold(
    transaction: Prisma.TransactionClient,
    telegramId: bigint
  ): Promise<{ state: string; stoppedWhileRemoved: boolean } | null> {
    const rows = await transaction.$queryRaw<{ state: string; stopped_while_removed: boolean }[]>`
      select state, stopped_while_removed from telegram_readers where telegram_id = ${telegramId} for update`
    const [row] = rows
    return row === undefined ? null : { state: row.state, stoppedWhileRemoved: row.stopped_while_removed }
  }
}
