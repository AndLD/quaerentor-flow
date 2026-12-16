import { createTimeWindow, type Logger, type NewsCandidate, type TimeWindow } from '@quaerentor/kernel'
import { DataRequestFailed, DataRequestRefused, type DataRequestSpec, SearchFailed } from '../../../search/index.js'
import {
  type ApiFixedItemSettings,
  type ApiRequestSettings,
  type FieldSettings,
  type FilledFixedItem,
  FixedItemKind,
  type FixedItemSettings,
  type FixedItemsOfRun,
  isFilledOn,
  type SearchFixedItemSettings
} from '../../domain/fixed-item.js'
import {
  checkedValue,
  type FieldValue,
  filledText,
  valueAtPath,
  withVariables
} from '../../domain/fixed-item-values.js'
import { LanguageModelFailed } from '../language-model-failed.js'
import type { LanguageModel } from '../language-model.js'
import { FIXED_ITEM_INSTRUCTION, fixedItemInput } from '../prompts.js'
import { fixedItemAnswerSchema } from './fixed-item-answer.js'
import type { FixedItemOutcome, FixedItemRecords } from './fixed-item-records.js'

/** The users' data requests under their guards (the search module's `DataRequests`). */
export interface FixedItemRequests {
  fetch(spec: DataRequestSpec): Promise<{ readonly body: string }>
  textAt(html: string, selector: string): string | undefined
}

/** The secret headers of a bot's data requests, opened in the runner (the bots module's `BotSecrets`). */
export interface FixedItemHeaders {
  headerOf(botId: string, itemId: string, requestId: string, header: string): Promise<string | null>
}

/** The search of a fixed item filled from a search: the bot's enabled sources, or those the item names. */
export interface FixedItemSearch {
  search(
    query: string,
    window: TimeWindow,
    terms: readonly string[],
    sourceIds: readonly string[]
  ): Promise<NewsCandidate[]>
}

/** What a run fills its fixed items for: the run and its bot, the moment of its post in the bot's time zone, and its search, made when first needed. */
export interface FixedItemsOfBot {
  readonly runId: string
  readonly botId: string
  readonly at: Date
  readonly timeZone: string
  readonly search: () => Promise<FixedItemSearch>
}

const MAX_RESULTS = 20
const RESULT_TEXT_LENGTH = 600
const HOUR_MS = 60 * 60 * 1000
/** The JSON path of a whole answer. */
const WHOLE_ANSWER = '$'

/** A fixed item whose value cannot be read: it is left out of the post. */
class FieldFailed extends Error {}

/**
 * Fills a run's fixed items (0.1.0's task 8.6 and 8.7, in the runner by 11.10): each item due on the post's day in the bot's time zone, an
 * API item by its data requests (each sent once, under the guards, with its secret headers opened only here) and a search item by its own
 * search and the model. An item that cannot be filled is left out with its reason, and the post goes out without it. What a run made of
 * each item is recorded as soon as it is known, and a later try of the stage uses the records, so a run sends an item's requests once.
 */
export class FillFixedItems {
  constructor(
    private readonly requests: FixedItemRequests,
    private readonly headers: FixedItemHeaders,
    private readonly model: LanguageModel,
    private readonly records: FixedItemRecords,
    private readonly log: Logger
  ) {}

  async fill(items: readonly FixedItemSettings[], bot: FixedItemsOfBot): Promise<FixedItemsOfRun> {
    let search: Promise<FixedItemSearch> | undefined
    const searchOnce = (): Promise<FixedItemSearch> => (search ??= bot.search())
    const recorded = await this.records.ofRun(bot.runId)
    // A recorded item is used as it is, also when it is not due any more (a retry after midnight)
    const settled = await Promise.allSettled(
      items.map((item) => {
        const outcome = recorded.get(item.id)
        if (outcome !== undefined) return Promise.resolve<FixedItemOutcome | undefined>(outcome)
        return isFilledOn(item, bot.at, bot.timeZone)
          ? this.fillAndRecord(item, { ...bot, search: searchOnce })
          : Promise.resolve(undefined)
      })
    )
    // Every item is settled before a failure ends the stage, so the outcomes of the others are recorded
    const failure = settled.find((result) => result.status === 'rejected')
    if (failure !== undefined) throw failure.reason
    const outcomes = settled.flatMap((result) =>
      result.status === 'fulfilled' && result.value !== undefined ? [result.value] : []
    )
    return {
      filled: outcomes.flatMap((outcome) => ('filled' in outcome ? [outcome.filled] : [])),
      failed: outcomes.flatMap((outcome) => ('failed' in outcome ? [outcome.failed] : []))
    }
  }

  private async fillAndRecord(item: FixedItemSettings, bot: FixedItemsOfBot): Promise<FixedItemOutcome> {
    const outcome = await this.fillOne(item, bot)
    await this.records.save(bot, outcome)
    return outcome
  }

  private async fillOne(item: FixedItemSettings, bot: FixedItemsOfBot): Promise<FixedItemOutcome> {
    try {
      return {
        filled: item.kind === FixedItemKind.Api ? await this.fromApi(item, bot) : await this.fromSearch(item, bot)
      }
    } catch (error) {
      const reason = reasonOf(error)
      if (reason === undefined) throw error
      this.log.warn({ botId: bot.botId, fixedItem: item.id, reason }, 'a fixed item was left out')
      return { failed: { itemId: item.id, reason } }
    }
  }

