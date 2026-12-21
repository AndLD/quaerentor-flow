import type { TestPostState } from '@quaerentor/contracts'

/** The sending of a test run's post to the private chat. */
export interface TestPostRecord {
  readonly state: TestPostState
  readonly at: Date
}

export interface TestPostRepository {
  sendOf(runId: string): Promise<TestPostRecord | null>
  /**
   * Takes the sending of a run's post, once: not while it is being sent, nor after it was sent to the chat joined at `chatJoinedAt`; a sending
   * that started before `staleBefore` broke off, and is taken again.
   */
  claimSend(runId: string, at: Date, chatJoinedAt: Date, staleBefore: Date): Promise<boolean>
  finishSend(runId: string, state: TestPostState, at: Date): Promise<void>
}

export interface TestModeRepository {
  /** Whether the user says they live outside the refused countries; null while they have not said. */
  residenceOf(userId: string): Promise<boolean | null>
  saveResidence(userId: string, outside: boolean, at: Date): Promise<void>
  /** Whether the user waits to be told that a test is possible. */
  isWaiting(userId: string): Promise<boolean>
}
