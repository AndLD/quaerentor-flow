import { DESTINATION_MODE, NETWORK } from '@quaerentor/contracts'
import { NO_READERS, type ReaderFeed } from '@quaerentor/kernel'
import type { Bots } from '../../bots/index.js'
import type { StoredRun } from '../../runs/index.js'
import type { Writings } from '../../writing/index.js'

/**
 * Whether any of the destinations a run's post was built for is live in the bot's settings of now: a post that waited for review goes only to
 * those (task 24.1), whether a person publishes it or the end of its wait does (task 24.4). A digest whose owner's own chat is off counts while the
 * bot has readers, who get its post all the same (task 27.2).
 */
export async function anyLiveChannel(
  bots: Pick<Bots, 'newestOf'>,
  writings: Pick<Writings, 'postsOf'>,
  run: Pick<StoredRun, 'id' | 'userId' | 'botId'>,
  readers: ReaderFeed = NO_READERS
): Promise<boolean> {
  const destinationIds = (await writings.postsOf(run.id)).map(({ destinationId }) => destinationId)
  const newest = await bots.newestOf(run.userId, run.botId)
  const posted = (newest?.configuration.destinations ?? []).filter(({ id }) => destinationIds.includes(id))
  if (posted.some(({ mode }) => mode === DESTINATION_MODE.Live)) return true
  const offDigest = posted.some(({ network, mode }) => network === NETWORK.Digest && mode === DESTINATION_MODE.Off)
  return offDigest && (await readers.audienceOf(run.botId, run.userId)).readers.length > 0
}