  private async fromApi(item: ApiFixedItemSettings, bot: FixedItemsOfBot): Promise<FilledFixedItem> {
    const answers = new Map(
      await Promise.all(
        item.requests.map(async (request) => {
          const { body } = await this.requests.fetch(await this.specOf(item, request, bot))
          return [request.id, body] as const
        })
      )
    )
    const values = valuesOf(item.fields, (field) => {
      const body = answers.get(field.request) ?? ''
      // A field with neither a path nor a selector reads the whole JSON answer
      const place = field.selector ?? field.path ?? WHOLE_ANSWER
      const raw =
        field.selector === undefined
          ? valueAtPath(jsonOf(body, field.request), place)
          : this.requests.textAt(body, place)
      if (raw === undefined) {
        throw new FieldFailed(`the answer of "${field.request}" has nothing at ${place} for {${field.name}}`)
      }
      return raw
    })
    return {
      ...shownOf(item),
      text: filledText(item.text, values),
      link: withVariables(item.link, bot.at, bot.timeZone, encodeURIComponent),
      label: item.label
    }
  }

  /** A request with the variables of its address, its query and its body replaced by the post's date, and its secret headers opened. */
  private async specOf(
    item: ApiFixedItemSettings,
    request: ApiRequestSettings,
    bot: FixedItemsOfBot
  ): Promise<DataRequestSpec> {
    const fill = (text: string, encode?: (value: string) => string): string =>
      withVariables(text, bot.at, bot.timeZone, encode)
    const url = new URL(fill(request.url, encodeURIComponent))
    for (const [name, value] of Object.entries(request.query)) url.searchParams.set(name, fill(value))
    const secret = await Promise.all(
      request.secretHeaders.map(async (header) => {
        const value = await this.headers.headerOf(bot.botId, item.id, request.id, header)
        if (value === null) throw new FieldFailed(`the key of the header ${header} of "${request.id}" is not set`)
        return [header, value] as const
      })
    )
    return {
      method: request.method,
      url: url.toString(),
      headers: { ...request.headers, ...Object.fromEntries(secret) },
      ...(request.body !== undefined && {
        body: Object.fromEntries(Object.entries(request.body).map(([name, value]) => [name, fill(value)]))
      })
    }
  }

  private async fromSearch(item: SearchFixedItemSettings, bot: FixedItemsOfBot): Promise<FilledFixedItem> {
    const window = createTimeWindow(new Date(bot.at.getTime() - item.lookBackHours * HOUR_MS), bot.at)
    const search = await bot.search()
    const found = (await search.search(item.query, window, item.subject, item.sources)).slice(0, MAX_RESULTS)
    if (found.length === 0) throw new FieldFailed('the search found nothing')
    const results = new Map(found.map((result, index) => [`r${String(index + 1)}`, result]))
    const answer = await this.model.generateStructured({
      instruction: FIXED_ITEM_INSTRUCTION,
      input: fixedItemInput(item.description, item.fields, results, RESULT_TEXT_LENGTH),
      answer: fixedItemAnswerSchema(
        [...results.keys()],
        item.fields.map((field) => field.name)
      )
    })
    const chosen = answer.ref === null ? undefined : results.get(answer.ref)
    if (chosen === undefined) throw new FieldFailed('no result of the search gives it')
    const values = valuesOf(item.fields, (field) => answer.values[field.name] ?? undefined)
    return { ...shownOf(item), text: filledText(item.text, values), link: chosen.link, label: chosen.source }
  }
}

/** What an item shows of itself, whichever its kind. */
const shownOf = (item: FixedItemSettings): Omit<FilledFixedItem, 'text' | 'link' | 'label'> => ({
  id: item.id,
  topicId: item.topicId,
  position: item.position,
  subject: item.subject,
  ...(item.emoji !== undefined && { emoji: item.emoji })
})

/** A JSON answer read. */
function jsonOf(body: string, requestId: string): unknown {
  try {
    return JSON.parse(body) as unknown
  } catch {
    throw new FieldFailed(`the answer of "${requestId}" is not JSON`)
  }
}

/** Each field's value, checked by its type and formatted; the first that fails its check fails the item. */
function valuesOf<Field extends FieldSettings>(
  fields: readonly Field[],
  rawOf: (field: Field) => unknown
): Map<string, FieldValue> {
  const values = new Map<string, FieldValue>()
  for (const field of fields) {
    const checked = checkedValue(rawOf(field), field)
    if ('problem' in checked) throw new FieldFailed(`{${field.name}}: ${checked.problem}`)
    values.set(
      field.name,
      field.highlight === undefined ? { text: checked.text } : { text: checked.text, highlight: field.highlight }
    )
  }
  return values
}

/** Why an item was left out, for the failures that leave it out; nothing for those that fail the stage (the store, a bug). */
function reasonOf(error: unknown): string | undefined {
  if (error instanceof DataRequestRefused) return `a guard refused the request to ${error.host}: ${error.refusal}`
  if (error instanceof DataRequestFailed || error instanceof SearchFailed) return error.reason
  if (error instanceof LanguageModelFailed || error instanceof FieldFailed) return error.message
  return undefined
}
