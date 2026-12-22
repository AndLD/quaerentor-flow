import type { Database } from '../../database/index.js'
import { RunSamples } from '../application/run-samples.js'
import { PrismaRunPostSource } from './prisma-run-post-source.js'

/** The samples of the landing page as the server's command line makes them, on the store alone. */
export function createRunSamples(database: Database): RunSamples {
  return new RunSamples(new PrismaRunPostSource(database))
}
