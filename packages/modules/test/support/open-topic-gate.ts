import type { TopicGate } from '../../src/runs/index.js'

/** A topic gate that stops no run, for the tests of the stages that are not about topics. */
export const OPEN_TOPIC_GATE: TopicGate = {
  judge: () => Promise.resolve(null),
  digestAllowed: () => Promise.resolve(true),
  refusedByProvider: () => Promise.resolve()
}
