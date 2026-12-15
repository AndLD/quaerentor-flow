import type { Account } from '@news-bot/contracts'
import type { User } from '../domain/user.js'

/** A user's record as the API answers it to them. */
export const accountAnswerOf = ({ id, email, language, timeZone, createdAt }: User): Account => ({
  id,
  email,
  language,
  timeZone,
  createdAt: createdAt.toISOString()
})
