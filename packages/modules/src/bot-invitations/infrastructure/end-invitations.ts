import type { Database } from '../../database/index.js'

/**
 * Ends the invitations to the address of the user's account: the address is the person's data, kept only while the invitation waits, and the person is gone.
 * The versions that a guest saved stay, with no author (they are told as a former guest's); the access goes with the user's row.
 */
export async function endInvitationsToAddressOf(
  transaction: Pick<Database, 'user' | 'botInvitation'>,
  userId: string
): Promise<number> {
  const own = await transaction.user.findUnique({ where: { id: userId }, select: { email: true } })
  if (own?.email == null) return 0
  const address = own.email.toLowerCase()
  const same = await transaction.user.findMany({
    where: { email: { equals: own.email, mode: 'insensitive' } },
    select: { id: true }
  })
  // Another account with the address still has the invitations
  if (same.some(({ id }) => id !== userId)) return 0
  const { count } = await transaction.botInvitation.deleteMany({ where: { email: address } })
  return count
}
