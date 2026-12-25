import type { SnapshotFollower } from '../../src/bot-versions/index.js'

/** A follower that asks nothing of the bots library: for the tests of the code that asks one after an automatic change (I-203). */
export const noFollower: SnapshotFollower = { follow: () => Promise.resolve() }
