import type { Database } from './database.js'

/**
 * The ids of the users who have this email, whatever the case of its letters, the oldest account first. The address is compared whole:
 * Prisma's `equals` with `mode: 'insensitive'` is a pattern to PostgreSQL, which another address may also fit, so the lint rule
 * `local/no-insensitive-equals` refuses it.
 */
export async function userIdsOfEmail(database: Pick<Database, '$queryRaw'>, email: string): Promise<string[]> {
  const found = await database.$queryRaw<{ id: string }[]>`
    select id from users where lower(email) = lower(${email}) order by created_at asc, id asc`
  return found.map(({ id }) => id)
}
