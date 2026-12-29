import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put
} from '@nestjs/common'
import {
  type AdminBotsLibraryList,
  type AdminBotsLibrarySearch,
  adminBotsLibrarySearchSchema,
  type AdminLibraryBot,
  type ApproveLibraryBot,
  approveLibraryBotSchema,
  type CopyLandingOrder,
  copyLandingOrderSchema,
  type LandingSettings,
  type LandingState,
  landingLanguageSchema,
  landingSettingsSchema,
  type SaveLandingList,
  saveLandingListSchema,
  type SiteLanguage,
  rejectLibraryBotSchema,
  type RejectLibraryBot,
  type ReadLibraryBot,
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type LibraryPlace,
  libraryPlaceSchema,
  type LibraryReason,
  libraryReasonSchema,
  PERMISSION,
  type PublicBot,
  type PublicBotRuns,
  type PublishRight,
  type ReviewDecision,
  type ReviewSettings,
  type SaveReviewSettings,
  saveReviewSettingsSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { z } from 'zod'
import {
  Audited,
  AuditNote,
  type AuditedCall,
  type AuditedTarget,
  type AuditNoter,
  Requires
} from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  type Changed,
  LIBRARY_ADMIN,
  LIBRARY_ADMIN_REFUSAL,
  type LibraryAdmin,
  type LibraryAdminRefusal
} from '../application/library-admin.js'
import type { AdminRead } from '../application/library-admin-store.js'
import { LANDING_LISTS, LANDING_REFUSAL, type LandingLists, type LandingRefusal } from '../application/landing-lists.js'
import { REVIEW_RULES, REVIEW_RULES_REFUSAL, type ReviewRules } from '../application/review-rules.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string, what: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException(`No such ${what}`)
  return value
}

/** The answer of a change, or the 404 of its refusal; a repeat of an act, which changed nothing, is noted for the log. */
/** What the admin read, as the store compares it. */
const readOf = ({ snapshotId, decidedAt }: ReadLibraryBot): AdminRead => ({
  snapshotId,
  decidedAt: decidedAt === null ? null : new Date(decidedAt)
})

function answerOf<Value>(result: Result<Changed<Value>, LibraryAdminRefusal>, what: string, note: AuditNoter): Value {
  if (!result.ok) {
    if (result.error === LIBRARY_ADMIN_REFUSAL.Stale) {
      throw new ConflictException({
        code: API_ERROR_CODE.ReviewStale,
        message: 'The bot was changed after you read it: search again and read it as it stands now'
      })
    }
    if (result.error === LIBRARY_ADMIN_REFUSAL.NotWaiting) {
      throw new ConflictException({
        code: API_ERROR_CODE.ReviewNotWaiting,
        message: 'The bot does not wait for a review, or is approved already'
      })
    }
    throw new NotFoundException(`No such ${what}`)
  }
  if (!result.value.changed) note({ unchanged: true })
  if (result.value.looked === true) note({ looked: true })
  return result.value.value
}

/** The language of a path, or 404 for what the website does not have. */
function languageOf(value: string): SiteLanguage {
  const language = landingLanguageSchema.safeParse(value)
  if (!language.success) throw new NotFoundException('No such language')
  return language.data
}

/** The 409 that tells an admin why a list was not saved: the page then reads the lists again. */
function landingRefused(refusal: LandingRefusal): never {
  switch (refusal) {
    case LANDING_REFUSAL.Stale:
      throw new ConflictException({
        code: API_ERROR_CODE.LandingListStale,
        message: 'Another admin saved this list after this page read it: read it again before you change it'
      })
    case LANDING_REFUSAL.Full:
      throw new ConflictException({
        code: API_ERROR_CODE.LandingListFull,
        message: 'The list holds as many bots as the two numbers say: take one out before you add another'
      })
    case LANDING_REFUSAL.NotPublic:
      throw new ConflictException({
        code: API_ERROR_CODE.LandingBotNotPublic,
        message: 'A bot that everyone does not see now cannot be added to a list'
      })
  }
}

/**
 * What the log keeps of a list: its language, and the names of its bots in the order that visitors see, as the save itself read them; and, for another list that the same
 * act wrote (a bot chosen for the first time goes to the list of its own language, and an order given to all writes every other list), that list's language and names too.
 */
const landingListAudited = ({ params, answer, note }: AuditedCall): AuditedTarget => {
  const state = answer as LandingState
  const namesOf = (language: unknown): string[] =>
    state.lists.find((list) => list.language === language)?.bots.map(({ name }) => name) ?? []
  const written = Array.isArray(note['written']) ? (note['written'] as string[]) : []
  const others = written.filter((language) => language !== params['language'])
  return {
    type: AUDIT_TARGET.BotsLibrary,
    id: null,
    change: {
      language: params['language'] ?? null,
      bots: namesOf(params['language']),
      ...(others.length > 0 && {
        alsoWritten: Object.fromEntries(others.map((language) => [language, namesOf(language)]))
      })
    }
  }
}

