import { LanguageVerdict } from '../../domain/language-verdict.js'
import type { Item } from '../../domain/item.js'
import type { LanguageRules } from '../../domain/language-rules.js'
import { forbiddenLettersOf } from '../../domain/language-rules.js'
import { type Highlight, HIGHLIGHT_LIMIT, highlightsOf } from '../../domain/post-writing.js'
import type { PostTemplate } from '../../domain/post-template.js'
import { placeholdersOf, TemplatePlaceholder } from '../../domain/template-placeholder.js'
import { summaryOfCorrections } from '../answer-corrections.js'
import { LanguageModelFailed } from '../language-model-failed.js'
import type { LanguageModel } from '../language-model.js'
import { partsOf } from '../parts-of.js'
import { languageCheckInput, languageCheckInstruction } from '../prompts.js'
import { languageCheckAnswerSchema, readLanguageCheck } from './language-check-answer.js'

/**
 * What the language check made of a post: its listed items, its summary and its generated text as the post may show them, with the ids of the items it must leave
 * out, or why the post is rejected. `titleHighlights` (by item id) and `summaryHighlights` are those of a title and a summary that the check
 * rewrote and gave highlights for: the writing's highlights of the old text do not fit the new one (I-95).
 */
export type LanguageCheck =
  | {
      readonly verdict: typeof LanguageVerdict.Passed
      readonly items: readonly Item[]
      readonly leftOut: readonly string[]
      readonly titleHighlights: ReadonlyMap<string, readonly Highlight[]>
      readonly summary?: string
      readonly summaryHighlights?: readonly Highlight[]
      readonly generatedText?: string
    }
  | { readonly verdict: typeof LanguageVerdict.Rejected; readonly reason: string }

/** The part of the logger the check writes to. */
export interface LanguageCheckLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

/** The fields of an item that the language check reads and corrects, when the template's item line shows them. */
const CHECKED_FIELDS = [TemplatePlaceholder.Title, TemplatePlaceholder.Summary] as const
type CheckedField = (typeof CHECKED_FIELDS)[number]

/** The texts of a post that belong to no item, each checked with the items and left out alone: its summary and its generated text. */
const SUMMARY = 'summary of the post'
const GENERATED_TEXT = 'generated text of the footer'

/** One text of the post: the item and the field it comes from, or the post's own text, what it says, and the highlights of a corrected one. */
type PostText = { readonly text: string; readonly highlights?: readonly Highlight[] } & (
  | { readonly itemIndex: number; readonly field: CheckedField }
  | { readonly itemIndex?: undefined; readonly field: typeof SUMMARY | typeof GENERATED_TEXT }
)

/** A text of one request with what the model and the language rules say of it. */
interface Reading {
  readonly text: PostText
  readonly problems: readonly string[]
  readonly inLanguage: boolean
  /** The model's correction, when it gives a usable one, and the highlights it gives with it. */
  readonly correction?: string | undefined
  readonly highlights: readonly Highlight[]
}

/** The most texts one request checks (I-119): the answer for a long post would outgrow the request's time. */
export const CHECK_PART_SIZE = 100
/** What the model writes for an empty value at times (I-14): it is no correction. */
const NO_CORRECTION = 'null'
/** The most a correction may grow a text, as a factor of its length and a number of characters, before it is ignored. */
const CORRECTION_GROWTH = { factor: 2, extra: 100 } as const
/** The most characters of a rejection reason. */
const REASON_LENGTH = 1000

/**
 * The texts in parts, one for each request. The generated text goes with the last part: a request for it alone, failing, would cost the
 * post, which that text never does.
 */
function requestPartsOf(texts: readonly PostText[]): PostText[][] {
  const others = texts.filter((text) => text.field !== GENERATED_TEXT)
  const generated = texts.filter((text) => text.field === GENERATED_TEXT)
  const [last = [], ...earlier] = partsOf(others, CHECK_PART_SIZE).reverse()
  const parts = [...earlier.reverse(), [...last, ...generated]]
  return parts.filter((part) => part.length > 0)
}

