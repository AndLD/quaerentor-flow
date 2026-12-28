import { secretNamesOfRequest } from '@quaerentor/contracts'
import { createTimeWindow, type Logger, type ItemCandidate, type TimeWindow } from '@quaerentor/kernel'
import { DataRequestFailed, DataRequestRefused, type DataRequestSpec, SearchFailed } from '../../../search/index.js'
import {
  type ApiFixedItemSettings,
  type FieldSettings,
  type FilledFixedItem,
  FixedItemKind,
  type FixedItemSettings,
  type FixedItemsOfRun,
  isFilledOn,
  type SearchFixedItemSettings
} from '../../domain/fixed-item.js'
import { checkedValue, type FieldValue, filledText, withVariables } from '../../domain/fixed-item-values.js'
import { LanguageModelFailed } from '../language-model-failed.js'
import type { LanguageModel } from '../language-model.js'
import type { LanguagePack } from '../../domain/language-pack.js'
import { fixedItemInput, fixedItemInstruction } from '../prompts.js'
import { dataRequestOf, placeOf, rawValueOf } from './api-item.js'
import { hidden, holdsAny } from './secret-values.js'
import { fixedItemAnswerSchema } from './fixed-item-answer.js'
import type { FixedItemOutcome, FixedItemRecords } from './fixed-item-records.js'

/** The users' data requests under their guards (the search module's `DataRequests`). */
export interface FixedItemRequests {
  fetch(spec: DataRequestSpec): Promise<{ readonly body: string }>
  textAt(html: string, selector: string): string | undefined
}

/** The secrets of a bot's data requests, opened in the runner (the bots module's `BotSecrets`). */
export interface FixedItemSecrets {
  /** The value of a secret and the origins it may be sent to, or nothing when it has no value (22.2). */
  secretOf(
    botId: string,
    name: string
  ): Promise<{ readonly value: string; readonly origins: readonly string[] | null } | null>
}

/** The search of a fixed item filled from a search: the bot's enabled sources, or those the item names. */
export interface FixedItemSearch {
  search(
    query: string,
    window: TimeWindow,
    terms: readonly string[],
    sourceIds: readonly string[]
  ): Promise<ItemCandidate[]>
}

/** What a run fills its fixed items for: the run and its bot, the moment of its post in the bot's time zone, and its search, made when first needed. */
export interface FixedItemsOfBot {
  readonly runId: string
  readonly botId: string
  readonly at: Date
  readonly timeZone: string
  /** The language of the bot, in which a filled item's texts are written. */
  readonly language: LanguagePack
  readonly search: () => Promise<FixedItemSearch>
}

const MAX_RESULTS = 20
const RESULT_TEXT_LENGTH = 600
const HOUR_MS = 60 * 60 * 1000

/** A fixed item whose value cannot be read: it is left out of the post. */
class FieldFailed extends Error {}

/**
 * Fills a run's fixed items (0.1.0's task 8.6 and 8.7, in the runner by 11.10): each item due on the post's day in the bot's time zone, an
 * API item by its data requests (each sent once, under the guards, with the secrets they use opened only here) and a search item by its own
 * search and the model. An item that cannot be filled is left out with its reason, and the post goes out without it. What a run made of
 * each item is recorded as soon as it is known, and a later try of the stage uses the records, so a run sends an item's requests once.
 */
export class FillFixedItems {
  constructor(
    private readonly requests: FixedItemRequests,
    private readonly secrets: FixedItemSecrets,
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
    // The values opened for this item, so that nothing written of it can hold one
    const opened: string[] = []
    try {
      return {
        filled:
          item.kind === FixedItemKind.Api ? await this.fromApi(item, bot, opened) : await this.fromSearch(item, bot)
      }
    } catch (error) {
      const found = reasonOf(error)
      if (found === undefined) throw error
      const reason = hidden(found, opened)
      this.log.warn({ botId: bot.botId, fixedItem: item.id, reason }, 'a fixed item was left out')
      return { failed: { itemId: item.id, reason } }
    }
  }

