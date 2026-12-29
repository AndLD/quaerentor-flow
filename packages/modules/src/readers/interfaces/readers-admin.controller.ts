import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put
} from '@nestjs/common'
import {
  type AdminReader,
  type AdminReaderList,
  ADMIN_READERS_PAGE_SIZE,
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type ChangeReaderLanguage,
  changeReaderLanguageSchema,
  type MakeReaderLink,
  makeReaderLinkSchema,
  PERMISSION,
  type Permission,
  type ReaderBotOptionList,
  type ReaderCleanup,
  readerCleanupSchema,
  readerIdSchema,
  type ReaderLink,
  type ReaderSearch,
  readerSearchSchema,
  type ReaderSettings,
  type ShownReaderLink
} from '@quaerentor/contracts'
import { z } from 'zod'
import { Audited, type AuditedCall, type AuditedTarget, HeldPermissions, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { READER_ADMIN, type ReaderAdmin } from '../application/reader-admin.js'
import { DIRECTORY_OUTCOME, type DirectoryOutcome, type DirectoryPerson } from '../application/reader-directory.js'
import {
  type InvitationLink,
  LINK_REFUSAL,
  READER_LINKS,
  type ReaderLinks,
  type ShownLink
} from '../application/reader-links.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function uuidOf(value: string, what: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException(`No such ${what}`)
  return value
}

function telegramIdOf(value: string): string {
  if (!readerIdSchema.safeParse(value).success) throw new NotFoundException('No such reader')
  return value
}

const iso = (date: Date): string => date.toISOString()

const readerOf = (person: DirectoryPerson): AdminReader => ({
  telegramId: person.telegramId,
  nickname: person.nickname ?? null,
  name: person.name,
  language: person.language,
  languageOfAccount: person.languageOfAccount,
  state: person.state,
  wantsBack: person.wantsBack,
  stoppedWhileRemoved: person.stoppedWhileRemoved,
  since: iso(person.since),
  stateAt: person.stateAt === undefined ? null : iso(person.stateAt),
  bots: person.bots.map(({ id, name, language }) => ({ id, name, language: language ?? null })),
  account: person.account === undefined ? null : { id: person.account.id, email: person.account.email ?? null }
})

const linkOf = (link: InvitationLink, emails: boolean): ReaderLink => ({
  id: link.id,
  botId: link.botId ?? null,
  botName: link.botName ?? null,
  botDeleted: link.botDeleted,
  language: link.language,
  botLanguage: link.botLanguage ?? null,
  madeBy: link.madeBy ?? (emails ? (link.madeByEmail ?? null) : null),
  createdAt: iso(link.createdAt),
  cancelledAt: link.cancelledAt === undefined ? null : iso(link.cancelledAt),
  came: link.came
})

/** A link with its two addresses; its code stands in them alone. */
const shownOf = ({ telegramUrl, siteUrl, ...link }: ShownLink, emails: boolean): ShownReaderLink => ({
  ...linkOf(link, emails),
  telegramUrl,
  siteUrl
})

/** The HTTP error of a refused change. */
function refusal(outcome: Exclude<DirectoryOutcome, 'done'>, what: string): Error {
  switch (outcome) {
    case DIRECTORY_OUTCOME.NotFound:
      return new NotFoundException(`No such ${what}`)
    case DIRECTORY_OUTCOME.NotActive:
      return new ConflictException({
        code: API_ERROR_CODE.ReaderNotActive,
        message: 'Only a reader who gets posts is added to a bot: a link to copy brings the others'
      })
    case DIRECTORY_OUTCOME.NotRemoved:
      return new ConflictException({
        code: API_ERROR_CODE.ReaderNotRemoved,
        message: 'Only a reader whom an admin removed is added back'
      })
    case DIRECTORY_OUTCOME.HasAccount:
      return new ConflictException({
        code: API_ERROR_CODE.ReaderHasAccount,
        message: "A reader with an account has the account's language"
      })
  }
}

const readerTarget = (call: AuditedCall, change?: Readonly<Record<string, unknown>>): AuditedTarget => ({
  type: AUDIT_TARGET.Reader,
  id: call.params['telegramId'] ?? null,
  ...(change !== undefined && { change })
})

const holdsEmails = (held: readonly Permission[]): boolean => held.includes(PERMISSION.UsersView)

/**
 * The readers of a bot in the admin area (task 27.3): the list reads with `readers.view` and every change needs `readers.manage`. Every change is
 * in the audit log by Telegram's id, never by a nickname or a name, and the code of a link is in no entry and no answer but the two addresses that
 * are copied.
 */
