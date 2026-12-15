import type { CreateBot } from '@quaerentor/contracts'
import type { BotOwner, Bots } from '../../../src/bots/index.js'

/** The id of a bot a test makes for its user, which the user's limits must allow. */
export async function createdBot(bots: Bots, owner: BotOwner, request: CreateBot): Promise<string> {
  const created = await bots.create(owner, request)
  if (!created.ok) throw new Error(`The bot was refused by the limit ${created.error.limit}`)
  return created.value.id
}