/**
 * Checks the language of a post (task 4.3, I-16, [publishing: writing the post](../../../../../docs/product/publishing.md#writing-the-post)):
 * the texts of its items that the template shows (the title and the summary), and the summary the model wrote at the top of the post (task
 * 6.11), are checked for the letters the language rules forbid, and by the model for their language and spelling, in a request that also
 * corrects them. A post with a problem is corrected and checked again, and the corrections of the second check are used too: a remark on
 * spelling, punctuation or style never stops a post. Only an item with a text still not in the language, or with a forbidden letter, is left
 * out, and such a summary or generated text (task 6.14) alone; the generated text never rejects a post: an answer without it leaves it out, and
 * when it alone has a problem, the second request reads it alone and costs only it. The post is rejected, with the reason, only when no item is left. What was corrected and what remained is
 * logged. The owner's template and topic names are not checked, and the model never writes a link. Throws `LanguageModelFailed` when the
 * model gives no usable answer.
 */
export class CheckPostLanguage {
  constructor(
    private readonly model: LanguageModel,
    private readonly rules: LanguageRules,
    private readonly log: LanguageCheckLog
  ) {}

  /**
   * The verdict on `post`, whose listed items are `items` in the order it shows them, and whose summary at the top and generated
   * text in the footer are those of `written`, if it has them; at most two requests to the model for each part of the texts.
   */
  async check(
    postId: string,
    items: readonly Item[],
    template: PostTemplate,
    written: { readonly summary?: string | undefined; readonly generatedText?: string | undefined } = {}
  ): Promise<LanguageCheck> {
    const shown = placeholdersOf(template.item.text)
    const fields = CHECKED_FIELDS.filter((field) => shown.includes(field))
    const texts: PostText[] = items.flatMap((item, itemIndex) =>
      fields.map((field) => ({ itemIndex, field, text: item[field] }))
    )
    if (written.summary !== undefined) {
      texts.push({ field: SUMMARY, text: written.summary })
    }
    if (written.generatedText !== undefined) {
      texts.push({ field: GENERATED_TEXT, text: written.generatedText })
    }

    const first = await this.read(texts)
    const wrong = first.filter((reading) => reading.problems.length > 0 || !reading.inLanguage)
    if (wrong.length === 0) {
      return passed(items, texts, [], new Map())
    }
    const second = wrong.every((reading) => reading.text.field === GENERATED_TEXT)
      ? await this.readGeneratedAgain(first)
      : await this.read(first.map(correctedText))
    const final = second.map(correctedText)
    const foreign = final.filter(
      (text, index) => second[index]?.inLanguage !== true || forbiddenLettersOf(text.text, this.rules).length > 0
    )
    const leftOutIndexes = new Set(foreign.flatMap((text) => text.itemIndex ?? []))
    const corrected = withTexts(items, final)
    const kept = corrected.filter((_item, index) => !leftOutIndexes.has(index))
    const leftOut = items.filter((_item, index) => leftOutIndexes.has(index)).map((item) => item.id)
    const remaining = second.filter((reading) => reading.correction === undefined).flatMap(problemOf)
    this.log.info(
      {
        postId,
        corrected: final.flatMap((text, index) => {
          const before = texts[index]?.text
          return before === text.text ? [] : [{ text: nameOf(text), from: before, to: text.text }]
        }),
        remaining,
        leftOut: foreign.map(nameOf)
      },
      'the language check corrected a post'
    )
    if (items.length > 0 && kept.length === 0) {
      return rejected(this.rules, [...first, ...second].flatMap(problemOf))
    }
    const shownTexts = final.filter((text) => text.itemIndex !== undefined || !foreign.includes(text))
    return passed(kept, shownTexts, leftOut, titleHighlightsOf(items, final))
  }

  /** The readings with the generated text read again, alone; a request that fails leaves it out. */
  private async readGeneratedAgain(readings: readonly Reading[]): Promise<Reading[]> {
    const others = readings.filter((reading) => reading.text.field !== GENERATED_TEXT)
    const generated = readings.filter((reading) => reading.text.field === GENERATED_TEXT).map(correctedText)
    try {
      return [...others, ...(await this.read(generated))]
    } catch (error) {
      if (!(error instanceof LanguageModelFailed)) {
        throw error
      }
      return [
        ...others,
        ...generated.map((text) => ({ text, problems: [error.message], inLanguage: false, highlights: [] }))
      ]
    }
  }

  /** What the model says of each of the texts, in their order, in requests of at most `CHECK_PART_SIZE` texts. */
  private async read(texts: readonly PostText[]): Promise<Reading[]> {
    const readings: Reading[] = []
    for (const part of requestPartsOf(texts)) {
      readings.push(...(await this.readPart(part)))
    }
    return readings
  }

