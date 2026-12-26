/** The drafts of a store where no bot has one. */
export const NO_BOT_DRAFTS: { find: () => Promise<null> } = { find: () => Promise.resolve(null) }
