/** A stand-in of `socket.io-client` in jsdom, where no server answers: each connection is kept, and a test sends it the server's events. */
export class LiveSocket {
  private readonly handlers = new Map<string, (payload?: unknown) => void>()
  closed = false

  on(event: string, handler: (payload?: unknown) => void): this {
    this.handlers.set(event, handler)
    return this
  }

  close(): void {
    this.closed = true
  }

  /** What the server sends, or what the connection itself tells. */
  receive(event: string, payload?: unknown): void {
    this.handlers.get(event)?.(payload)
  }
}

export const connections: LiveSocket[] = []

export function io(): LiveSocket {
  const socket = new LiveSocket()
  connections.push(socket)
  return socket
}
