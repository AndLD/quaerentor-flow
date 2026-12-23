import { z } from 'zod'

const environmentSchema = z
  .object({
    /** The API's address inside the private network, with its prefix: the server's calls go there. */
    API_URL: z.url().default('http://localhost:3001/api'),
    /** The address of the donation service the "Support us" link goes to (task 14.8, Q23): an https address, and no link anywhere while it is unset. */
    SUPPORT_URL: z.url({ protocol: /^https$/ }).optional(),
    /** The address of Umami's script (task 14.12, Q26), such as `https://cloud.umami.is/script.js`: an https address, named with the site's id or not at all. */
    UMAMI_SCRIPT_URL: z.url({ protocol: /^https$/ }).optional(),
    /** The id of the site in Umami (a UUID): named with the script's address or not at all. */
    UMAMI_WEBSITE_ID: z.uuid().optional()
  })
  .refine((values) => (values.UMAMI_SCRIPT_URL === undefined) === (values.UMAMI_WEBSITE_ID === undefined), {
    message: 'UMAMI_SCRIPT_URL and UMAMI_WEBSITE_ID are set together or not at all',
    path: ['UMAMI_SCRIPT_URL']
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
