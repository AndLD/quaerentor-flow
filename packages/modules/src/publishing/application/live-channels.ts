import { DESTINATION_MODE } from '@quaerentor/contracts'
import type { Bots } from '../../bots/index.js'
import type { StoredRun } from '../../runs/index.js'
import type { Writings } from '../../writing/index.js'

/**
 * Whether any of the destinations a run's post was built for is live in the bot's settings of now: a post that waited for review goes only to
 * those (task 24.1), whether a person publishes it or the end of its wait does (task 24.4).
 */
export async function anyLiveChannel(
  bots: Pick<Bots, 'newestOf'>,
  writings: Pick<Writings, 'postsOf'>,
  run: Pick<StoredRun, 'id' | 'userId' | 'botId'>
): Promise<boolean> {
  const destinationIds = (await writings.postsOf(run.id)).map(({ destinationId }) => destinationId)
  const newest = await bots.newestOf(run.userId, run.botId)
  return (
    newest?.configuration.destinations.some(
      ({ id, mode }) => mode === DESTINATION_MODE.Live && destinationIds.includes(id)
    ) ?? false
  )
}
