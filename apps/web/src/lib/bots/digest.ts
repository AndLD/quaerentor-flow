import {
  type BotConfiguration,
  type BotLanguage,
  DESTINATION_MODE,
  DIGEST_CHANNEL,
  type Destination,
  type DestinationMode,
  NETWORK,
  newChannelTemplate
} from '@quaerentor/contracts'
import { newIdOf } from './new-id'

/** Whether a destination is the digest, the private chat with the service's Telegram bot. */
export const isDigest = ({ network }: Pick<Destination, 'network'>): boolean => network === NETWORK.Digest

/** The destinations that are channels of the user's own. */
export const channelsOf = (destinations: readonly Destination[]): Destination[] =>
  destinations.filter((destination) => !isDigest(destination))

/**
 * The configuration with the digest, its template made as a new channel's, in the mode asked; as it is where it is there already. The digest of a bot with
 * readers is in the mode `off` when its owner's own chat is not to get the posts: the readers still do (task 27.4).
 */
export function withDigest(
  configuration: BotConfiguration,
  language: BotLanguage,
  mode: DestinationMode = DESTINATION_MODE.Live
): BotConfiguration {
  if (configuration.destinations.some(isDigest)) return configuration
  const digest: Destination = {
    id: newIdOf('digest'),
    network: NETWORK.Digest,
    channel: DIGEST_CHANNEL,
    template: newChannelTemplate(language),
    mode
  }
  return { ...configuration, destinations: [...configuration.destinations, digest] }
}

/** The configuration with the digest off. */
export const withoutDigest = (configuration: BotConfiguration): BotConfiguration => ({
  ...configuration,
  destinations: channelsOf(configuration.destinations)
})
