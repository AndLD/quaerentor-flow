import { BOT_STANDING, type BotSharing, type BotStanding, type MyInvitation } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** What the visitor is to a bot (task 22.4), or nothing when it is not theirs to see, nor shared with them. */
export async function readStanding(botId: string): Promise<BotStanding | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/standing', { params: { path: { botId } } })
  if (answer.response.status === 404) return null
  return answerOf(answer, 'what the visitor is to a bot')
}

/** Whether the visitor may change what the bot posts: its owner, or an editor. A viewer sees every setting and presses nothing. */
export const mayEdit = ({ access }: Pick<BotStanding, 'access'>): boolean => access !== BOT_STANDING.Viewer

/** Whether the visitor manages the bot as its owner does but for sharing it, handing it over and deleting it: the owner, or a manager (task I-233). */
export const mayManage = ({ access }: Pick<BotStanding, 'access'>): boolean =>
  access === BOT_STANDING.Owner || access === BOT_STANDING.Manager

/** Whether the bot is the visitor's own. */
export const isOwner = ({ access }: Pick<BotStanding, 'access'>): boolean => access === BOT_STANDING.Owner

/** The bots that other users shared with the visitor, and how many guests each of their own bots has. */
export async function readSharing(): Promise<BotSharing> {
  const api = await createServerApi()
  return answerOf(await api.GET('/shared-bots'), 'the bots shared with the visitor')
}

/** The invitations to a bot that wait for the visitor to answer. */
export async function readMyInvitations(): Promise<MyInvitation[]> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/invitations'), 'the invitations of the visitor')).invitations
}
