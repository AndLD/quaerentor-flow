import type { ReviewBlock } from '@quaerentor/contracts'

// What the editor of a post that waits for review holds while its user types: the blocks of each channel's post, and what is sent to the API of them.

/** The blocks of each channel's post, by the id of its destination. */
export type ReviewDrafts = Readonly<Record<string, readonly ReviewBlock[]>>

/** The tags of Telegram's HTML that the editor puts around a selected text. */
export const REVIEW_TAG = { Bold: 'b', Italic: 'i', Underline: 'u', Spoiler: 'tg-spoiler', Code: 'code' } as const
export type ReviewTag = (typeof REVIEW_TAG)[keyof typeof REVIEW_TAG]

/** Whether the user changed anything of the posts. */
export const changedDrafts = (initial: ReviewDrafts, drafts: ReviewDrafts): boolean =>
  JSON.stringify(initial) !== JSON.stringify(drafts)

/** The edits to send: the posts that differ from what was written, as the API takes them. */
export function editsOf(
  initial: ReviewDrafts,
  drafts: ReviewDrafts
): { destinationId: string; blocks: ReviewBlock[] }[] {
  return Object.entries(drafts).flatMap(([destinationId, blocks]) =>
    JSON.stringify(initial[destinationId]) === JSON.stringify(blocks) ? [] : [{ destinationId, blocks: [...blocks] }]
  )
}

/** The text with a selection wrapped in a tag; with none selected, the tag around nothing, which the user fills. */
export function wrapped(
  text: string,
  from: number,
  to: number,
  open: string,
  close: string
): { text: string; caret: number } {
  return {
    text: `${text.slice(0, from)}${open}${text.slice(from, to)}${close}${text.slice(to)}`,
    caret: to + open.length + (from === to ? 0 : close.length)
  }
}

/** A block with one of its lines set. */
export function withLine(block: ReviewBlock, index: number, text: string): ReviewBlock {
  return { ...block, lines: block.lines.map((line, at) => (at === index ? text : line)) }
}

/** A block with a line taken out, or one added after `index` (a new line at the end where the block has none). */
export function withoutLine(block: ReviewBlock, index: number): ReviewBlock {
  return { ...block, lines: block.lines.filter((_line, at) => at !== index) }
}
export function withLineAfter(block: ReviewBlock, index: number): ReviewBlock {
  return { ...block, lines: [...block.lines.slice(0, index + 1), '', ...block.lines.slice(index + 1)] }
}
