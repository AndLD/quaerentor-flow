/** Whom an email goes to: the address is read when it is sent, and is in no job and no log. */
export interface EmailRecipient {
  readonly email: string
  readonly language: string
}

export interface EmailRecipients {
  find(userId: string): Promise<EmailRecipient | null>
}
