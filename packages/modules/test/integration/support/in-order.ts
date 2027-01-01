import { holdBot } from '../../../src/bot-versions/index.js'
import type { Database } from '../../../src/database/index.js'

/** How many transactions wait for a row lock of this database now. */
async function waiting(database: Database): Promise<number> {
  const [row] = await database.$queryRaw<{ count: number }[]>`
    select count(*)::int as count from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`
  return row?.count ?? 0
}

/**
 * Starts the operations in this order while another transaction holds the bot's row, and lets them go once all of them wait for it: they take the row one
 * after the other, in the order given, as two changes made at the same moment do in some order (I-207).
 *
 * The order holds for the first and the second; a third that waits behind a change of the row (every version is one) is let go with the second by the
 * database, which wakes both and lets the machine run them, so that two of three may swap now and then under load (I-250). Read the order from what the
 * operations wrote when three are started.
 */
export async function inOrder<T extends readonly (() => Promise<unknown>)[]>(
  database: Database,
  botId: string,
  ...operations: T
): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  let release = (): void => undefined
  let locked = (): void => undefined
  const gate = new Promise<void>((resolve) => (release = resolve))
  const holding = new Promise<void>((resolve) => (locked = resolve))
  const blocker = database.$transaction(
    async (transaction) => {
      await holdBot(transaction, botId)
      locked()
      await gate
    },
    { timeout: 30_000, maxWait: 30_000 }
  )
  await holding
  const running: Promise<unknown>[] = []
  try {
    for (const operation of operations) {
      running.push(operation())
      const until = Date.now() + 15_000
      while ((await waiting(database)) < running.length) {
        if (Date.now() > until) throw new Error('an operation does not wait for the bot')
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
    }
  } finally {
    release()
    await blocker
  }
  return (await Promise.all(running)) as { [K in keyof T]: Awaited<ReturnType<T[K]>> }
}
