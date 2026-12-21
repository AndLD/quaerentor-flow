import type { DigestOutlet } from '../../../src/publishing/application/digest-delivery.js'

/** The service's bot and a user's chat in memory; with no token, the service has no bot. */
export class FakeDigestOutlet implements DigestOutlet {
  token = ''
  chat: string | null = '777'
  closed = false
  /** What the judgement of the topics comes to: true allows, false refuses, an error cannot judge. */
  topics: boolean | Error = true
  readonly gone: string[] = []

  chatOf(): Promise<string | null> {
    return Promise.resolve(this.chat)
  }

  left(chatId: string): Promise<void> {
    this.gone.push(chatId)
    this.chat = null
    return Promise.resolve()
  }

  topicsAllowed(): Promise<boolean> {
    return this.topics instanceof Error ? Promise.reject(this.topics) : Promise.resolve(this.topics)
  }

  isClosed(): Promise<boolean> {
    return Promise.resolve(this.closed)
  }
}
