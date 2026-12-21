import type { FixedItemSources } from '../../../../src/writing/application/fixed-item-sources.js'

/** The sources of the fixed items of a bot that has none: any call is a mistake of the test. */
export const NO_FIXED_ITEM_SOURCES: FixedItemSources = {
  requests: {
    fetch: () => Promise.reject(new Error('no data request is expected')),
    textAt: () => undefined
  },
  headers: { headerOf: () => Promise.reject(new Error('no secret header is expected')) },
  searchOf: () => Promise.reject(new Error('no search of a fixed item is expected'))
}
