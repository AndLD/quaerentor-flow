/**
 * Runs the work of one key one after another, in the order it was asked, and the work of different keys at once. It holds in this process
 * only: a runner group has one runner (record 0002).
 */
export class OneAtATime {
  private readonly tails = new Map<string, Promise<void>>()

  run<Value>(key: string, work: () => Promise<Value>): Promise<Value> {
    const result = (this.tails.get(key) ?? Promise.resolve()).then(work)
    const settled = (): void => {
      if (this.tails.get(key) === tail) this.tails.delete(key)
    }
    const tail: Promise<void> = result.then(settled, settled)
    this.tails.set(key, tail)
    return result
  }
}
