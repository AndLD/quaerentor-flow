import { z } from 'zod'

export const HEALTH_STATUS = { Ok: 'ok' } as const

export const healthSchema = z.object({ status: z.enum(HEALTH_STATUS) })

export type Health = z.infer<typeof healthSchema>