@Controller('admin/readers')
@Requires(PERMISSION.ReadersView, PERMISSION.ReadersManage)
export class ReadersAdminController {
  constructor(
    @Inject(READER_ADMIN) private readonly admin: ReaderAdmin,
    @Inject(READER_LINKS) private readonly links: ReaderLinks
  ) {}

  @Post('search')
  @HttpCode(HttpStatus.OK)
  search(
    @Body(new ZodValidationPipe(readerSearchSchema)) body: ReaderSearch,
    @HeldPermissions() held: readonly Permission[]
  ): Answer<AdminReaderList> {
    return (async (): Promise<AdminReaderList> => {
      const { search, account, botId, accountId, state, after } = body
      const page = await this.admin.list(
        {
          ...(search !== undefined && { search }),
          ...(account !== undefined && { account }),
          ...(botId !== undefined && { botId }),
          ...(accountId !== undefined && { accountId }),
          ...(state !== undefined && { state }),
          ...(after !== undefined && { after: { at: new Date(after.at), id: after.id } })
        },
        ADMIN_READERS_PAGE_SIZE,
        holdsEmails(held)
      )
      return {
        readers: page.people.map(readerOf),
        next: page.next === undefined ? null : { at: iso(page.next.at), id: page.next.id }
      }
    })()
  }

  @Get('bots')
  @Requires(PERMISSION.ReadersManage)
  bots(@CurrentUser() admin: User): Answer<ReaderBotOptionList> {
    return (async (): Promise<ReaderBotOptionList> => {
      const [bots, language] = await Promise.all([this.admin.ownBots(admin.id), this.admin.languageOf(admin.id)])
      return {
        bots: bots.map(({ id, name, language: botLanguage }) => ({ id, name, language: botLanguage ?? null })),
        language: language ?? 'en'
      }
    })()
  }

  @Get('links')
  listLinks(@HeldPermissions() held: readonly Permission[]): Answer<{ links: ReaderLink[] }> {
    return (async (): Promise<{ links: ReaderLink[] }> => {
      return { links: (await this.links.list()).map((link) => linkOf(link, holdsEmails(held))) }
    })()
  }

  @Post('links')
  @Requires(PERMISSION.ReadersManage)
  @Audited(AUDIT_ACTION.ReaderLinkMake, ({ answer }: AuditedCall) => {
    const made = answer as ShownReaderLink
    return { type: AUDIT_TARGET.ReaderLink, id: made.id, change: { botId: made.botId, language: made.language } }
  })
  makeLink(
    @Body(new ZodValidationPipe(makeReaderLinkSchema)) body: MakeReaderLink,
    @CurrentUser() admin: User,
    @HeldPermissions() held: readonly Permission[]
  ): Answer<ShownReaderLink> {
    return (async (): Promise<ShownReaderLink> => {
      const made = await this.links.make({
        ...(body.botId !== undefined && { botId: body.botId }),
        language: body.language,
        by: admin.id
      })
      if (!made.ok) {
        if (made.error === LINK_REFUSAL.NoServiceBot) {
          throw new ConflictException({
            code: API_ERROR_CODE.ReaderNoServiceBot,
            message: 'The service has no Telegram bot, so a link leads nowhere'
          })
        }
        throw new NotFoundException('No such bot of yours')
      }
      return shownOf(made.value, holdsEmails(held))
    })()
  }

  @Get('links/:linkId')
  @Requires(PERMISSION.ReadersManage)
  showLink(@Param('linkId') linkId: string, @HeldPermissions() held: readonly Permission[]): Answer<ShownReaderLink> {
    return (async (): Promise<ShownReaderLink> => {
      const shown = await this.links.show(uuidOf(linkId, 'link'))
      if (shown === null) throw new NotFoundException('No such link')
      return shownOf(shown, holdsEmails(held))
    })()
  }

  @Delete('links/:linkId')
  @Requires(PERMISSION.ReadersManage)
  @Audited(AUDIT_ACTION.ReaderLinkCancel, ({ params }: AuditedCall) => ({
    type: AUDIT_TARGET.ReaderLink,
    id: params['linkId'] ?? null
  }))
  cancelLink(@Param('linkId') linkId: string): Answer<{ cancelled: true }> {
    return (async (): Promise<{ cancelled: true }> => {
      if (!(await this.links.cancel(uuidOf(linkId, 'link'))))
        throw new NotFoundException('No such link, or it was cancelled')
      return { cancelled: true as const }
    })()
  }

  @Get('settings')
  settings(): Answer<ReaderSettings> {
    return (async (): Promise<ReaderSettings> => {
      return { cleanup: await this.admin.cleanup() }
    })()
  }

