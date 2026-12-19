import type { Collection, Db } from 'mongodb'

import type { StatisticsReader } from '../../application/ports/statistics-reader'
import { channelKey } from '../../domain/channel'
import type { Post } from '../../domain/post'
import { PostState } from '../../domain/post-state'
import { RunTrigger } from '../../domain/run-trigger'
import type { SearchRun } from '../../domain/search-run'
import type { ChannelPostCounts, PeriodCounts, PostSummary, RunSummary } from '../../domain/statistics'
import { CollectionName } from './collection-name'
import { storeCall } from './store-call'

/** The read models of the statistics over the runs and the posts in MongoDB (task 5.4); every period counts from its start, inclusive. */
export class MongoStatisticsReader implements StatisticsReader {
  private readonly runs: Collection<SearchRun>
  private readonly posts: Collection<Post>

  constructor(db: Db) {
    this.runs = db.collection<SearchRun>(CollectionName.SearchRuns)
    this.posts = db.collection<Post>(CollectionName.Posts)
  }

  /** Creates the indexes the lists need; safe to call at every start. */
  async ensureIndexes(): Promise<void> {
    await storeCall('create the indexes of the statistics', async () => {
      await this.runs.createIndexes([{ key: { startedAt: -1 }, name: 'started_at' }])
      await this.posts.createIndexes([{ key: { composedAt: -1 }, name: 'composed_at' }])
    })
  }

  async countsSince(since: Date): Promise<PeriodCounts> {
    return storeCall('count the statistics', async () => {
      const [found, items, published, rejected, deleted] = await Promise.all([
        this.runs
          .aggregate<{ found: number }>([
            { $match: { startedAt: { $gte: since } } },
            { $group: { _id: null, found: { $sum: '$counts.found' } } }
          ])
          .toArray(),
        this.posts
          .aggregate<{ listed: number; skipped: number }>([
            { $match: { composedAt: { $gte: since } } },
            {
              $group: {
                _id: null,
                listed: { $sum: { $size: '$listedItemIds' } },
                skipped: { $sum: { $size: '$skippedItemIds' } }
              }
            }
          ])
          .toArray(),
        this.posts.countDocuments({ publishedAt: { $gte: since } }),
        this.posts.countDocuments({ rejectedAt: { $gte: since } }),
        this.posts.countDocuments({ deletedAt: { $gte: since } })
      ])
      return {
        found: found[0]?.found ?? 0,
        listed: items[0]?.listed ?? 0,
        skipped: items[0]?.skipped ?? 0,
        published,
        rejected,
        deleted
      }
    })
  }

  async lastRuns(limit: number): Promise<readonly RunSummary[]> {
    return storeCall('read the last search runs', async () => {
      const runs = await this.runs.find({}, { sort: { startedAt: -1, _id: -1 }, limit }).toArray()
      const posts = await this.posts
        .find({ runId: { $in: runs.map((run) => run.id) } }, { projection: { id: 1, runId: 1 } })
        .toArray()
      const postOfRun = new Map(posts.map((post) => [post.runId, post.id]))
      return runs.map((run): RunSummary => ({
        id: run.id,
        startedAt: run.startedAt,
        timeWindow: run.timeWindow,
        manual: run.trigger === RunTrigger.Manual,
        outcome: run.outcome,
        found: run.outcome === undefined ? 0 : run.counts.found,
        taken: run.outcome === undefined ? 0 : run.counts.taken,
        postId: postOfRun.get(run.id),
        error: run.outcome === 'failed' ? run.error : undefined
      }))
    })
  }

  async channelPosts(): Promise<readonly ChannelPostCounts[]> {
    return storeCall('count the posts of each channel', async () => {
      const onNetwork = { network: '$messages.channel.network', address: '$messages.channel.address' }
      const published = { state: { $in: [PostState.Published, PostState.Deleted] } }
      const [reached, missed] = await Promise.all([
        this.posts
          .aggregate([
            { $match: published },
            { $unwind: '$messages' },
            {
              $group: {
                _id: onNetwork,
                published: { $sum: 1 },
                deleted: { $sum: { $cond: [{ $eq: ['$state', PostState.Deleted] }, 1, 0] } }
              }
            }
          ])
          .toArray(),
        this.posts
          .aggregate([
            { $match: published },
            { $unwind: '$missed' },
            {
              $group: {
                _id: { network: '$missed.channel.network', address: '$missed.channel.address' },
                missed: { $sum: 1 }
              }
            }
          ])
          .toArray()
      ])
      const byChannel = new Map<string, ChannelPostCounts>()
      const entry = (channel: ChannelPostCounts['channel']): ChannelPostCounts =>
        byChannel.get(channelKey(channel)) ?? { channel, published: 0, deleted: 0, missed: 0 }
      for (const row of reached) {
        const channel = row['_id'] as ChannelPostCounts['channel']
        byChannel.set(channelKey(channel), {
          ...entry(channel),
          published: row['published'] as number,
          deleted: row['deleted'] as number
        })
      }
      for (const row of missed) {
        const channel = row['_id'] as ChannelPostCounts['channel']
        byChannel.set(channelKey(channel), { ...entry(channel), missed: row['missed'] as number })
      }
      return [...byChannel.values()].sort((a, b) => channelKey(a.channel).localeCompare(channelKey(b.channel)))
    })
  }

  async recentPosts(limit: number): Promise<readonly PostSummary[]> {
    return storeCall('read the recent posts', async () => {
      const posts = await this.posts.find({}, { sort: { composedAt: -1, _id: -1 }, limit }).toArray()
      return posts.map((post) => ({
        id: post.id,
        composedAt: post.composedAt,
        itemCount: post.listedItemIds.length,
        state: post.state
      }))
    })
  }
}