/** An act that changed nothing (a repeat) is in the log as such, with no reason or place that was never stored. */
const repeated = ({ note }: AuditedCall): boolean => note['unchanged'] === true

/**
 * What the log keeps of an act on a bot: which bot, and what is set now as the answer says it (never the text that was sent, which may not have
 * been stored), or that a repeat changed nothing.
 */
const botAudited =
  (set: (bot: AdminLibraryBot, call: AuditedCall) => Readonly<Record<string, unknown>> = () => ({})) =>
  (call: AuditedCall): AuditedTarget => {
    const bot = call.answer as AdminLibraryBot
    return {
      type: AUDIT_TARGET.Bot,
      id: call.params['botId'] ?? null,
      change: { name: bot.name, ...(repeated(call) ? { unchanged: true } : set(bot, call)) }
    }
  }

const userAudited =
  (set: (right: PublishRight) => Readonly<Record<string, unknown>> = () => ({})) =>
  (call: AuditedCall): AuditedTarget => ({
    type: AUDIT_TARGET.User,
    id: call.params['userId'] ?? null,
    change: repeated(call) ? { unchanged: true } : set(call.answer as PublishRight)
  })

/**
 * The bots library in the admin area (task 25.7), which is not the library of sources (13.13): the bots that users published with their counts, the
 * block of a bot, its place among the promoted and on the landing page, and a user's right to publish. Each route names the permission it needs, and
 * every change is in the audit log.
 */
@Controller('admin')
export class LibraryAdminController {
  constructor(
    @Inject(LIBRARY_ADMIN) private readonly library: LibraryAdmin,
    @Inject(REVIEW_RULES) private readonly review: ReviewRules,
    @Inject(LANDING_LISTS) private readonly landing: LandingLists
  ) {}

  /** By a body, so that a search by an email is in no address and no log of one. */
  @Post('bots-library/search')
  @HttpCode(200)
  @Requires(PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage)
  search(
    @Body(new ZodValidationPipe(adminBotsLibrarySearchSchema)) body: AdminBotsLibrarySearch
  ): Answer<AdminBotsLibraryList> {
    return this.library.search(body)
  }

  @Get('bots-library/review-settings')
  @Requires(PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage)
  reviewSettings(): Answer<ReviewSettings> {
    return this.review.settings()
  }

