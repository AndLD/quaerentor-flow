import {
  type BotConfiguration,
  DESTINATION_MODE,
  isJoinLink,
  MAX_PUBLIC_CHANNEL_NAME_LENGTH,
  NETWORK,
  type PublicChannelInput,
  publicChannelLinkOf,
  TELEGRAM_INVITE_LINK
} from '@quaerentor/contracts'
import { failed, type Result, succeeded } from '@quaerentor/kernel'
import { z } from 'zod'
import { ownChannelsPattern, withoutOwnChannels } from './own-channels.js'

// The Telegram channels that the owner of a bot chose to show on its public page (I-243), the one exception to "the public never sees a channel". The owner
// switches each live channel on; the choice is kept in the profile and reaches the public in a snapshot, by the same rules as the description does. What the
// public reads is the channel's name and the address of the service that counts the press; the link that the press leads to stays here and in the snapshot.

/** A live Telegram channel of a bot that may be shown: a channel or a group as a whole, never a topic of one, a test or an off channel, or the digest. */
export interface OfferedChannel {
  readonly destinationId: string
  /** The address as the owner typed it. */
  readonly address: string
  /** Whether it has a public name (an `@username`), so that it is joined by it. */
  readonly named: boolean
}

/** A channel that the owner switched on, as the profile keeps it. */
export interface ChosenChannel {
  readonly destinationId: string
  /** The address when it was chosen: a destination that now holds another address is not the channel that was chosen. */
  readonly address: string
  readonly name: string
  /** The link that the button leads to; a Telegram link and nothing else. */
  readonly link: string
}

/** A channel as a snapshot holds it: what the page shows and where the press leads. `address` is kept to tell that a destination still is the channel that was chosen; it is never in an answer. */
export interface SnapshotChannel {
  readonly id: string
  readonly address: string
  readonly name: string
  readonly link: string
}

const chosenSchema = z.array(
  z.object({ destinationId: z.string(), address: z.string(), name: z.string(), link: z.string() })
)
const snapshotSchema = z.array(
  z.object({ id: z.string(), address: z.string().default(''), name: z.string(), link: z.string() })
)

/** The channels of a profile as stored; what cannot be read is none, and nothing is guessed. */
export function chosenOf(stored: unknown): ChosenChannel[] {
  const read = chosenSchema.safeParse(stored)
  return read.success ? read.data.filter(({ link }) => isJoinLink(link)) : []
}

/** The channels of a snapshot as stored; a link that is not a Telegram's is dropped with its channel. */
export function snapshotChannelsOf(stored: unknown): SnapshotChannel[] {
  const read = snapshotSchema.safeParse(stored)
  return read.success ? read.data.filter(({ link }) => isJoinLink(link)) : []
}

/** The live Telegram channels of a bot that its owner may show. */
export function offeredChannels(configuration: Pick<BotConfiguration, 'destinations'>): OfferedChannel[] {
  return configuration.destinations.flatMap(({ id, network, channel, mode }) =>
    network === NETWORK.Telegram && mode === DESTINATION_MODE.Live && !channel.includes('/')
      ? [{ destinationId: id, address: channel, named: channel.startsWith('@') }]
      : []
  )
}

/** Why a channel was not switched on. */
export const CHANNEL_REFUSAL = {
  /** The destination is not a live Telegram channel of the bot. */
  NotOffered: 'not-offered',
  /** A private channel is joined by an invitation link, which the owner gives. */
  LinkNeeded: 'link-needed',
  /** The link is not an invitation link of Telegram, or a channel with a public name got one. */
  LinkRefused: 'link-refused',
  /** A private channel has no name to show unless the owner gives one. */
  NameNeeded: 'name-needed',
  /** One channel was named twice. */
  Repeated: 'repeated'
} as const
export type ChannelRefusal = (typeof CHANNEL_REFUSAL)[keyof typeof CHANNEL_REFUSAL]

/**
 * The set of channels that a change of the profile switches on, made of what the owner sent and of the bot as it is saved. A channel with a public name is
 * joined at `https://t.me/<name>`; a private one at the invitation link of Telegram that its owner gave, which must be one of Telegram and nothing else. The
 * name is what the owner typed, less the other channels of the bot, which are not shown, or `@name` for a channel with a public name.
 */
export function chosenFrom(
  configuration: Pick<BotConfiguration, 'destinations'>,
  inputs: readonly PublicChannelInput[]
): Result<ChosenChannel[], ChannelRefusal> {
  const offered = new Map(offeredChannels(configuration).map((channel) => [channel.destinationId, channel]))
  const seen = new Set<string>()
  const chosen: ChosenChannel[] = []
  for (const input of inputs) {
    const channel = offered.get(input.destinationId)
    if (channel === undefined) return failed(CHANNEL_REFUSAL.NotOffered)
    if (seen.has(channel.destinationId)) return failed(CHANNEL_REFUSAL.Repeated)
    seen.add(channel.destinationId)
    const typed = cleanName(input.name ?? '', configuration, channel).trim()
    if (channel.named) {
      if (input.link !== undefined && input.link !== '') return failed(CHANNEL_REFUSAL.LinkRefused)
      chosen.push({
        destinationId: channel.destinationId,
        address: channel.address,
        name: typed === '' ? channel.address : typed.slice(0, MAX_PUBLIC_CHANNEL_NAME_LENGTH),
        link: publicChannelLinkOf(channel.address)
      })
      continue
    }
    if (input.link === undefined || input.link === '') return failed(CHANNEL_REFUSAL.LinkNeeded)
    if (!TELEGRAM_INVITE_LINK.test(input.link)) return failed(CHANNEL_REFUSAL.LinkRefused)
    if (typed === '') return failed(CHANNEL_REFUSAL.NameNeeded)
    chosen.push({
      destinationId: channel.destinationId,
      address: channel.address,
      name: typed.slice(0, MAX_PUBLIC_CHANNEL_NAME_LENGTH),
      link: input.link
    })
  }
  return succeeded(chosen)
}

/**
 * A name that the owner typed, less every channel of the bot that is not shown: the other channels, and the address of this one where it is private (a
 * channel with a public name is shown by its name, which is no secret).
 */
function cleanName(
  name: string,
  configuration: Pick<BotConfiguration, 'destinations'>,
  channel: Pick<OfferedChannel, 'destinationId' | 'named'>
): string {
  const hidden = configuration.destinations.filter(({ id }) => channel.named === false || id !== channel.destinationId)
  return withoutOwnChannels(name.trim(), ownChannelsPattern(hidden))
}

/** The chosen channels that are still live channels of the bot at the address they were chosen at: one that was taken off the bot, put out of `live` or given another address is not shown. */
export function stillOffered(
  chosen: readonly ChosenChannel[],
  configuration: Pick<BotConfiguration, 'destinations'>
): ChosenChannel[] {
  const offered = new Map(offeredChannels(configuration).map((channel) => [channel.destinationId, channel.address]))
  return chosen.filter(({ destinationId, address }) => offered.get(destinationId) === address)
}

/** What a snapshot made now holds of the channels. */
export const snapshotChannelsFrom = (
  chosen: readonly ChosenChannel[],
  configuration: Pick<BotConfiguration, 'destinations'>
): SnapshotChannel[] =>
  stillOffered(chosen, configuration).map(({ destinationId, address, name, link }) => ({
    id: destinationId,
    address,
    // A channel added to the bot after the name was typed is taken out of it too, as it is of every text of a snapshot
    name: cleanName(name, configuration, { destinationId, named: address.startsWith('@') }),
    link
  }))
