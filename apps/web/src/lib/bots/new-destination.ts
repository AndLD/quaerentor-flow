import { type BotLanguage, type Destination, NETWORK, newChannelTemplate } from '@quaerentor/contracts'
import { newIdOf } from './new-id'

/** A channel with its first template, which its owner changes in the editor of the posts. */
export function newDestinationOf(channel: string, language: BotLanguage): Destination {
  return { id: newIdOf('channel'), network: NETWORK.Telegram, channel, template: newChannelTemplate(language) }
}
