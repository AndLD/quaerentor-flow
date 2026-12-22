import { DomainRuleViolation, type PostBlock, PostBlockKind } from '@quaerentor/kernel'
import { splitPost } from './split-post.js'
import { telegramHtmlRefusal } from './telegram-html.js'

/** The post a user left of one destination's waiting post, or why it cannot be sent (task 24.1). */
export type ReviewedPost =
  { readonly blocks: readonly PostBlock[]; readonly edited: boolean } | { readonly refused: string }

const sameLines = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((line, index) => line === b[index])

/** Whether two lists of blocks say the same, whatever the order of the keys of a block (a stored one comes back in the store's order). */
const sameBlocks = (a: readonly PostBlock[], b: readonly PostBlock[]): boolean =>
  a.length === b.length &&
  a.every((block, index) => {
    const other = b[index]
    if (other === undefined || block.kind !== other.kind || !sameLines(block.lines, other.lines)) return false
    return block.kind !== PostBlockKind.Quote || (other.kind === PostBlockKind.Quote && block.heading === other.heading)
  })

/** Line breaks that Telegram or a page would show as a break, which a line of a post must not hold. */
const LINE_BREAK = /[\n\r\u0085\u2028\u2029]/

/** Why the lines of a block cannot be sent, or nothing; the quote of a topic's block is the service's own, so its lines hold none. */
function linesRefusal(block: PostBlock): string | undefined {
  const quote = block.kind === PostBlockKind.Lines
  if (block.kind === PostBlockKind.Quote && LINE_BREAK.test(block.heading))
    return 'a line of the post holds a line break'
  for (const line of block.lines) {
    if (LINE_BREAK.test(line)) return 'a line of the post holds a line break'
    const refusal = telegramHtmlRefusal(line, { quote })
    if (refusal !== undefined) return refusal
  }
  return block.kind === PostBlockKind.Quote ? telegramHtmlRefusal(block.heading, { quote: false }) : undefined
}

/** A block with nothing in it: no line, or only blank ones. */
const emptyBlock = (block: PostBlock): boolean => block.lines.every((line) => line.trim() === '')

/**
 * The blocks of a waiting post that its user left: the same blocks of the same kinds, in the same order, with their lines changed, added or
 * taken out (a block left with no line is dropped). Every line is checked as Telegram's HTML that the network reads as the preview showed it,
 * and the post must still split into messages by Telegram's limits and hold at least one. `edited` tells whether the text differs from the
 * run's own. Nothing about the media: a user changes the text only.
 */
export function reviewedPost(original: readonly PostBlock[], submitted: readonly PostBlock[]): ReviewedPost {
  // What the service built goes out as it is: the user left it alone
  if (sameBlocks(original, submitted)) return { blocks: original, edited: false }
  if (submitted.length !== original.length || submitted.some((block, index) => block.kind !== original[index]?.kind)) {
    return { refused: 'the blocks of the post are not the ones it was built with' }
  }
  for (const block of submitted) {
    const refusal = linesRefusal(block)
    if (refusal !== undefined) return { refused: refusal }
  }
  const blocks = submitted.filter((block) => !emptyBlock(block))
  try {
    if (splitPost(blocks).length === 0) return { refused: 'the post has no text' }
  } catch (error) {
    if (error instanceof DomainRuleViolation) return { refused: error.message }
    throw error
  }
  return { blocks, edited: true }
}
