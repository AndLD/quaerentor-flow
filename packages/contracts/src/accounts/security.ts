import { z } from 'zod'

// The security of an account (task 12.17): its sessions, its multi-factor sign-in and its ways of signing in.

/** A session of the signed-in user, as their settings list it; its secret and tokens never leave the API. */
export const activeSessionSchema = z.object({
  id: z.uuid(),
  /** The browser and the system it was opened on, as its user agent named them. */
  device: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
  /** Whether it is the session of the page that asks. */
  current: z.boolean()
})

export const activeSessionsSchema = z.object({ sessions: z.array(activeSessionSchema) })

export type ActiveSession = z.infer<typeof activeSessionSchema>
export type ActiveSessions = z.infer<typeof activeSessionsSchema>
