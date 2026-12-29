import { type BotConfiguration, DESTINATION_MODE, type Destination, NETWORK } from '@quaerentor/contracts'
import { publishes, type ReaderFeed, RUN_TRIGGER, type RunTrigger } from '@quaerentor/kernel'

/** What decides the destinations of a run: how it started, and for a channel test the destination it was pressed for. */
export interface RunTarget {
  readonly trigger: RunTrigger
  readonly destinationId?: string | undefined
}

/**
 * Whether the bot's readers get the post written for a destination of a run (task 27.2, I-238), the one place that says it. Only the digest has
 * readers. A run that publishes for good sends its post to them whether the owner's own chat is live or off, and not while the digest is a test. The
 * test post of the digest, pressed in its test mode (`channel_test`), goes to them too, and only for the digest it was pressed for. A test of a
 * channel, the free test and a preview never reach a reader.
 */
export function readersGetPost(
  { id, network, mode }: Pick<Destination, 'id' | 'network' | 'mode'>,
  { trigger, destinationId }: RunTarget
): boolean {
  if (network !== NETWORK.Digest) return false
  if (trigger === RUN_TRIGGER.ChannelTest) return id === destinationId && mode === DESTINATION_MODE.Test
  return publishes(trigger) && mode !== DESTINATION_MODE.Test
}

/**
 * Whether a run's post is written for a digest whose owner's own chat is off (task 27.2): the bot's readers get the digest's post whether the
 * owner's chat is on or off, in a run that publishes for good, so the post is written for it all the same.
 */
const feedsReaders = (destination: Destination, trigger: RunTrigger, readers: boolean): boolean =>
  readers && destination.mode === DESTINATION_MODE.Off && readersGetPost(destination, { trigger })

/**
 * Whether the readers of a bot may get what a run publishes: it is asked of the feed, and only where the bot has a digest whose owner's own chat is off,
 * which is the one case where it changes what is written.
 */
export async function readersOfRun(
  feed: ReaderFeed,
  configuration: Pick<BotConfiguration, 'destinations'>,
  run: { readonly trigger: RunTrigger; readonly botId: string; readonly userId: string }
): Promise<boolean> {
  if (!publishes(run.trigger)) return false
  const off = configuration.destinations.some((destination) => feedsReaders(destination, run.trigger, true))
  return off && (await feed.audienceOf(run.botId, run.userId)).readers.length > 0
}

/**
 * The destinations a run writes its post for (task 21.14): a channel test the one it was pressed for, unless that is off now; a preview
 * the live ones, or the test channels where none is live, so that it shows a post; any other run the live ones, and the digest whose
 * owner's chat is off where the bot has readers (`readers`, task 27.2). A test run (record 0013) writes by its own rule.
 */
export function destinationsOfRun(
  { destinations }: Pick<BotConfiguration, 'destinations'>,
  { trigger, destinationId }: RunTarget,
  readers = false
): Destination[] {
  if (trigger === RUN_TRIGGER.ChannelTest)
    return destinations.filter(({ id, mode }) => id === destinationId && mode !== DESTINATION_MODE.Off)
  const written = destinations.filter(
    (destination) => destination.mode === DESTINATION_MODE.Live || feedsReaders(destination, trigger, readers)
  )
  if (trigger === RUN_TRIGGER.Preview && written.length === 0)
    return destinations.filter(({ mode }) => mode !== DESTINATION_MODE.Off)
  return written
}

/**
 * The destinations a post written again is written for: by the bot's settings of now, the live ones (a channel test's own, unless it is off),
 * except a channel that was not live when the run started and has been switched on since: it gets no old post. A destination added since the
 * run has none of these, and is written for.
 */
export function destinationsToRewrite(
  run: RunTarget,
  original: Pick<BotConfiguration, 'destinations'>,
  newest: Pick<BotConfiguration, 'destinations'>,
  readers = false
): Destination[] {
  const notLiveThen = new Set(
    original.destinations
      .filter(
        (destination) => destination.mode !== DESTINATION_MODE.Live && !feedsReaders(destination, run.trigger, readers)
      )
      .map(({ id }) => id)
  )
  return destinationsOfRun(newest, run, readers).filter(
    ({ id }) => !notLiveThen.has(id) || run.trigger === RUN_TRIGGER.ChannelTest
  )
}
