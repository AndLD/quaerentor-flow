import { Controller, Get, Inject, NotFoundException, Param, Req } from '@nestjs/common'
import { BOT_READERS_SHOWN, type BotReaders } from '@quaerentor/contracts'
import { type CookieRequest, SESSIONS, sessionSecretOf, type Sessions } from '../../accounts/index.js'
import { BOT_NEED, BotHolder, type BotHolding, BotNeeds } from '../../bot-access/index.js'
import { type Answer } from '../../nest/index.js'
import { READER_ADMIN, type ReaderAdmin } from '../application/reader-admin.js'
import { READER_LINKS, type ReaderLinks } from '../application/reader-links.js'
import { READER_RULE, type ReaderRule } from '../application/reader-rule.js'
import { readerOf } from './reader-answers.js'

/**
 * What the page of a bot's channels reads of its readers (task 27.4). Only the bot's owner, and only while the owner holds `readers.manage`, is
 * answered: a guest of the bot (a viewer, an editor or a manager) and an owner without the permission get the answer of a bot that is not there,
 * the same for both, so that nothing tells them the bot has readers. The changes are the admin area's routes, which ask the permission and the bot's
 * owner themselves.
 */
@Controller('bots/:botId/readers')
@BotNeeds(BOT_NEED.View)
export class BotReadersController {
  constructor(
    @Inject(READER_ADMIN) private readonly admin: ReaderAdmin,
    @Inject(READER_LINKS) private readonly links: ReaderLinks,
    @Inject(READER_RULE) private readonly rule: ReaderRule,
    @Inject(SESSIONS) private readonly sessions: Pick<Sessions, 'hasSecondFactor'>
  ) {}

  @Get()
  read(
    @BotHolder() holder: BotHolding,
    @Param('botId') botId: string,
    @Req() request: CookieRequest
  ): Answer<BotReaders> {
    return (async (): Promise<BotReaders> => {
      // A guest acts under the owner's name, with `by` set: the readers are the owner's alone
      if (holder.by !== undefined || !(await this.rule.allows(holder.id))) throw new NotFoundException('No such bot')
      // What the admin area asks, this asks: a session that has not passed the authenticator's challenge cannot change the readers, so it does not read them
      if (!(await this.sessions.hasSecondFactor(sessionSecretOf(request)))) throw new NotFoundException('No such bot')
      const [readers, links, language] = await Promise.all([
        this.admin.ofBot(botId, BOT_READERS_SHOWN),
        this.links.list(),
        this.admin.languageOf(holder.id)
      ])
      return {
        language: language ?? 'en',
        readers: readers.people.map((person) => {
          const reader = readerOf(person)
          return { ...reader, bots: reader.bots.filter((held) => held.id === botId) }
        }),
        more: readers.more,
        links: links
          .filter((link) => link.botId === botId && link.cancelledAt === undefined && !link.botDeleted)
          .map(({ id, language: linkLanguage }) => ({ id, language: linkLanguage }))
      }
    })()
  }
}
