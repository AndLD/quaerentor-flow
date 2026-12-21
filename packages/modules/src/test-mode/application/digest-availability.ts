/** Whether a user's digest can go out now (task 21.13): the service's Telegram bot answers, the user has a chat with it, and no admin closed it. */
export interface DigestAvailability {
  /** True when the digest cannot go out now, and no run that has no other destination should start. */
  unavailable(userId: string): Promise<boolean>
}
