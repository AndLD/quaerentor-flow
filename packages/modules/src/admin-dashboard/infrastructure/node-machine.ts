import { statfs } from 'node:fs/promises'
import { freemem, totalmem } from 'node:os'
import type { Machine } from '../application/machine.js'

/** What the system tells of the whole server's memory: in a container too, where the process has a limit of its own. */
export interface SystemMemory {
  total(): number
  available(): number
}

const SERVER_MEMORY: SystemMemory = { total: totalmem, available: freemem }

/** The server's memory and disk as the process's own system tells them. */
export class NodeMachine implements Machine {
  constructor(private readonly system: SystemMemory = SERVER_MEMORY) {}

  /**
   * Both numbers are of the server (I-99). `process.availableMemory()` is not used: it is bounded by the container's limit, so beside the
   * server's total it showed a nearly full memory.
   */
  memory(): Promise<{ used: number; limit: number }> {
    const limit = this.system.total()
    return Promise.resolve({ used: Math.max(0, limit - this.system.available()), limit })
  }

  async disk(): Promise<{ used: number; limit: number }> {
    const { blocks, bavail, bsize } = await statfs('/')
    return { used: (blocks - bavail) * bsize, limit: blocks * bsize }
  }
}
