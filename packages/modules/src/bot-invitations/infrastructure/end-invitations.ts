import type { Database } from '../../database/index.js'

/**
 * Erases the address that the invitations to the user's account hold, since the person is gone (the account is erased, or a waiting one removed). The invitations
 * themselves live on to their end, as any invitation does, so that the owner sees nothing that an address with no account would not show: the address is replaced by
 * one that no account can have, and nobody can accept them. The versions that a guest saved stay, with no author (they are told as a former guest's); the access goes
 * with the user's row. Another account with the same address keeps the invitations. How many were changed.
 */
export async function endInvitationsToAddressOf(
  transaction: Pick<Database, 'user' | 'botInvitation' | '$queryRaw'>,
  userId: string
): Promise<number> {
  const own = await transaction.user.findUnique({ where: { id: userId }, select: { email: true } })
  if (own?.email == null) return 0
  const address = own.email.toLowerCase()
  // Compared whole: a pattern match would take `_` for any letter
  const others = await transaction.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "users" WHERE lower("email") = ${address} AND "id" <> ${userId}::uuid LIMIT 1`
  if (others.length > 0) return 0
  const waiting = await transaction.botInvitation.findMany({ where: { email: address }, select: { id: true } })
  for (const { id } of waiting) {
    await transaction.botInvitation.update({ where: { id }, data: { email: `erased-${id}@invalid` } })
  }
  return waiting.length
}
