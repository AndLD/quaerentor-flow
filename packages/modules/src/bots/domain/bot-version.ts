import { NETWORK } from '@quaerentor/contracts'

/** The version of a new bot's configuration; every save makes the next one (record 0002, rule 4). */
export const FIRST_VERSION = 1

export const nextVersion = (version: number): number => version + 1

/** What a new bot takes from its user when its configuration leaves it out (the product's bots, Language). */
export interface OwnerDefaults {
  readonly language: string
  readonly timeZone: string
}

/** A new bot's configuration with its user's language and time zone where it names none. */
export function withOwnerDefaults<Configuration extends { readonly language?: string; readonly timeZone?: string }>(
  configuration: Configuration,
  owner: OwnerDefaults
): Configuration & OwnerDefaults {
  return {
    ...configuration,
    language: configuration.language ?? owner.language,
    timeZone: configuration.timeZone ?? owner.timeZone
  }
}

/** A destination of a bot, as far as where it posts: the network, the address and the mode. */
interface Placed {
  readonly id: string
  readonly network: string
  readonly channel: string
  readonly mode: string
}

/** What of a destination is where a bot posts, and not what: the template is left out. */
const placeOf = ({ network, channel, mode }: Placed): string => JSON.stringify([network, channel, mode])

/** Which destinations a comparison looks at: all of them, or the digest alone, which goes to the owner's own private chat and is the owner's whatever the access. */
export const CHANNEL_SCOPE = { All: 'all', Digest: 'digest' } as const
export type ChannelScope = (typeof CHANNEL_SCOPE)[keyof typeof CHANNEL_SCOPE]

/**
 * Whether a configuration puts the posts somewhere else than the stored one: a channel (or the digest) added or taken away, a channel with another address
 * or network, or switched to another mode. The templates are not the place, so an editor may change them (task 22.1). A manager may move the channels but not
 * the digest (task I-233), so for them the scope is the digest alone.
 */
export function channelsChanged(
  stored: { readonly destinations: readonly Placed[] },
  next: { readonly destinations: readonly Placed[] },
  scope: ChannelScope = CHANNEL_SCOPE.All
): boolean {
  const within = (destinations: readonly Placed[]): readonly Placed[] =>
    scope === CHANNEL_SCOPE.All ? destinations : destinations.filter(({ network }) => network === NETWORK.Digest)
  const was = new Map(within(stored.destinations).map((destination) => [destination.id, placeOf(destination)]))
  const now = within(next.destinations)
  return now.length !== was.size || now.some((destination) => was.get(destination.id) !== placeOf(destination))
}
