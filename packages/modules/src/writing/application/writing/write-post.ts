import type { LanguagePack } from '../../domain/language-pack.js'
import type { Digest } from '../../domain/digest.js'
import type { Item } from '../../domain/item.js'
import type { PostTemplate } from '../../domain/post-template.js'
import { HIGHLIGHT_LIMIT, type ItemWriting, NO_WRITING, type PostWriting } from '../../domain/post-writing.js'
import { placeholdersOf, TemplatePlaceholder } from '../../domain/template-placeholder.js'
import { LanguageModelFailed } from '../language-model-failed.js'
import type { LanguageModel } from '../language-model.js'
import { writingInput, writingInstruction, type WritingInputItem } from '../prompts.js'
import { EmojiGap, emojiGaps, readWriting, SUMMARY_LENGTH, writingAnswerSchema } from './writing-answer.js'

/** The most items one request writes for (I-17): in a longer list the model leaves items out. */
export const WRITING_PART_SIZE = 30

/** The part of the logger the writing writes to. */
export interface WritingLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

/** A listed item as the post shows it, with the name of its topic. */
interface Listed extends WritingInputItem {
  readonly item: Item
}

/** A listed item by the reference the requests name it with. */
type Entry = readonly [string, Listed]

/** What the requests gave so far: the writing of the items, and for each item still without an emoji, why. */
interface Written {
  readonly items: Map<string, ItemWriting>
  readonly gaps: Map<string, EmojiGap>
}

/**
 * Writes the parts of a post that no template can (task 6.11, [publishing: writing the post](../../../../../docs/product/publishing.md#writing-the-post)):
 * each listed item's emoji and the highlights of its title, and the summary at the top of the post, in requests to the model that see only
 * the titles the post lists. A request writes for at most `WRITING_PART_SIZE` items (I-17), and the first one writes the summary from all the
 * titles. The items that come back without an emoji are asked for once more; how many got one and how many did not, by reason, is logged. A
 * template that shows none of this (no `{emoji}`, no `{title}` in the item, no summary label) makes no request. Throws `LanguageModelFailed`
 * when the first request gives no usable answer; a later one that fails costs only its own items.
 */
export class WritePost {
  constructor(
    private readonly model: LanguageModel,
    private readonly log: WritingLog,
    private readonly language: LanguagePack
  ) {}

  async write(digest: Digest, template: PostTemplate): Promise<PostWriting> {
    const shown = placeholdersOf(template.item.text)
    const withSummary = template.summary !== undefined
    const withEmoji = shown.includes(TemplatePlaceholder.Emoji)
    const withItems = withEmoji || shown.includes(TemplatePlaceholder.Title)
    const listed = listedOf(digest)
    const [firstEntry] = listed
    if (firstEntry === undefined || (!withSummary && !withItems)) {
      return NO_WRITING
    }
    const runId = firstEntry[1].item.runId
    const written: Written = { items: new Map(), gaps: new Map() }
    const later = listed.slice(WRITING_PART_SIZE)
    const otherItems = later.map(([, entry]) => entry)
    const summary = await this.ask(
      listed.slice(0, WRITING_PART_SIZE),
      withSummary ? { otherItems } : undefined,
      written
    )
    // A template that shows nothing of an item needs no request beyond the summary's
    for (const part of withItems ? partsOf(later) : []) {
      await this.askFurther(runId, part, written)
    }
    if (withEmoji) {
      await this.completeEmoji(runId, listed, written)
    }
    return summary === undefined ? { items: written.items } : { items: written.items, summary }
  }

  /** One request for the items of `part`, added to what is written; the summary it wrote, when it was asked for one. */
  private async ask(
    part: readonly Entry[],
    summary: { readonly otherItems: readonly WritingInputItem[] } | undefined,
    written: Written
  ): Promise<PostWriting['summary']> {
    const asked = new Map(part)
    const refs = [...asked.keys()]
    const answer = await this.model.generateStructured({
      instruction: writingInstruction(HIGHLIGHT_LIMIT, SUMMARY_LENGTH, this.language),
      input: writingInput(asked, summary),
      answer: writingAnswerSchema()
    })
    const read = readWriting(answer, new Map([...asked].map(([ref, { item }]) => [ref, item])), summary !== undefined)
    for (const [id, writing] of read.items) {
      written.items.set(id, merged(written.items.get(id), writing))
    }
    const gaps = emojiGaps(answer, refs)
    for (const ref of refs) {
      const gap = gaps.get(ref)
      if (gap === undefined) {
        written.gaps.delete(ref)
      } else {
        written.gaps.set(ref, gap)
      }
    }
    return read.summary
  }

  /** A request after the first: when it gives no usable answer, its items keep what they have. */
  private async askFurther(runId: string, part: readonly Entry[], written: Written): Promise<void> {
    try {
      await this.ask(part, undefined, written)
    } catch (error) {
      if (!(error instanceof LanguageModelFailed)) {
        throw error
      }
      for (const [ref] of part) {
        written.gaps.set(ref, written.gaps.get(ref) ?? EmojiGap.RequestFailed)
      }
      this.log.warn({ runId, items: part.length, err: error }, 'a request of the writing of a post failed')
    }
  }

  /** Asks once more for the items without an emoji, and logs what the post got. */
  private async completeEmoji(runId: string, listed: readonly Entry[], written: Written): Promise<void> {
    const first = countsOf(written.gaps)
    const missing = listed.filter(([ref]) => written.gaps.has(ref))
    for (const part of partsOf(missing)) {
      await this.askFurther(runId, part, written)
    }
    this.log.info(
      {
        runId,
        items: listed.length,
        withEmoji: listed.length - written.gaps.size,
        askedAgain: missing.length,
        missingAtFirst: first,
        missing: countsOf(written.gaps)
      },
      'the emoji of a post were written'
    )
  }
}

/** The listed items in the order the post shows them, each by the reference the requests name it with. */
function listedOf(digest: Digest): Entry[] {
  const listed = digest.sections.flatMap((section) =>
    [...section.items, ...section.parts.flatMap((part) => part.items)].map((item) => ({
      item,
      topic: section.topic.name,
      title: item.title
    }))
  )
  return listed.map((entry, index) => [`i${String(index + 1)}`, entry])
}

function partsOf(entries: readonly Entry[]): Entry[][] {
  return Array.from({ length: Math.ceil(entries.length / WRITING_PART_SIZE) }, (_none, index) =>
    entries.slice(index * WRITING_PART_SIZE, (index + 1) * WRITING_PART_SIZE)
  )
}

/** An item's writing after another answer: what it had stays, and the answer fills what it lacked. */
function merged(known: ItemWriting | undefined, written: ItemWriting): ItemWriting {
  if (known === undefined) {
    return written
  }
  const emoji = known.emoji ?? written.emoji
  const highlights = known.highlights.length > 0 ? known.highlights : written.highlights
  return emoji === undefined ? { highlights } : { emoji, highlights }
}

function countsOf(gaps: ReadonlyMap<string, EmojiGap>): Record<EmojiGap, number> {
  const count = (reason: EmojiGap): number => [...gaps.values()].filter((gap) => gap === reason).length
  return {
    [EmojiGap.LeftOut]: count(EmojiGap.LeftOut),
    [EmojiGap.NoEmoji]: count(EmojiGap.NoEmoji),
    [EmojiGap.NotOneEmoji]: count(EmojiGap.NotOneEmoji),
    [EmojiGap.RequestFailed]: count(EmojiGap.RequestFailed)
  }
}
