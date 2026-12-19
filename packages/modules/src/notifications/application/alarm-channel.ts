/** The port of the alarm chat (record 0002): the admins' private chat, for the events that cannot wait. */
export interface AlarmChannel {
  /** Sends one message; a failure that may pass is a `PassingFailure`. */
  send(text: string): Promise<void>
}

export const ALARM_CHANNEL = Symbol('AlarmChannel')
