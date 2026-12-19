import { type BotLanguage, type Destination, NETWORK } from '@quaerentor/contracts'
import { newIdOf } from './new-id'
import { SERVICE_TEXTS } from './service-texts'

/** A channel with its first template, which its owner changes in the editor of the posts: no line that the language model writes. */
export function newDestinationOf(channel: string, language: BotLanguage): Destination {
  const { header, summary } = SERVICE_TEXTS[language]
  return {
    id: newIdOf('channel'),
    network: NETWORK.Telegram,
    channel,
    template: {
      header: { text: header, style: 'bold' },
      subheader: { text: '{weekday} · {since} – {until}', style: 'italic' },
      summary: { text: summary, style: 'bold' },
      topic: { text: '{icon} {name}', style: 'bold' },
      topicNote: { text: '· {note}', style: 'italic' },
      topicPart: { text: '{name}', style: 'underline' },
      item: { text: '{emoji} {title} ({time}) · {source}', style: 'plain', linked: 'source', emoji: '▪️' },
      footer: []
    }
  }
}
