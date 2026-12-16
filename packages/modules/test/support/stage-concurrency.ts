import { STAGE, type StageConcurrency } from '@quaerentor/kernel'

/** One job of each stage at a time: what the unit tests of the consumers need. */
export const ONE_JOB_A_STAGE: StageConcurrency = {
  [STAGE.Runs]: 1,
  [STAGE.Search]: 1,
  [STAGE.Writing]: 1,
  [STAGE.Publishing]: 1
}
