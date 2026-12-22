import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type { WrittenPost, WrittenPostRepository } from '../application/written-post.js'
import type { PostMedia } from '../domain/post-template.js'
import type { PostBlock } from '@quaerentor/kernel'

const json = (value: unknown): Prisma.InputJsonValue => value as Prisma.InputJsonValue

export class PrismaWrittenPostRepository implements WrittenPostRepository {
  constructor(private readonly database: Database) {}

  async save(post: WrittenPost): Promise<void> {
    const { runId, destinationId, botId, blocks, media, generatedText, createdAt } = post
    const fields = {
      botId,
      blocks: json(blocks),
      media: media === undefined ? undefined : json(media),
      generatedText,
      createdAt
    }
    await this.database.writtenPost.upsert({
      where: { runId_destinationId: { runId, destinationId } },
      create: { runId, destinationId, ...fields },
      update: fields
    })
  }

  async replace(runId: string, posts: readonly WrittenPost[]): Promise<void> {
    await this.database.$transaction([
      this.database.writtenPost.deleteMany({ where: { runId } }),
      this.database.writtenPost.createMany({
        data: posts.map(({ destinationId, botId, blocks, media, generatedText, createdAt }) => ({
          runId,
          destinationId,
          botId,
          blocks: json(blocks),
          media: media === undefined ? undefined : json(media),
          generatedText,
          createdAt
        }))
      })
    ])
  }

  async editBlocks(runId: string, destinationId: string, blocks: readonly PostBlock[]): Promise<void> {
    await this.database.writtenPost.updateMany({ where: { runId, destinationId }, data: { blocks: json(blocks) } })
  }

  async ofRun(runId: string): Promise<WrittenPost[]> {
    const rows = await this.database.writtenPost.findMany({ where: { runId }, orderBy: { destinationId: 'asc' } })
    return rows.map((row) => ({
      runId: row.runId,
      destinationId: row.destinationId,
      botId: row.botId,
      blocks: row.blocks as unknown as PostBlock[],
      ...(row.media !== null && { media: row.media as unknown as PostMedia }),
      ...(row.generatedText !== null && { generatedText: row.generatedText }),
      ...(row.deletedAt !== null && { deletedAt: row.deletedAt }),
      createdAt: row.createdAt
    }))
  }

  async lastGeneratedTexts(botId: string, destinationId: string, count: number): Promise<string[]> {
    const rows = await this.database.writtenPost.findMany({
      where: { botId, destinationId, generatedText: { not: null } },
      orderBy: { createdAt: 'desc' },
      take: count,
      select: { generatedText: true }
    })
    return rows.map((row) => String(row.generatedText))
  }
}
