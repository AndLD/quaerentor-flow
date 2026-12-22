import type { SetupStep, TestPostState } from '@quaerentor/contracts'

/** The sending of a test run's post to the private chat. */
export interface TestPostRecord {
  readonly state: TestPostState
  readonly at: Date
}

export interface TestPostRepository {
  sendOf(runId: string): Promise<TestPostRecord | null>
  /**
   * Takes the sending of a run's post, once: not while it is being sent, nor after it was sent to the chat joined at `chatJoinedAt`; a sending
   * that last moved before `staleBefore` broke off, and is taken again. Answers how many messages the chat has already got, which are not sent
   * again, or null when the sending is not taken.
   */
  claimSend(runId: string, at: Date, chatJoinedAt: Date, staleBefore: Date): Promise<number | null>
  /** Keeps how many messages of the post the chat has got. */
  sentUpTo(runId: string, messages: number, at: Date): Promise<void>
  finishSend(runId: string, state: TestPostState, at: Date): Promise<void>
  /** Whether an admin closed the test mode for the user, and so what the service's Telegram bot sends for them. */
  isClosed(userId: string): Promise<boolean>
}

export interface TestModeRepository {
  /** Whether the user says they live outside the refused countries; null while they have not said. */
  /** Keeps a step of the first setup with its time, unless the user reached it before. */
  markSetup(userId: string, step: SetupStep, at: Date): Promise<void>
  residenceOf(userId: string): Promise<boolean | null>
  saveResidence(userId: string, outside: boolean, at: Date): Promise<void>
  /** Whether the user waits to be told that a test is possible. */
  isWaiting(userId: string): Promise<boolean>
  /** Keeps that the user waits; the time of the first ask stays. */
  wait(userId: string, at: Date): Promise<void>
  /** The users who asked before `before`, the longest waiting first. */
  waitingSince(before: Date, limit: number): Promise<{ readonly userId: string; readonly askedAt: Date }[]>
  stopWaiting(userId: string): Promise<void>
  /** Whether an admin closed the test mode for the user. */
  isClosed(userId: string): Promise<boolean>
  /** Deletes the hashes of the addresses of the test runs asked before `before`: a hash is kept for its day only. */
  forgetAddressesBefore(before: Date): Promise<void>
}
