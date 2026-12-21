/** Who a notice to every user reaches: the active accounts, a page of their ids at a time. */
export interface NoticeAudience {
  count(): Promise<number>
  /** Up to `limit` ids of the active accounts in the order of their ids, those after `after` when it is given. */
  idsAfter(after: string | undefined, limit: number): Promise<readonly string[]>
}
