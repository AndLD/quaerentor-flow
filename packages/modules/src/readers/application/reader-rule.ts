/** The token of `ReaderRule` among the providers. */
export const READER_RULE = Symbol('ReaderRule')

/** Why a bot has no readers, or that it may. */
export const READER_VERDICT = {
  Allowed: 'allowed',
  /** Its owner is not an admin with the permission for readers (record 0005): its readers get nothing until they are back */
  NoPermission: 'no-permission'
} as const
export type ReaderVerdict = (typeof READER_VERDICT)[keyof typeof READER_VERDICT]

/**
 * Who may have readers, in one place, asked by the API and by the runner (phase 27): the owner of the bot holds `readers.manage`. Which key a post
 * was made on does not matter to its readers (the owner, 2026-12-29). A guest of the bot counts for nothing: the owner is the one asked.
 */
export class ReaderRule {
  constructor(private readonly holdsPermission: (ownerId: string) => Promise<boolean>) {}

  async verdictOf(ownerId: string): Promise<ReaderVerdict> {
    return (await this.holdsPermission(ownerId)) ? READER_VERDICT.Allowed : READER_VERDICT.NoPermission
  }

  async allows(ownerId: string): Promise<boolean> {
    return (await this.verdictOf(ownerId)) === READER_VERDICT.Allowed
  }
}
