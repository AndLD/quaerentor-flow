import type { BotImages } from '../../src/bot-images/index.js'

/** The pictures of the bots' profiles where a test of the bots has none to delete. */
export const NO_IMAGES: Pick<BotImages, 'discardOf'> = { discardOf: () => Promise.resolve() }
