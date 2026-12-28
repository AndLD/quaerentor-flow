import type { BotGifting, ManagerNoticing } from '../../src/bot-access/index.js'

/** The notice to an owner and the note of who gave a secret, for a test that does not look at them. */
export const NO_MANAGER_NOTICES: ManagerNoticing = { told: () => Promise.resolve(), holds: () => Promise.resolve(true) }
export const NO_GIFTS: BotGifting = { given: () => Promise.resolve(), taken: () => Promise.resolve() }
