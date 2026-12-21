import {
  type BotConfiguration,
  DESTINATION_MODE,
  type Destination,
  type DestinationMode,
  liveDestinations,
  noneLive
} from '@quaerentor/contracts'

/** The configuration with one destination in another mode. */
export const withMode = (
  configuration: BotConfiguration,
  destinationId: string,
  mode: DestinationMode
): BotConfiguration => ({
  ...configuration,
  destinations: configuration.destinations.map((destination) =>
    destination.id === destinationId ? { ...destination, mode } : destination
  )
})

/** Whether a switch of the destination to `mode` leaves the bot with no live destination, which its user is asked to confirm. */
export const leavesNoneLive = (
  { destinations }: Pick<BotConfiguration, 'destinations'>,
  destination: Destination,
  mode: DestinationMode
): boolean =>
  destination.mode === DESTINATION_MODE.Live &&
  mode !== DESTINATION_MODE.Live &&
  liveDestinations(destinations).length === 1

/** Whether a bot has destinations and none is live, so that its scheduled runs do not start. */
export const hasNoLiveDestination = ({ destinations }: Pick<BotConfiguration, 'destinations'>): boolean =>
  noneLive(destinations)
