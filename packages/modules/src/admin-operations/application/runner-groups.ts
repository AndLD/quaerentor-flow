import {
  type AdminRunners,
  RUNNER_BOTS_PAGE_SIZE,
  type RunnerBots,
  type RunnerBotsRequest,
  type RunnerGroupSummary,
  runsQueue,
  stageQueue
} from '@quaerentor/contracts'
import { DEFAULT_RUNNER_GROUP, type JobQueue, type QueueDefinition, RUN_STAGES } from '@quaerentor/kernel'
import type { Bots } from '../../bots/index.js'
import type { RunnerStore } from './runner-store.js'

/** The token of `RunnerGroups` among the providers. */
export const RUNNER_GROUPS = Symbol('RunnerGroups')

/** The queues of a runner group that its page shows: the starts of its runs and each stage. */
const queuesOfGroup = (group: string): QueueDefinition<unknown>[] => [
  runsQueue(group),
  ...RUN_STAGES.map((stage) => stageQueue(stage, group))
]

/**
 * The runner groups of the admin area (task 13.12): which runner group takes which bots, whether a runner is taking its runs, and what its
 * queues hold; and the move of a bot to another group, which only an admin makes (record 0002).
 */
export class RunnerGroups {
  constructor(
    private readonly store: RunnerStore,
    private readonly queue: JobQueue,
    private readonly bots: Bots
  ) {}

  /** Every group a bot is in and the default one, which a runner serves even where no bot is in it. */
  async read(): Promise<AdminRunners> {
    const [groups, reachable] = await Promise.all([this.store.groups(), this.queue.isReachable()])
    const known = new Map(groups.map((counts) => [counts.group, counts]))
    const names = [...new Set([DEFAULT_RUNNER_GROUP, ...known.keys()])].sort((a, b) => a.localeCompare(b))
    // A queue's server that does not answer would keep every request to it waiting: it is not asked for anything more
    const summaries = await Promise.all(
      names.map(async (group): Promise<RunnerGroupSummary> => {
        const queues = reachable ? await this.figuresOf(group) : []
        return {
          group,
          up: queues.some(({ name, runners }) => name === runsQueue(group).name && runners > 0),
          bots: { active: known.get(group)?.active ?? 0, paused: known.get(group)?.paused ?? 0 },
          queues
        }
      })
    )
    return { reachable, groups: summaries }
  }

  /** A page of the bots of a group; `withOwners` is false for an admin who may not see the users. */
  async botsOf(group: string, { after }: RunnerBotsRequest, withOwners: boolean): Promise<RunnerBots> {
    const found = await this.store.botsOf(
      group,
      after === undefined ? null : { createdAt: new Date(after.createdAt), id: after.id },
      RUNNER_BOTS_PAGE_SIZE + 1
    )
    const page = found.slice(0, RUNNER_BOTS_PAGE_SIZE)
    const last = page.at(-1)
    return {
      bots: page.map(({ id, name, state, ownerId, ownerEmail }) => ({
        id,
        name,
        state,
        owner: withOwners ? { id: ownerId, email: ownerEmail } : null
      })),
      next: found.length > page.length && last ? { createdAt: last.createdAt.toISOString(), id: last.id } : null
    }
  }

  /** Moves a bot to a group; nothing when there is no such bot. */
  async move(botId: string, group: string): Promise<{ group: string; before: string } | null> {
    const moved = await this.bots.moveToGroup(botId, group)
    return moved.ok ? { group, before: moved.value.before } : null
  }

  private figuresOf(group: string): Promise<RunnerGroupSummary['queues']> {
    return Promise.all(
      queuesOfGroup(group).map(async (definition) => {
        const { waiting, active, delayed, failed, consumers } = await this.queue.counts(definition)
        return { name: definition.name, waiting, active, delayed, failed, runners: consumers }
      })
    )
  }
}
