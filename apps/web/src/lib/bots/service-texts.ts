import { BOT_LANGUAGE, type BotLanguage, SERVICE_LINES, SERVICE_TEXTS, type ServiceLine } from '@quaerentor/contracts'
import type { DestinationDraft, TemplateDraft } from './post-draft'

// The texts that the service gives a new channel's template, and those of them that a change of the bot's language takes along (I-93).

/** The headers that the service gave before its texts changed: a template that holds one is still the service's. */
const EARLIER_HEADERS: Readonly<Record<BotLanguage, readonly string[]>> = {
  [BOT_LANGUAGE.Ukrainian]: [],
  [BOT_LANGUAGE.English]: ['📰 The news of {date}']
}

const isServiceTextOfAnother = (line: ServiceLine, text: string, language: BotLanguage): boolean =>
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
