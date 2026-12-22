import type { PostBlock } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { RunPostSource, StoredRunPost } from '../application/run-samples.js'

/** The post of a run in the store, with the language of the bot version that the run took. */
export class PrismaRunPostSource implements RunPostSource {
  constructor(private readonly database: Database) {}

  async postOfRun(runId: string): Promise<StoredRunPost | undefined> {
    const post = await this.database.writtenPost.findFirst({
      where: { runId, deletedAt: null },
      orderBy: { createdAt: 'asc' }
    })
    const run = await this.database.run.findUnique({ where: { id: runId }, select: { botId: true, botVersion: true } })
    if (post === null || run === null) return undefined
    const version = await this.database.botVersion.findUnique({
      where: { botId_version: { botId: run.botId, version: run.botVersion } }
    })
    const configuration = version?.configuration as { language?: unknown } | null | undefined
    return {
      language: typeof configuration?.language === 'string' ? configuration.language : '',
      createdAt: post.createdAt,
      blocks: post.blocks as unknown as readonly PostBlock[],
      ...(post.media === null ? {} : { media: post.media as unknown as NonNullable<StoredRunPost['media']> })
    }
  }
}
