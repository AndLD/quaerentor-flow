import type { BotConfiguration } from '@quaerentor/contracts'
import { TOPIC_EXAMPLES } from '@/lib/guide/steps'

type Example = (typeof TOPIC_EXAMPLES)[number]

/** The words, in both languages, that a bot's topics share with an example of a topic; the first example where none do. */
const WORDS: Readonly<Record<Example, readonly string[]>> = {
  technology: ['tech', 'ai', 'artificial', 'software', 'техн', 'штучн', 'інтелект'],
  space: ['space', 'rocket', 'astronom', 'космос', 'ракет', 'астроном'],
  energy: ['energy', 'solar', 'wind', 'power', 'енерг', 'сонячн'],
  cars: ['car', 'vehicle', 'auto', 'авто', 'машин', 'електромоб']
}

/** The example nearest to a bot's topics, whose sample post is shown where no test run can be made. */
export function nearestExample({ topics, include }: Pick<BotConfiguration, 'topics' | 'include'>): Example {
  const words = [...topics.map(({ name }) => name), ...include.map((query) => JSON.stringify(query))]
    .join(' ')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
  const score = (example: Example): number =>
    words.filter((word) => WORDS[example].some((stem) => word.startsWith(stem))).length
  return TOPIC_EXAMPLES.reduce((best, example) => (score(example) > score(best) ? example : best), TOPIC_EXAMPLES[0])
}