  /** All the settings at once; what the log keeps is what is set now (the values and, for each rule in its order, its two values and the titles of its tags). */
  @Put('bots-library/review-settings')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryReviewRules, ({ answer }): AuditedTarget => {
    const { unpaid, unpaidUpdates, paid, paidUpdates, rules } = answer as ReviewSettings
    return {
      type: AUDIT_TARGET.BotsLibrary,
      id: null,
      change: {
        unpaid,
        unpaidUpdates,
        paid,
        paidUpdates,
        rules: rules.map(({ review, reviewUpdates, tags }) => ({
          review,
          reviewUpdates,
          tags: tags.map(({ title }) => title)
        }))
      }
    }
  })
  async saveReviewSettings(
    @Body(new ZodValidationPipe(saveReviewSettingsSchema)) body: SaveReviewSettings
  ): Promise<ReviewSettings> {
    const saved = await this.review.save(body)
    if (!saved.ok) {
      if (saved.error === REVIEW_RULES_REFUSAL.Stale) {
        throw new ConflictException({
          code: API_ERROR_CODE.ReviewSettingsStale,
          message: 'Another admin changed the review after this page read it: read it again before you change it'
        })
      }
      // The other refusal: a tag of a rule is not there (deleted meanwhile)
      throw new ConflictException({
        code: API_ERROR_CODE.ReviewRuleTagMissing,
        message: 'A tag of a rule is not there any more: it was deleted meanwhile'
      })
    }
    return saved.value
  }

  /** Which value of the review holds for a user now: on the page of the user. */
  @Get('users/:userId/bots-library-review')
  @Requires(PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage)
  async userReview(@Param('userId') userId: string): Promise<ReviewDecision> {
    const id = idOf(userId, 'user')
    if ((await this.library.rightOf(id)) === null) throw new NotFoundException('No such user')
    return this.review.decisionFor(id)
  }

  /** The bot as everyone would read it, for the admin who decides whether it is public. */
  @Get('bots-library/:botId/preview')
  @Requires(PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage)
  async preview(@Param('botId') botId: string): Promise<PublicBot> {
    const bot = await this.library.preview(idOf(botId, 'bot'))
    if (bot === null) throw new NotFoundException('No such bot')
    return bot
  }

  @Get('bots-library/:botId/preview/runs')
  @Requires(PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage)
  async previewRuns(@Param('botId') botId: string): Promise<PublicBotRuns> {
    const runs = await this.library.previewRuns(idOf(botId, 'bot'))
    if (runs === null) throw new NotFoundException('No such bot')
    return runs
  }

  @Post('bots-library/:botId/approve')
  @HttpCode(200)
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(
    AUDIT_ACTION.BotsLibraryApprove,
    botAudited(({ review }, { note }) => ({
      review: review.state,
      basis: review.basis,
      // A look at an approved bot that changed is logged as such, and not as a first approval
      ...(note['looked'] === true && { looked: true })
    }))
  )
  approve(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(approveLibraryBotSchema)) read: ApproveLibraryBot,
    @AuditNote() note: AuditNoter
  ): Answer<AdminLibraryBot> {
    return this.library.approve(idOf(botId, 'bot'), readOf(read)).then((result) => answerOf(result, 'bot', note))
  }

  @Post('bots-library/:botId/reject')
  @HttpCode(200)
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(
    AUDIT_ACTION.BotsLibraryReject,
    botAudited(({ review }) => ({ review: review.state, reason: review.reason }))
  )
  reject(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(rejectLibraryBotSchema)) { reason, ...read }: RejectLibraryBot,
    @AuditNote() note: AuditNoter
  ): Answer<AdminLibraryBot> {
    return this.library.reject(idOf(botId, 'bot'), reason, readOf(read)).then((result) => answerOf(result, 'bot', note))
  }

  @Put('bots-library/:botId/block')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryBlock, botAudited(({ blockedReason }) => ({ reason: blockedReason })))
  block(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(libraryReasonSchema)) { reason }: LibraryReason,
    @AuditNote() note: AuditNoter
  ): Answer<AdminLibraryBot> {
    return this.library.block(idOf(botId, 'bot'), reason).then((result) => answerOf(result, 'bot', note))
  }

  @Delete('bots-library/:botId/block')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryUnblock, botAudited())
  unblock(@Param('botId') botId: string, @AuditNote() note: AuditNoter): Answer<AdminLibraryBot> {
    return this.library.unblock(idOf(botId, 'bot')).then((result) => answerOf(result, 'bot', note))
  }

  @Put('bots-library/:botId/promotion')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryPromote, botAudited(({ promotedOrder }) => ({ order: promotedOrder })))
  promote(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(libraryPlaceSchema)) { order }: LibraryPlace,
    @AuditNote() note: AuditNoter
  ): Answer<AdminLibraryBot> {
    return this.library.promote(idOf(botId, 'bot'), order).then((result) => answerOf(result, 'bot', note))
  }

  @Delete('bots-library/:botId/promotion')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryUnpromote, botAudited())
  unpromote(@Param('botId') botId: string, @AuditNote() note: AuditNoter): Answer<AdminLibraryBot> {
    return this.library.promote(idOf(botId, 'bot'), null).then((result) => answerOf(result, 'bot', note))
  }

  /** The bots of the landing page for each language, and the two numbers: what both views of the page read. */
  @Get('bots-library/landing')
  @Requires(PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage)
  landingLists(): Answer<LandingState> {
    return this.landing.state()
  }

  @Put('bots-library/landing-settings')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryLandingSettings, ({ answer }): AuditedTarget => ({
    type: AUDIT_TARGET.BotsLibrary,
    id: null,
    change: { ...(answer as LandingState).settings }
  }))
  saveLandingSettings(@Body(new ZodValidationPipe(landingSettingsSchema)) body: LandingSettings): Answer<LandingState> {
    return this.landing.saveSettings(body)
  }

  /** One list, whole and in its order (a bot added, taken out or moved), against the version that the admin read. */
  @Put('bots-library/landing/:language')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryLandingList, landingListAudited)
  async saveLandingList(
    @Param('language') language: string,
    @Body(new ZodValidationPipe(saveLandingListSchema)) body: SaveLandingList,
    @AuditNote() note: AuditNoter
  ): Promise<LandingState> {
    const saved = await this.landing.save(languageOf(language), body)
    if (!saved.ok) return landingRefused(saved.error)
    note({ written: saved.value.written })
    return saved.value.state
  }

  /** The order of one list given to the others. */
  @Post('bots-library/landing/:language/copy')
  @HttpCode(200)
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryLandingCopy, landingListAudited)
  async copyLandingOrder(
    @Param('language') language: string,
    @Body(new ZodValidationPipe(copyLandingOrderSchema)) body: CopyLandingOrder,
    @AuditNote() note: AuditNoter
  ): Promise<LandingState> {
    const copied = await this.landing.copyOrder(languageOf(language), body)
    if (!copied.ok) return landingRefused(copied.error)
    note({ written: copied.value.written })
    return copied.value.state
  }

  /** On the page of a user; it hides all the user's public bots at once, which the one rule of the library does with the right. */
  @Put('users/:userId/publish-right')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.PublishRightTake, userAudited(({ reason }) => ({ reason })))
  take(
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(libraryReasonSchema)) { reason }: LibraryReason,
    @AuditNote() note: AuditNoter
  ): Answer<PublishRight> {
    return this.library.takeRight(idOf(userId, 'user'), reason).then((result) => answerOf(result, 'user', note))
  }

  @Delete('users/:userId/publish-right')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.PublishRightGive, userAudited())
  give(@Param('userId') userId: string, @AuditNote() note: AuditNoter): Answer<PublishRight> {
    return this.library.giveRight(idOf(userId, 'user')).then((result) => answerOf(result, 'user', note))
  }
}
