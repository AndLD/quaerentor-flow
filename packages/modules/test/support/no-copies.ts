import type { BotCopies } from '../../src/bots/index.js'

/** A copy of a bot that takes nothing of another module: for the tests of the bots' own routes. */
export const NO_COPIES: BotCopies = {
  copy: () => Promise.resolve(),
  withoutPrivate: (_botId, configuration) => Promise.resolve(configuration)
}
