import { BOT_LANGUAGE, type BotLanguage } from './configuration-terms.js'
import type { Destination } from './bot-configuration.js'

/** The lines of a first template whose words differ by the language of the bot's posts. */
export const SERVICE_LINES = ['header', 'summary'] as const
export type ServiceLine = (typeof SERVICE_LINES)[number]

export const SERVICE_TEXTS: Readonly<Record<BotLanguage, Readonly<Record<ServiceLine, string>>>> = {
  [BOT_LANGUAGE.Ukrainian]: { header: '📰 Головне за {date}', summary: '⚠️ Коротко:' },
  [BOT_LANGUAGE.English]: { header: '📰 Highlights of {date}', summary: '⚠️ In short:' },
  [BOT_LANGUAGE.Russian]: { header: '📰 Главное за {date}', summary: '⚠️ Коротко:' },
  // The three below were read again with the pack of each language (task 26.6): the date follows ("du 26 décembre", "vom 26. Dezember", "z 26 grudnia")
  [BOT_LANGUAGE.French]: { header: "📰 L'essentiel du {date}", summary: '⚠️ En bref :' },
  [BOT_LANGUAGE.German]: { header: '📰 Das Wichtigste vom {date}', summary: '⚠️ Kurz gesagt:' },
  [BOT_LANGUAGE.Polish]: { header: '📰 Najważniejsze z {date}', summary: '⚠️ W skrócie:' }
}

/**
 * The template that a new channel of a bot's language gets, which its owner changes in the editor of the posts: no line that the language
 * model writes. A test run of a bot with no channel writes by it too.
 */
export function newChannelTemplate(language: BotLanguage): Destination['template'] {
  const { header, summary } = SERVICE_TEXTS[language]
  return {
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
