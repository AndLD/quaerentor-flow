import { z } from 'zod'
import { botSchema } from '../bots/bot.js'
import { acceptedLegalSchema } from '../legal/legal.js'
import { UNLIMITED } from '@quaerentor/kernel/terms'
import { guestsPerBotSchema, sentenceLengthSchema, usageSchema } from '../plans/limits.js'
import { publishRightSchema } from './bots-library.js'
import { USER_TAGS_FILTER_MAX, userTagSchema } from './user-tags.js'

// The users in the admin area (task 13.3): the list with a search, a user's page with their bots and usage, the block, and the raised limits.

/** How many users a page of the list holds. */
export const ADMIN_USERS_PAGE_SIZE = 20

/** The longest search the list takes. */
export const LONGEST_USER_SEARCH = 100

/** Whether a user may use the service, waits for an approval, or was blocked by an admin. */
export const USER_ACCESS_STATE = { Active: 'active', Waiting: 'waiting', Blocked: 'blocked' } as const

/** The place in the list after which the next page begins: the newest user is first, and the id breaks a tie of two. */
export const userCursorSchema = z.strictObject({ createdAt: z.iso.datetime(), id: z.uuid() })

/** A search of the list, by a body so that an email is in no address and no log of one; the page after a cursor. */
export const userSearchSchema = z.strictObject({
  /** Part of the email or of the name, or the whole id; none lists every user. */
  search: z.string().trim().max(LONGEST_USER_SEARCH).optional(),
  after: userCursorSchema.optional(),
  /** Only the users who hold every one of these tags (task 13.20); none for any user. */
  tags: z.array(z.uuid()).max(USER_TAGS_FILTER_MAX).optional()
})

/** A user as the list and their page show them. */
export const adminUserSchema = z.object({
  id: z.uuid(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  access: z.enum(USER_ACCESS_STATE),
  plan: z.string(),
  /** Whether the user holds a role of the admin area: such a user is never blocked. */
  admin: z.boolean(),
  /** The tags the admins put on the user (task 13.20), by title. */
  tags: z.array(userTagSchema),
  createdAt: z.iso.datetime()
})

export const adminUserListSchema = z.object({
  users: z.array(adminUserSchema),
  /** The cursor of the next page; none on the last one. */
  next: userCursorSchema.nullable()
})

const raise = z.union([z.number().int().nonnegative().max(1_000_000), z.literal(UNLIMITED)]).nullable()

/**
 * The limits an admin raises for one user, each a number, `unlimited`, or none (the plan's own again); a number below the plan's changes
 * nothing.
 */
export const limitOverrideSchema = z.strictObject({
  bots: raise,
  topicsPerBot: raise,
  runsPer24Hours: raise,
  fixedItemsPerBot: raise,
  retentionDays: raise,
  dataRequestTestsPerDay: raise,
  /** A number up to the most that the contract holds, never unlimited (I-227). */
  sentenceLength: sentenceLengthSchema.nullable(),
  /** A number up to the most that the contract holds, never unlimited (task 22.5). */
  guestsPerBot: guestsPerBotSchema.nullable()
})

/** What holds for a user: their usage with the limits that apply, and what an admin raised for them. */
export const adminUserLimitsSchema = z.object({ usage: usageSchema, override: limitOverrideSchema })

/** A bot of a user, as their page lists it. */
export const adminUserBotSchema = botSchema.pick({
  id: true,
  name: true,
  state: true,
  pauseReason: true,
  updatedAt: true
})

/** Closes the test mode for a user, or opens it again. */
export const userTestModeSchema = z.strictObject({ closed: z.boolean() })

/** Puts a user's bots on the service's keys, or back on the user's own (task 13.21). */
export const userServiceKeysSchema = z.strictObject({ on: z.boolean() })

export const adminUserDetailSchema = z.object({
  user: adminUserSchema,
  bots: z.array(adminUserBotSchema),
  limits: adminUserLimitsSchema,
  testMode: z.object({
    /** An admin closed the test mode, and what the service's Telegram bot sends for the user, for this user. */
    closed: z.boolean()
  }),
  serviceKeys: z.object({
    /** The user's bots work on the service's keys: their own stay saved and are not used. */
    on: z.boolean(),
    /**
     * The hint of the countries: by the two signs of a test run, the account's time zone and the user's own answer, the user lives in the
     * European Economic Area, Switzerland or the United Kingdom, where the provider of the model's terms allow only a paid key and the service's
     * free keys are not meant for them. It is a hint to the admin, and no bar.
     */
    regionHint: z.boolean()
  }),
  /** The versions of the legal pages the user accepted, the oldest first; none for a user who has accepted nothing. */
  legalAcceptances: z.array(acceptedLegalSchema),
  /** Whether the user may publish bots to the bots library (task 25.7), and the reason when an admin took the right. */
  publishRight: publishRightSchema
})

export type UserCursor = z.infer<typeof userCursorSchema>
export type UserSearch = z.infer<typeof userSearchSchema>
export type AdminUser = z.infer<typeof adminUserSchema>
export type AdminUserList = z.infer<typeof adminUserListSchema>
export type LimitOverride = z.infer<typeof limitOverrideSchema>
export type AdminUserLimits = z.infer<typeof adminUserLimitsSchema>
export type AdminUserBot = z.infer<typeof adminUserBotSchema>
export type AdminUserDetail = z.infer<typeof adminUserDetailSchema>
export type UserTestMode = z.infer<typeof userTestModeSchema>
export type UserServiceKeys = z.infer<typeof userServiceKeysSchema>