  @Put('settings')
  @Requires(PERMISSION.ReadersManage)
  @Audited(AUDIT_ACTION.ReadersCleanup, ({ answer }: AuditedCall) => ({
    type: AUDIT_TARGET.Readers,
    id: null,
    change: { ...(answer as ReaderSettings).cleanup }
  }))
  saveSettings(@Body(new ZodValidationPipe(readerCleanupSchema)) body: ReaderCleanup): Answer<ReaderSettings> {
    return (async (): Promise<ReaderSettings> => {
      return { cleanup: await this.admin.saveCleanup(body) }
    })()
  }

  @Put(':telegramId/bots/:botId')
  @Requires(PERMISSION.ReadersManage)
  @Audited(AUDIT_ACTION.ReaderBotAdd, (call) => readerTarget(call, { botId: call.params['botId'] }))
  addBot(
    @Param('telegramId') telegramId: string,
    @Param('botId') botId: string,
    @CurrentUser() admin: User,
    @HeldPermissions() held: readonly Permission[]
  ): Answer<AdminReader> {
    return (async (): Promise<AdminReader> => {
      const id = telegramIdOf(telegramId)
      return this.answer(id, await this.admin.addBot(id, uuidOf(botId, 'bot'), admin.id), 'bot of yours', held)
    })()
  }

  @Delete(':telegramId/bots/:botId')
  @Requires(PERMISSION.ReadersManage)
  @Audited(AUDIT_ACTION.ReaderBotTake, (call) => readerTarget(call, { botId: call.params['botId'] }))
  takeBot(
    @Param('telegramId') telegramId: string,
    @Param('botId') botId: string,
    @CurrentUser() admin: User,
    @HeldPermissions() held: readonly Permission[]
  ): Answer<AdminReader> {
    return (async (): Promise<AdminReader> => {
      const id = telegramIdOf(telegramId)
      return this.answer(id, await this.admin.takeBot(id, uuidOf(botId, 'bot'), admin.id), 'bot of yours', held)
    })()
  }

  @Post(':telegramId/remove')
  @HttpCode(HttpStatus.OK)
  @Requires(PERMISSION.ReadersManage)
  @Audited(AUDIT_ACTION.ReaderRemove, (call) => readerTarget(call))
  remove(@Param('telegramId') telegramId: string, @HeldPermissions() held: readonly Permission[]): Answer<AdminReader> {
    return (async (): Promise<AdminReader> => {
      const id = telegramIdOf(telegramId)
      return this.answer(id, await this.admin.remove(id), 'reader', held)
    })()
  }

  @Post(':telegramId/add-back')
  @HttpCode(HttpStatus.OK)
  @Requires(PERMISSION.ReadersManage)
  @Audited(AUDIT_ACTION.ReaderAddBack, (call) => readerTarget(call, { state: (call.answer as AdminReader).state }))
  addBack(
    @Param('telegramId') telegramId: string,
    @HeldPermissions() held: readonly Permission[]
  ): Answer<AdminReader> {
    return (async (): Promise<AdminReader> => {
      const id = telegramIdOf(telegramId)
      return this.answer(id, await this.admin.addBack(id), 'reader', held)
    })()
  }

  @Put(':telegramId/language')
  @Requires(PERMISSION.ReadersManage)
  @Audited(AUDIT_ACTION.ReaderLanguage, (call) =>
    readerTarget(call, { language: (call.body as ChangeReaderLanguage).language })
  )
  changeLanguage(
    @Param('telegramId') telegramId: string,
    @Body(new ZodValidationPipe(changeReaderLanguageSchema)) body: ChangeReaderLanguage,
    @HeldPermissions() held: readonly Permission[]
  ): Answer<AdminReader> {
    return (async (): Promise<AdminReader> => {
      const id = telegramIdOf(telegramId)
      return this.answer(id, await this.admin.setLanguage(id, body.language), 'reader', held)
    })()
  }

  @Delete(':telegramId')
  @Requires(PERMISSION.ReadersManage)
  @Audited(AUDIT_ACTION.ReaderDelete, (call) => readerTarget(call))
  delete(@Param('telegramId') telegramId: string): Answer<{ deleted: true }> {
    return (async (): Promise<{ deleted: true }> => {
      const outcome = await this.admin.delete(telegramIdOf(telegramId))
      if (outcome !== DIRECTORY_OUTCOME.Done) throw refusal(outcome, 'reader')
      return { deleted: true as const }
    })()
  }

  /** The reader as they stand after a change, or the HTTP error of its refusal. */
  private async answer(
    telegramId: string,
    outcome: DirectoryOutcome,
    what: string,
    held: readonly Permission[]
  ): Promise<AdminReader> {
    if (outcome !== DIRECTORY_OUTCOME.Done) throw refusal(outcome, what)
    const person = await this.admin.one(telegramId, holdsEmails(held))
    if (person === null) throw new NotFoundException('No such reader')
    return readerOf(person)
  }
}
