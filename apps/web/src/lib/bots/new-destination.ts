import { BOT_LANGUAGE, type BotLanguage, type Destination, NETWORK } from '@quaerentor/contracts'
import { newIdOf } from './new-id'

/** The words of a first template that differ by the language of the bot's posts. */
const WORDS: Readonly<Record<BotLanguage, { header: string; summary: string }>> = {
  [BOT_LANGUAGE.Ukrainian]: { header: '📰 Головне за {date}', summary: '⚠️ Коротко:' },
  [BOT_LANGUAGE.English]: { header: '📰 Highlights of {date}', summary: '⚠️ In short:' }
}

/** A channel with its first template, which its owner changes in the editor of the posts: no line that the language model writes. */
export function newDestinationOf(channel: string, language: BotLanguage): Destination {
  const { header, summary } = WORDS[language]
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