  private async fromApi(item: ApiFixedItemSettings, bot: FixedItemsOfBot, opened: string[]): Promise<FilledFixedItem> {
    // Every request is made ready before any is sent, so that a secret with no value stops the item before it sends any request
    const kept = await this.secretsOf(item, bot, opened)
    const values = Object.fromEntries(Object.entries(kept).map(([name, secret]) => [name, secret.value]))
    const specs = item.requests.map((request) => specOf(request, bot, values, kept))
    const answers = new Map(
      await Promise.all(
        item.requests.map(async (request, index) => {
          const { body } = await this.requests.fetch(specs[index] as DataRequestSpec)
          return [request.id, body] as const
        })
      )
    )
    const fieldValues = valuesOf(item.fields, (field) => {
      const raw = rawValueOf(field, answers.get(field.request) ?? '', (html, selector) =>
        this.requests.textAt(html, selector)
      )
      if ('notJson' in raw) throw new FieldFailed(`the answer of "${field.request}" is not JSON`)
      if (raw.value === undefined) {
        throw new FieldFailed(`the answer of "${field.request}" has nothing at ${placeOf(field)} for {${field.name}}`)
      }
      // Before the value is checked and cut, which would leave a part of it in the reason of a failure
      if (holdsAny(typeof raw.value === 'string' ? raw.value : JSON.stringify(raw.value), opened)) {
        throw new FieldFailed(`{${field.name}}: the answer repeats a secret of the bot`)
      }
      return raw.value
    })
    // What the post shows never holds a secret, also when the outside service sent it back in its answer
    for (const [name, value] of fieldValues) {
      if (holdsAny(value.text, opened)) throw new FieldFailed(`{${name}}: the answer repeats a secret of the bot`)
    }
    return {
      ...shownOf(item),
      text: filledText(item.text, fieldValues),
      link: withVariables(item.link, bot.at, bot.timeZone, encodeURIComponent),
      label: item.label
    }
  }

  /** The values of the secrets that the item's requests use, opened here; those that have none fail the item, all by name. */
  private async secretsOf(
    item: ApiFixedItemSettings,
    bot: FixedItemsOfBot,
    opened: string[]
  ): Promise<Record<string, KeptSecret>> {
    const values: Record<string, KeptSecret> = {}
    const missing: string[] = []
    for (const name of new Set(item.requests.flatMap((request) => secretNamesOfRequest(request)))) {
      const value = await this.secrets.secretOf(bot.botId, name)
      if (value === null) {
        missing.push(name)
      } else {
        values[name] = value
        opened.push(value.value)
      }
    }
    if (missing.length > 0) throw new FieldFailed(`no value is set for the secret ${missing.join(', ')}`)
    return values
  }

  private async fromSearch(item: SearchFixedItemSettings, bot: FixedItemsOfBot): Promise<FilledFixedItem> {
    const window = createTimeWindow(new Date(bot.at.getTime() - item.lookBackHours * HOUR_MS), bot.at)
    const search = await bot.search()
    const found = (await search.search(item.query, window, item.subject, item.sources)).slice(0, MAX_RESULTS)
    if (found.length === 0) throw new FieldFailed('the search found nothing')
    const results = new Map(found.map((result, index) => [`r${String(index + 1)}`, result]))
    const answer = await this.model.generateStructured({
      instruction: fixedItemInstruction(bot.language),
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

/** A secret as the runner opened it: its value and the origins it was given for, none while it is not bound (22.2). */
type KeptSecret = NonNullable<Awaited<ReturnType<FixedItemSecrets['secretOf']>>>

/**
 * A request for the run's post; one whose address cannot be read leaves the item out, and no text of the error, which may quote the address, is kept. A secret
 * goes only to an origin it was given for, whatever the settings of this run say: a request that uses one for another origin leaves the item out, and nothing
 * is sent (22.2).
 */
function specOf(
  request: ApiFixedItemSettings['requests'][number],
  bot: FixedItemsOfBot,
  secrets: Readonly<Record<string, string>>,
  kept: Readonly<Record<string, KeptSecret>>
): DataRequestSpec {
  let spec: DataRequestSpec
  try {
    spec = dataRequestOf(request, bot, secrets)
  } catch {
    throw new FieldFailed(`the address of "${request.id}" cannot be read`)
  }
  const origin = URL.parse(spec.url)?.origin
  const refused = secretNamesOfRequest(request).filter((name) => {
    const secret = kept[name]
    return secret?.origins == null || origin === undefined || !secret.origins.includes(origin)
  })
  if (refused.length > 0) {
    throw new FieldFailed(
      `the secret ${refused.join(', ')} is not given for the address of "${request.id}": its owner gives it again`
    )
  }
  return spec
}

/** Why an item was left out, for the failures that leave it out; nothing for those that fail the stage (the store, a bug). */
function reasonOf(error: unknown): string | undefined {
  if (error instanceof DataRequestRefused) return `a guard refused the request to ${error.host}: ${error.refusal}`
  if (error instanceof DataRequestFailed || error instanceof SearchFailed) return error.reason
  if (error instanceof LanguageModelFailed || error instanceof FieldFailed) return error.message
  return undefined
}
