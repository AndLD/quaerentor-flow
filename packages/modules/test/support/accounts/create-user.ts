import type { Database } from '../../../src/database/index.js'

/** A user's record with the defaults, as it is after their first sign-in, for the tests of what a user owns. */
export async function createUser(database: Database, id: string, createdAt: Date): Promise<void> {
  await database.user.create({ data: { id, language: 'uk', timeZone: 'Europe/Kyiv', createdAt } })
}
