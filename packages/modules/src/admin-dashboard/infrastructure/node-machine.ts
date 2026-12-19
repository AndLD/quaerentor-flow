import { statfs } from 'node:fs/promises'
import { totalmem } from 'node:os'
import type { Machine } from '../application/machine.js'

/** The server's memory and disk as the process's own system tells them. */
export class NodeMachine implements Machine {
  memory(): Promise<{ used: number; limit: number }> {
    const limit = totalmem()
    return Promise.resolve({ used: Math.max(0, limit - process.availableMemory()), limit })
  }

  async disk(): Promise<{ used: number; limit: number }> {
    const { blocks, bavail, bsize } = await statfs('/')
    return { used: (blocks - bavail) * bsize, limit: blocks * bsize }
  }
}
