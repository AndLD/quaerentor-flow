/** Whether a feed answers with a feed now. */
export interface FeedProbe {
  answers(address: string): Promise<boolean>
}
