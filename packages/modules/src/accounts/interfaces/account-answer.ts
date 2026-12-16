import type { Account } from '@quaerentor/contracts'
import { avatarPathOf } from '../application/avatar.js'
import type { User } from '../domain/user.js'

/** A user's record as the API answers it to them. */
export const accountAnswerOf = ({
  id,
  email,
  name,
  avatarKey,
  language,
  timeZone,
  access,
  eraseAt,
  onboardingDone,
  tourDone,
  createdAt
}: User): Account => ({
  id,
  email,
  name,
  avatarUrl: avatarKey === null ? null : avatarPathOf(avatarKey),
  language,
  timeZone,
  access,
  eraseAt: eraseAt === null ? null : eraseAt.toISOString(),
  onboardingDone,
  tourDone,
  createdAt: createdAt.toISOString()
})
