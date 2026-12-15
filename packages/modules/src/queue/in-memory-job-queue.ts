import {
  currentContext,
  PassingFailure,
  runInContext,
  type DeadLetter,
  type Delivery,
  type JobQueue,
  type LogContext,
  type QueueDefinition,
  type SendOptions
} from '@quaerentor/kernel'

interface Waiting {
  readonly id: string
  readonly payload: unknown
  readonly attempts: number
  readonly context: LogContext
}

interface State {
  readonly ids: Set<string>
  readonly waiting: Waiting[]
  readonly dead: DeadLetter[]
  readonly schedules: Set<string>
  handle?: (job: Waiting, attempt: number) => Promise<void>
}

/** The `JobQueue` of the unit tests of the modules: nothing waits, a test runs the sent jobs with `runPending()`. */
export class InMemoryJobQueue implements JobQueue {
  private readonly states = new Map<string, State>()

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

  deadLetters(queue: QueueDefinition<unknown>): Promise<DeadLetter[]> {
    return Promise.resolve([...this.state(queue.name).dead])
  }

  /** Runs every sent job of the consumed queues, with its retries, and those that the handlers send meanwhile. */
  async runPending(): Promise<void> {
    for (;;) {
      const state = [...this.states.values()].find((candidate) => candidate.handle && candidate.waiting.length > 0)
      const job = state?.waiting.shift()
      if (!state?.handle || !job) return
      await this.run(state, job, state.handle)
    }
  }

  isReachable(): Promise<boolean> {
    return Promise.resolve(true)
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
          const reason = error instanceof Error ? error.message : String(error)
          state.dead.push({ id: job.id, payload: job.payload, reason })
          return
        }
      }
    }
  }

  private state(name: string): State {
    const existing = this.states.get(name)
    if (existing) return existing
    const state: State = { ids: new Set(), waiting: [], dead: [], schedules: new Set() }
    this.states.set(name, state)
    return state
  }
}
