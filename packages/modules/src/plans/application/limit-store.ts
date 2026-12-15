import type { LimitOverride } from '../domain/plan.js'

/** A user's plan as their record keeps it, and what an admin raised for them. */
export interface PlanRecord {
  readonly plan: string
  readonly override: LimitOverride
}

/** The store of what the limits are read from: the user's plan and override, and the counts of what they have used. */
export interface LimitStore {
  /** The user's plan and override; nothing when there is no such user. */
  recordOf(userId: string): Promise<PlanRecord | null>
  /** The user's bots that are not deleted. */
  countBots(userId: string): Promise<number>
  /** The runs of the user's bots made after `since`, the skipped ones not counted: they never started. */
  countRuns(userId: string, since: Date): Promise<number>
  /** Replaces the user's override with `override` (none clears it); false when there is no such user. */
  saveOverride(userId: string, override: LimitOverride, at: Date): Promise<boolean>
}