  private async readPart(texts: readonly PostText[]): Promise<Reading[]> {
    const byRef = new Map(texts.map((text, index) => [`t${String(index + 1)}`, text]))
    const isOptional = (text: PostText): boolean => text.field === GENERATED_TEXT
    const answer = await this.model.generateStructured({
      instruction: languageCheckInstruction(this.rules, HIGHLIGHT_LIMIT),
      input: languageCheckInput(new Map([...byRef].map(([ref, text]) => [ref, text.text]))),
      answer: languageCheckAnswerSchema(byRef, isOptional),
      secondModelOnRefusal: true
    })
    const { checked, corrections, refusal } = readLanguageCheck(answer, byRef, isOptional)
    if (refusal !== undefined) {
      throw new LanguageModelFailed(`the language check is refused: ${refusal}`)
    }
    if (corrections.length > 0) {
      this.log.warn(
        { texts: byRef.size, ...summaryOfCorrections(corrections) },
        'the answer of the language check was corrected'
      )
    }
    return checked.map(({ text, check }) => {
      const letters = forbiddenLettersOf(text.text, this.rules)
      const correction = usableCorrection(text.text, check.corrected)
      return {
        text,
        problems: [
          ...(letters.length > 0 ? [`letters ${this.rules.pack.name} does not use: ${letters.join(', ')}`] : []),
          ...check.problems
        ],
        inLanguage: check.inLanguage,
        correction,
        highlights: correction === undefined ? [] : highlightsOf(correction, check)
      }
    })
  }
}

/** The passed verdict, with the summary and the generated text among `texts` if there are any. */
function passed(
  items: readonly Item[],
  texts: readonly PostText[],
  leftOut: readonly string[],
  titleHighlights: ReadonlyMap<string, readonly Highlight[]>
): LanguageCheck {
  const summaryText = texts.find((text) => text.field === SUMMARY)
  const summary = summaryText?.text
  const generatedText = texts.find((text) => text.field === GENERATED_TEXT)?.text
  return {
    verdict: LanguageVerdict.Passed,
    items,
    leftOut,
    titleHighlights,
    ...(summary === undefined ? {} : { summary }),
    ...(summaryText?.highlights !== undefined && { summaryHighlights: summaryText.highlights }),
    ...(generatedText === undefined ? {} : { generatedText })
  }
}

/** How a problem names its text: the field and the item, or the post's own text. */
function nameOf(text: PostText): string {
  return text.itemIndex === undefined ? `the ${text.field}` : `the ${text.field} of item ${String(text.itemIndex + 1)}`
}

/** The problems of a text as one line that names it; none for a text without. */
function problemOf({ text, problems }: Reading): string[] {
  return problems.length === 0 ? [] : [`${nameOf(text)}: ${problems.join(', ')}`]
}

/** A text as a reading leaves it: corrected, with the highlights the correction came with, or as it was. */
function correctedText({ text, correction, highlights }: Reading): PostText {
  if (correction === undefined) return text
  return { ...text, text: correction, ...(highlights.length > 0 && { highlights }) }
}

/** The highlights of the titles that the check rewrote and gave some for, by the item's id. */
function titleHighlightsOf(items: readonly Item[], texts: readonly PostText[]): Map<string, readonly Highlight[]> {
  return new Map(
    texts.flatMap((text) => {
      const item = text.itemIndex === undefined ? undefined : items[text.itemIndex]
      return text.field === TemplatePlaceholder.Title && text.highlights !== undefined && item !== undefined
        ? [[item.id, text.highlights] as const]
        : []
    })
  )
}

function usableCorrection(text: string, corrected: string | null): string | undefined {
  const written = corrected?.trim() ?? ''
  if (written === '' || written.toLowerCase() === NO_CORRECTION) {
    return undefined
  }
  return written.length <= text.length * CORRECTION_GROWTH.factor + CORRECTION_GROWTH.extra ? written : undefined
}

function withTexts(items: readonly Item[], texts: readonly PostText[]): Item[] {
  return items.map((item, itemIndex) =>
    texts
      .filter((text) => text.itemIndex === itemIndex)
      .reduce<Item>((current, text) => ({ ...current, [text.field]: text.text }), item)
  )
}

/** A post rejected: no item of it is left in the language of the bot. */
function rejected({ pack }: LanguageRules, problems: readonly string[]): LanguageCheck {
  const reason = [`no item of the post is in ${pack.name} after the corrections`, ...new Set(problems)]
    .join('; ')
    .slice(0, REASON_LENGTH)
  return { verdict: LanguageVerdict.Rejected, reason }
}
