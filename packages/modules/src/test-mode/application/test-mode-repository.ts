export interface TestModeRepository {
  /** Whether the user says they live outside the refused countries; null while they have not said. */
  residenceOf(userId: string): Promise<boolean | null>
  saveResidence(userId: string, outside: boolean, at: Date): Promise<void>
  /** Whether the user waits to be told that a test is possible. */
  isWaiting(userId: string): Promise<boolean>
}
