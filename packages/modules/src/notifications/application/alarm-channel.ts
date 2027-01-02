/** The port of the alarm chat (record 0002): the admins' private chat, for the events that cannot wait. */
export interface AlarmChannel {
  /** Sends one message, with a link to `path` of the admin area (the admin area's own page when none); a failure that may pass is a `PassingFailure`. */
  send(text: string, path?: string): Promise<void>
}

export const ALARM_CHANNEL = Symbol('AlarmChannel')
