import {
  REVIEW_BASIS,
  type ReviewBasis,
  type ReviewDecision,
  type ReviewRule,
  type ReviewSettings,
  type SaveReviewSettings,
  type UserTag
} from '@quaerentor/contracts'
import { failed, type Result, succeeded } from '@quaerentor/kernel'
import type { UserTagReader } from '../../user-tags/index.js'
import {
  REVIEW_SAVE,
  type ReviewSettingsStore,
  type StoredReviewRule,
  type StoredReviewSettings
} from './review-settings-store.js'

/** The token of `ReviewRules` among the providers. */
export const REVIEW_RULES = Symbol('ReviewRules')

/** Why the settings were not saved. */
export const REVIEW_RULES_REFUSAL = { TagMissing: 'tag-missing', Stale: 'stale' } as const
export type ReviewRulesRefusal = (typeof REVIEW_RULES_REFUSAL)[keyof typeof REVIEW_RULES_REFUSAL]

/** Whether a user is on a paid plan: any plan but the free one. A port of the plans, so that the rules read no plan table. */
export interface UserPlanReader {
  hasPaidPlan(userId: string): Promise<boolean>
}

/** Which value holds, and by what: the whole of the decision, before it is told in words or kept on a bot. */
export interface Holding {
  /** Whether the first publishing of a bot waits for a review, and whether its updates do (I-199): one rule gives both. */
  readonly review: boolean
  readonly reviewUpdates: boolean
  readonly basis: ReviewBasis
  /** The rule by tags that holds, none when a value by plan does. */
  readonly rule: StoredReviewRule | null
}

/**
 * Which value of the review holds for a user (task 25.10): the first rule by tags in the admin's order whose tags the user holds **all**, and when
 * none fits, the value for their plan. A rule stands above the two values by plan, so a tag frees trusted users from the review, or asks it of a few.
 * With nothing set every value is off.
 */
export function holdingFor(
  settings: Pick<StoredReviewSettings, 'unpaid' | 'unpaidUpdates' | 'paid' | 'paidUpdates' | 'rules'>,
  facts: { readonly paidPlan: boolean; readonly tagIds: ReadonlySet<string> }
): Holding {
  const rule = settings.rules.find(
    ({ tagIds }) => tagIds.length > 0 && tagIds.every((tagId) => facts.tagIds.has(tagId))
  )
  if (rule !== undefined) {
    return { review: rule.review, reviewUpdates: rule.reviewUpdates, basis: REVIEW_BASIS.Tags, rule }
  }
  return facts.paidPlan
    ? { review: settings.paid, reviewUpdates: settings.paidUpdates, basis: REVIEW_BASIS.Paid, rule: null }
    : { review: settings.unpaid, reviewUpdates: settings.unpaidUpdates, basis: REVIEW_BASIS.Unpaid, rule: null }
}

/**
 * The review before a bot is in the bots library, for whom it is on: the two values by plan and the rules by tags, kept by the admins on the page of
 * the library. It decides when a user asks to publish and at no other time, so a change of the values, of the rules, of a user's plan or of their tags
 * touches no bot that is public and none that waits.
 */
export class ReviewRules {
  constructor(
    private readonly store: ReviewSettingsStore,
    private readonly tags: UserTagReader,
    private readonly plans: UserPlanReader,
    private readonly clock: { now(): Date },
    private readonly newId: () => string
  ) {}

  /** The settings as they stand, with every tag of the service to choose from. */
  async settings(): Promise<ReviewSettings> {
    const [stored, available] = await Promise.all([this.store.read(), this.tags.all()])
    return settingsOf(stored, available)
  }

  /** Saves the settings whole; refused when a tag of a rule is not there (also when it was deleted in the same moment). */
  async save(input: SaveReviewSettings): Promise<Result<ReviewSettings, ReviewRulesRefusal>> {
    const [current, available] = await Promise.all([this.store.read(), this.tags.all()])
    const known = new Set(available.map(({ id }) => id))
    const kept = new Set(current.rules.map(({ id }) => id))
    const rules = input.rules.map((rule) => ({
      // Only the id of a rule that exists stays: a new rule is given its own, whatever the page sent
      id: rule.id !== undefined && kept.has(rule.id) ? rule.id : this.newId(),
      tagIds: [...new Set(rule.tagIds)],
      review: rule.review,
      reviewUpdates: rule.reviewUpdates
    }))
    if (rules.some(({ tagIds }) => tagIds.some((tagId) => !known.has(tagId)))) {
      return failed(REVIEW_RULES_REFUSAL.TagMissing)
    }
    const basedOn = input.basedOn === null ? null : new Date(input.basedOn)
    const saved = await this.store.save(
      {
        unpaid: input.unpaid,
        unpaidUpdates: input.unpaidUpdates,
        paid: input.paid,
        paidUpdates: input.paidUpdates,
        rules
      },
      this.clock.now(),
      basedOn
    )
    if (saved === REVIEW_SAVE.TagMissing) return failed(REVIEW_RULES_REFUSAL.TagMissing)
    if (saved === REVIEW_SAVE.Stale) return failed(REVIEW_RULES_REFUSAL.Stale)
    return succeeded(await this.settings())
  }

  /** Whether the review holds for a user now, and by which rule: what a bot that the user publishes is asked. */
  async holdingFor(userId: string): Promise<Holding> {
    const [settings, held, paidPlan] = await Promise.all([
      this.store.read(),
      this.tags.tagsOf(userId),
      this.plans.hasPaidPlan(userId)
    ])
    return holdingFor(settings, { paidPlan, tagIds: new Set(held.map(({ id }) => id)) })
  }

  /** The decision for a user as the admin's page tells it: the rule with its tags, and what it read of the user. */
  async decisionFor(userId: string): Promise<ReviewDecision> {
    const [settings, held, paidPlan, available] = await Promise.all([
      this.store.read(),
      this.tags.tagsOf(userId),
      this.plans.hasPaidPlan(userId),
      this.tags.all()
    ])
    const holding = holdingFor(settings, { paidPlan, tagIds: new Set(held.map(({ id }) => id)) })
    return {
      review: holding.review,
      reviewUpdates: holding.reviewUpdates,
      basis: holding.basis,
      rule: holding.rule === null ? null : ruleOf(holding.rule, available),
      paidPlan,
      tags: [...held]
    }
  }
}

const ruleOf = (rule: StoredReviewRule, available: readonly UserTag[]): ReviewRule => {
  const byId = new Map(available.map((tag) => [tag.id, tag]))
  return {
    id: rule.id,
    review: rule.review,
    reviewUpdates: rule.reviewUpdates,
    tags: rule.tagIds.flatMap((tagId) => {
      const tag = byId.get(tagId)
      return tag === undefined ? [] : [tag]
    })
  }
}

function settingsOf(stored: StoredReviewSettings, available: readonly UserTag[]): ReviewSettings {
  return {
    unpaid: stored.unpaid,
    unpaidUpdates: stored.unpaidUpdates,
    paid: stored.paid,
    paidUpdates: stored.paidUpdates,
    rules: stored.rules.map((rule) => ruleOf(rule, available)),
    availableTags: [...available],
    updatedAt: stored.updatedAt?.toISOString() ?? null
  }
}
