/** Why a bot has no readers, or that it may. */
export const READER_VERDICT = {
  Allowed: 'allowed',
  /** Its owner is not an admin with the permission for readers (record 0005): its readers get nothing until they are back */
  NoPermission: 'no-permission',
  /** An admin put its owner on the service's keys: the posts go to the owner's own chat alone */
  ServiceKeys: 'service-keys'
} as const
export type ReaderVerdict = (typeof READER_VERDICT)[keyof typeof READER_VERDICT]

/**
 * Who may have readers, in one place, asked by the API and by the runner (phase 27): the owner of the bot holds `readers.manage`, and the key
 * a run spends is the owner's own. A guest of the bot counts for nothing: the owner is the one asked.
 */
export class ReaderRule {
  constructor(
    private readonly holdsPermission: (ownerId: string) => Promise<boolean>,
    private readonly onServiceKeys: (ownerId: string) => Promise<boolean>
  ) {}

  async verdictOf(ownerId: string): Promise<ReaderVerdict> {
    if (!(await this.holdsPermission(ownerId))) return READER_VERDICT.NoPermission
    return (await this.onServiceKeys(ownerId)) ? READER_VERDICT.ServiceKeys : READER_VERDICT.Allowed
  }

  async allows(ownerId: string): Promise<boolean> {
    return (await this.verdictOf(ownerId)) === READER_VERDICT.Allowed
  }
}
