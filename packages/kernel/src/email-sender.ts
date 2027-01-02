/** An email of the service: to one person, with the words in their language, and the way to stop a group of them. */
export interface Email {
  readonly to: string
  readonly subject: string
  readonly text: string
  readonly html: string
  /** The address that stops the group the email belongs to; the email carries it as the headers of a one-click unsubscribe (RFC 8058). */
  readonly unsubscribeUrl?: string
}

/** How the service sends an email (record 0007's port): Amazon SES on production once 16.7 sets it, a logging sender before. */
export interface EmailSender {
  /** The provider's name, which the count of the month is kept by: a change of the provider begins a count of its own (I-253). */
  readonly provider: string
  /** False for a sender that only logs: no address is given to any provider, and the pages say that emails are not sent yet. */
  readonly delivers: boolean
  /** The provider's id of the email, which its bounces and complaints name. */
  send(email: Email): Promise<{ readonly messageId: string | null }>
}
