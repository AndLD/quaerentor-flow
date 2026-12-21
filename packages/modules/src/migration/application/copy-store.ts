/** What the copy reads of the service's store beside the rows of the move. */
export interface CopyStore {
  /** The users who hold the built-in role: the owner of the service. */
  superAdmins(): Promise<readonly string[]>
  userExists(userId: string): Promise<boolean>
  /** Where a bot of the service posts and the hint of its token there; none for a bot that is not there. */
  destinationOf(botId: string): Promise<{ readonly channel: string; readonly tokenHint: string | null } | null>
  /** The hint of each key that the account holds, by provider: the last characters, never the key. */
  apiKeyHints(userId: string): Promise<ReadonlyMap<string, string>>
}
