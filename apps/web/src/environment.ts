import { z } from 'zod'

const environmentSchema = z.object({
  /** The API's address inside the private network, with its prefix: the server's calls go there. */
  API_URL: z.url().default('http://localhost:3001/api'),
  /** The address of the donation service the "Support us" link goes to (task 14.8, Q23): an https address, and no link anywhere while it is unset. */
  SUPPORT_URL: z.url({ protocol: /^https$/ }).optional()
})

export type WebEnvironment = z.infer<typeof environmentSchema>

/** The values of the web server, checked at its start; the error names each variable, never its value. */
export function readWebEnvironment(source: Readonly<Record<string, string | undefined>> = process.env): WebEnvironment {
  const present = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''))
  const result = environmentSchema.safeParse(present)
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join('.')).join(', ')
    throw new Error(`The environment is not valid: ${names}`)
  }
  return result.data
}
