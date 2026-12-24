/** Whose bots work on the service's keys (task 13.21): the users an admin put there. */
export interface ServiceKeySwitch {
  isOn(userId: string): Promise<boolean>
}
