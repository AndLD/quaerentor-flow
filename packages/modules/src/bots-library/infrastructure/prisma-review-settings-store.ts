import { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import {
  REVIEW_SAVE,
  type ReviewSave,
  type ReviewSettingsStore,
  type StoredReviewSettings
} from '../application/review-settings-store.js'

/** The one row of the settings. */
const SETTINGS_ID = 1

const FOREIGN_KEY = 'P2003'

/** The settings of the review, in the store: one row of the two values, and the rules with their tags. */
export class PrismaReviewSettingsStore implements ReviewSettingsStore {
  constructor(private readonly database: Database) {}

  async read(): Promise<StoredReviewSettings> {
    const [row, rules] = await Promise.all([
      this.database.botReviewSettings.findUnique({ where: { id: SETTINGS_ID } }),
      this.database.botReviewRule.findMany({
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          review: true,
          reviewUpdates: true,
          tags: { select: { tagId: true }, orderBy: { tagId: 'asc' } }
        }
      })
    ])
    return {
      unpaid: row?.unpaid ?? false,
      unpaidUpdates: row?.unpaidUpdates ?? false,
      paid: row?.paid ?? false,
      paidUpdates: row?.paidUpdates ?? false,
      rules: rules.map(({ id, review, reviewUpdates, tags }) => ({
        id,
        review,
        reviewUpdates,
        tagIds: tags.map(({ tagId }) => tagId)
      })),
      updatedAt: row?.updatedAt ?? null
    }
  }

  async save(settings: Omit<StoredReviewSettings, 'updatedAt'>, at: Date, basedOn: Date | null): Promise<ReviewSave> {
    try {
      return await this.database.$transaction(async (transaction): Promise<ReviewSave> => {
        // The row is locked for the whole save, so that two admins who save at once are taken one after the other, the second against the first's settings
        const [row] = await transaction.$queryRaw<{ updated_at: Date }[]>`
          select updated_at from bot_review_settings where id = ${SETTINGS_ID} for update`
        if ((row?.updated_at.getTime() ?? null) !== (basedOn?.getTime() ?? null)) return REVIEW_SAVE.Stale
        await transaction.botReviewSettings.upsert({
          where: { id: SETTINGS_ID },
          create: {
            id: SETTINGS_ID,
            unpaid: settings.unpaid,
            unpaidUpdates: settings.unpaidUpdates,
            paid: settings.paid,
            paidUpdates: settings.paidUpdates,
            updatedAt: at
          },
          update: {
            unpaid: settings.unpaid,
            unpaidUpdates: settings.unpaidUpdates,
            paid: settings.paid,
            paidUpdates: settings.paidUpdates,
            updatedAt: at
          }
        })
        const kept = settings.rules.map(({ id }) => id)
        // A rule taken out leaves the bots that came to wait by it waiting (their rule is then none)
        await transaction.botReviewRule.deleteMany({ where: { id: { notIn: kept } } })
        for (const [position, rule] of settings.rules.entries()) {
          await transaction.botReviewRule.upsert({
            where: { id: rule.id },
            create: {
              id: rule.id,
              position,
              review: rule.review,
              reviewUpdates: rule.reviewUpdates,
              createdAt: at,
              updatedAt: at
            },
            update: { position, review: rule.review, reviewUpdates: rule.reviewUpdates, updatedAt: at }
          })
          // The tags are written again; a tag that is gone refuses the row by its key, and the whole save with it
          await transaction.botReviewRuleTag.deleteMany({ where: { ruleId: rule.id } })
          await transaction.botReviewRuleTag.createMany({
            data: rule.tagIds.map((tagId) => ({ ruleId: rule.id, tagId }))
          })
        }
        return REVIEW_SAVE.Saved
      })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === FOREIGN_KEY) {
        return REVIEW_SAVE.TagMissing
      }
      throw error
    }
  }
}
