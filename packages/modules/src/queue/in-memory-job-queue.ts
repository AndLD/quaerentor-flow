import {
  currentContext,
  describeError,
  failureKindOf,
  ownFaultOf,
  PassingFailure,
  runInContext,
  type DeadLetter,
  type DeadLetterSeen,
  type Delivery,
  type JobQueue,
  type LogContext,
  type QueueCounts,
  type QueueDefinition,
  type QueueMemory,
  type QueueStop,
  type SendOptions
} from '@quaerentor/kernel'

interface Waiting {
  readonly id: string
  readonly payload: unknown
  readonly attempts: number
  readonly context: LogContext
}

interface State {
  /** The queue's name, which the watch of the dead letters tells. */
  readonly name: string
  readonly ids: Set<string>
  /** The ids of the jobs that a handler works now. */
  readonly active: Set<string>
  readonly waiting: Waiting[]
  readonly dead: DeadLetter[]
  /** The jobs that failed for good, to put back. */
  readonly failed: Map<string, Waiting>
  readonly schedules: Set<string>
  handle?: (job: Waiting, attempt: number) => Promise<void>
}

/** The `JobQueue` of the unit tests of the modules: nothing waits, a test runs the sent jobs with `runPending()`. */
export class InMemoryJobQueue implements JobQueue {
  private readonly states = new Map<string, State>()
  private deadLettered: (letter: DeadLetterSeen) => void = () => undefined

  send<Payload>(queue: QueueDefinition<Payload>, payload: Payload, { id, retry }: SendOptions): Promise<void> {
    const state = this.state(queue.name)
    if (!state.ids.has(id)) {
      state.ids.add(id)
      state.waiting.push({ id, payload, attempts: retry?.attempts ?? 1, context: currentContext() })
    }
    return Promise.resolve()
  }

  /** The unit tests only need to know which repeated jobs exist: nothing here runs them. */
  schedule(queue: QueueDefinition<unknown>, id: string): Promise<void> {
    this.state(queue.name).schedules.add(id)
    return Promise.resolve()
  }

  unschedule(queue: QueueDefinition<unknown>, id: string): Promise<void> {
    this.state(queue.name).schedules.delete(id)
    return Promise.resolve()
  }

  scheduleIds(queue: QueueDefinition<unknown>): Promise<string[]> {
    return Promise.resolve([...this.state(queue.name).schedules])
  }

  consume<Payload>(
    queue: QueueDefinition<Payload>,
    handle: (delivery: Delivery<Payload>) => Promise<void>
  ): Promise<void> {
    this.state(queue.name).handle = (job, attempt) =>
      runInContext({ correlationId: job.id, ...job.context }, () =>
        handle({ id: job.id, payload: queue.parse(job.payload), attempt })
      )
    return Promise.resolve()
  }

  holds(queue: QueueDefinition<unknown>, id: string): Promise<boolean> {
    const { waiting, active } = this.state(queue.name)
    return Promise.resolve(active.has(id) || waiting.some((job) => job.id === id))
  }

  deadLetters(queue: QueueDefinition<unknown>, limit?: number): Promise<DeadLetter[]> {
    return Promise.resolve([...this.state(queue.name).dead].reverse().slice(0, limit))
  }

  counts(queue: QueueDefinition<unknown>): Promise<QueueCounts> {
    const { waiting, dead, handle } = this.state(queue.name)
    return Promise.resolve({
      waiting: waiting.length,
      active: 0,
      delayed: 0,
      failed: dead.length,
      consumers: handle ? 1 : 0
    })
  }

  async retryDeadLetter(queue: QueueDefinition<unknown>, id: string): Promise<boolean> {
    const job = this.state(queue.name).failed.get(id)
    const found = await this.dropDeadLetter(queue, id)
    if (job) {
      this.state(queue.name).ids.add(id)
      this.state(queue.name).waiting.push(job)
    }
    return found
  }

  dropDeadLetter(queue: QueueDefinition<unknown>, id: string): Promise<boolean> {
    const { dead, failed, ids } = this.state(queue.name)
    const at = dead.findIndex((letter) => letter.id === id)
    if (at >= 0) {
      dead.splice(at, 1)
      ids.delete(id)
    }
    failed.delete(id)
    return Promise.resolve(at >= 0)
  }

  memory(): Promise<QueueMemory> {
    return Promise.resolve({ used: 0, limit: null })
  }

  watchDeadLetters(listener: (letter: DeadLetterSeen) => void): void {
    this.deadLettered = listener
  }

  /** Runs every sent job of the consumed queues, with its retries, and those that the handlers send meanwhile. */
  async runPending(): Promise<void> {
    for (;;) {
      const state = [...this.states.values()].find((candidate) => candidate.handle && candidate.waiting.length > 0)
      const job = state?.waiting.shift()
      if (!state?.handle || !job) return
      state.active.add(job.id)
      await this.run(state, job, state.handle)
      state.active.delete(job.id)
    }
  }

  isReachable(): Promise<boolean> {
    return Promise.resolve(true)
  }

  stop(): Promise<QueueStop> {
    return Promise.resolve({ givenBack: 0, held: 0 })
  }

  close(): Promise<void> {
    this.states.clear()
    return Promise.resolve()
  }

  private async run(
    state: State,
    job: Waiting,
    handle: (job: Waiting, attempt: number) => Promise<void>
  ): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await handle(job, attempt)
        return
      } catch (error) {
        if (!(error instanceof PassingFailure) || attempt >= job.attempts) {
          const reason = describeError(error)
          state.dead.push({ id: job.id, payload: job.payload, reason, failedAt: new Date() })
          state.failed.set(job.id, job)
          this.tellDeadLetter(state.name, error)
          return
        }
      }
    }
  }

  /** Tells the watcher of a dead letter; what it throws stays with it. */
  private tellDeadLetter(queue: string, error: unknown): void {
    if (ownFaultOf(error) !== undefined) return
    try {
      this.deadLettered({ queue, kind: failureKindOf(error), at: new Date() })
    } catch {
      // The watcher's failure fails nothing of the queue
    }
  }

  private state(name: string): State {
    const existing = this.states.get(name)
    if (existing) return existing
    const state: State = {
      name,
      ids: new Set(),
      active: new Set(),
      waiting: [],
      dead: [],
      failed: new Map(),
      schedules: new Set()
    }
    this.states.set(name, state)
    return state
  }
}
