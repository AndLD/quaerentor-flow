import { BOT_LANGUAGE, type BotLanguage, SERVICE_LINES, SERVICE_TEXTS, type ServiceLine } from '@quaerentor/contracts'
import type { DestinationDraft, TemplateDraft } from './post-draft'

// The texts that the service gives a new channel's template, and those of them that a change of the bot's language takes along (I-93).

/** The headers that the service gave before its texts changed: a template that holds one is still the service's. */
const EARLIER_HEADERS: Readonly<Record<BotLanguage, readonly string[]>> = {
  [BOT_LANGUAGE.Ukrainian]: [],
  [BOT_LANGUAGE.English]: ['📰 The news of {date}'],
  [BOT_LANGUAGE.Russian]: [],
  [BOT_LANGUAGE.French]: [],
  [BOT_LANGUAGE.German]: [],
  [BOT_LANGUAGE.Polish]: []
}

/** A text of another language's, and not also the one of this: the summary line "Коротко:" is the same in Ukrainian and in Russian (I-92). */
const isServiceTextOfAnother = (line: ServiceLine, text: string, language: BotLanguage): boolean =>
  text.trim() !== SERVICE_TEXTS[language][line] &&
  Object.values(BOT_LANGUAGE)
    .filter((other) => other !== language)
    .some((other) =>
      [SERVICE_TEXTS[other][line], ...(line === 'header' ? EARLIER_HEADERS[other] : [])].includes(text.trim())
    )

function templateIn(template: TemplateDraft, language: BotLanguage): TemplateDraft {
  return SERVICE_LINES.reduce(
    (changed, line) =>
      isServiceTextOfAnother(line, changed[line].text, language)
        ? { ...changed, [line]: { ...changed[line], text: SERVICE_TEXTS[language][line] } }
        : changed,
    template
  )
}

/** Whether a template still holds a text that the service gave in another language than this. */
export const hasServiceTextsOfAnother = (destinations: readonly DestinationDraft[], language: BotLanguage): boolean =>
  destinations.some(({ template }) =>
    SERVICE_LINES.some((line) => isServiceTextOfAnother(line, template[line].text, language))
  )

/** The channels with the service's texts in this language; what their user wrote stays as it is. */
export const withServiceTextsIn = (
  destinations: readonly DestinationDraft[],
  language: BotLanguage
): readonly DestinationDraft[] =>
  destinations.map((destination) => ({ ...destination, template: templateIn(destination.template, language) }))
