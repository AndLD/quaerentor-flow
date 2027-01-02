import { LIBRARY_VISIBILITY, ongoingOfUser } from '@quaerentor/kernel'
import { endInvitationsToAddressOf } from '../../bot-invitations/index.js'
import type { Database } from '../../database/index.js'
import type { ErasureStore } from '../application/deletion-repository.js'
import { LONG_TRANSACTION } from './long-transaction.js'

/** Erases a user and what is theirs from the tables of every module, in the order the foreign keys allow. */
export class PrismaErasureStore implements ErasureStore {
  constructor(private readonly database: Database) {}

  async avatarKeyOf(userId: string): Promise<string | null> {
    const user = await this.database.user.findUnique({ where: { id: userId }, select: { avatarKey: true } })
    return user === null ? null : user.avatarKey
  }

  async botImageKeysOf(userId: string): Promise<readonly string[]> {
    const profiles = await this.database.botProfile.findMany({
      where: { bot: { userId } },
      select: { imageKey: true, coverImageKey: true, snapshots: { select: { imageKey: true, coverImageKey: true } } }
    })
    // The pictures that the snapshots of the bots library show are the user's too (I-199)
    return profiles
      .flatMap((profile) => [profile, ...profile.snapshots])
      .flatMap(({ imageKey, coverImageKey }) => [imageKey, coverImageKey])
      .filter((key) => key !== null)
  }

  async supportPictureKeysOf(userId: string): Promise<readonly string[]> {
    const pictures = await this.database.supportPicture.findMany({
      where: { message: { report: { userId } } },
      select: { key: true }
    })
    return pictures.map(({ key }) => key)
  }

  erase(userId: string, due: Date): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      // The deletion's row first, held until the end: a cancel waits for this transaction, and an erasure that finds the row gone does nothing
      const held = await transaction.$queryRaw<unknown[]>`
        select 1 from account_deletions where user_id = ${userId}::uuid and erase_at <= ${due} for update`
      if (held.length === 0) return false
      // The user's row, then the rows of their bots (record 0002), so that a change of a bot's sources, which holds the bot's row, either ends before the
      // bot is erased or finds it gone and writes nothing (I-207)
      await transaction.$queryRaw`select id from users where id = ${userId}::uuid for update`
      await transaction.$queryRaw`select id from bots where user_id = ${userId}::uuid order by id for update`
      // Every bot of the user, the deleted ones too
      const botIds = (await transaction.bot.findMany({ where: { userId }, select: { id: true } })).map(({ id }) => id)
      const ofBots = { botId: { in: botIds } }
      await transaction.delivery.deleteMany({ where: ofBots })
      // What the readers of the user's bots got of their runs
      await transaction.readerDelivery.deleteMany({ where: ofBots })
      await transaction.readerSending.deleteMany({ where: ofBots })
      await transaction.writtenPost.deleteMany({ where: ofBots })
      await transaction.runFixedItem.deleteMany({ where: ofBots })
      await transaction.item.deleteMany({ where: ofBots })
      // The runs of the user's bots go with them, whoever the runs were counted to: a bot that was handed to them has runs counted to its former owners (task 22.6)
      await transaction.run.deleteMany({ where: ofBots })
      // The runs the user made on bots that are not theirs now (bots they handed over) stay with those bots, counted to the bot's owner, since the user's row goes
      await transaction.$executeRaw`
        update runs set user_id = bots.user_id from bots
        where bots.id = runs.bot_id and runs.user_id = ${userId}::uuid and bots.user_id <> ${userId}::uuid`
      // The reviews of those posts name the user too (who decides them, and who did), with no foreign key to hold them: they go to the bot's owner, and a
      // decision of the erased user keeps no name
      await transaction.$executeRaw`
        update run_reviews set user_id = bots.user_id from runs join bots on bots.id = runs.bot_id
        where run_reviews.run_id = runs.id and run_reviews.user_id = ${userId}::uuid and bots.user_id <> ${userId}::uuid`
      await transaction.$executeRaw`update run_reviews set decided_by = null where decided_by = ${userId}::uuid`
      await transaction.libraryUse.deleteMany({ where: ofBots })
      await transaction.libraryEntry.deleteMany({ where: { addedBy: userId, visibility: LIBRARY_VISIBILITY.Private } })
      // What the user shared stays with the library, with no one's name
      await transaction.libraryEntry.updateMany({ where: { addedBy: userId }, data: { addedBy: null } })
      await transaction.dataRequestTest.deleteMany({ where: { userId } })
      // The account's chat is a reader's id too (task 27.6): the person as a reader of other owners' bots goes with the account, whether or not the clean-up is on,
      // and so does what was sent to them, which the erasure of the bots above does not reach (the bots of others hold those rows)
      const chat = await transaction.telegramChat.findUnique({ where: { userId }, select: { chatId: true } })
      if (chat !== null) {
        await transaction.telegramReader.deleteMany({ where: { telegramId: chat.chatId } })
        await transaction.readerDelivery.deleteMany({ where: { telegramId: chat.chatId } })
        // The chat is named in the digests of a bot the user handed over (`private_chat`), and in the codes that wait to move it to another account
        await transaction.delivery.updateMany({
          where: { privateChat: String(chat.chatId) },
          data: { privateChat: null }
        })
        await transaction.telegramLinkCode.deleteMany({ where: { chatId: chat.chatId } })
      }
      // The versions and the secrets of a bot go with it, the sessions, the keys, the limits and the deletion with the user
      await transaction.bot.deleteMany({ where: { userId } })
      await transaction.ongoingAlarm.deleteMany({ where: { name: { startsWith: ongoingOfUser(userId) } } })
      // The invitations that wait for this address end with the account, and the address is erased with them (task 22.5), unless another account has it still
      await endInvitationsToAddressOf(transaction, userId)
      await transaction.user.delete({ where: { id: userId } })
      return true
    }, LONG_TRANSACTION)
  }
}
