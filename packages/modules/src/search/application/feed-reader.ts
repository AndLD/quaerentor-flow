/** A feed that gave no text, and why. */
export class FeedUnread extends Error {
  constructor(
    readonly reason: string,
    options?: ErrorOptions
  ) {
    super(reason, options)
    this.name = 'FeedUnread'
  }
}

/** Reads the text of a feed at its address. Throws `FeedUnread`. */
export interface FeedReader {
  read(address: string): Promise<string>
}
