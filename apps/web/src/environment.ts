import { isEuSentryDsn } from '@quaerentor/kernel/error-reporting'
import { z } from 'zod'

const environmentSchema = z
  .object({
    /** The API's address inside the private network, with its prefix: the server's calls go there. */
    API_URL: z.url().default('http://localhost:3001/api'),
    /** The address of the donation service the "Support us" link goes to (task 14.8, Q23): an https address, and no link anywhere while it is unset. */
    SUPPORT_URL: z.url({ protocol: /^https$/ }).optional(),
    /** The address of Umami's script (task 14.12, Q26) of a self-hosted Umami: an https address, only with the site's id. Unset, the script of Umami's cloud is used. */
    UMAMI_SCRIPT_URL: z.url({ protocol: /^https$/ }).optional(),
    /** The id of the site in Umami (a UUID): alone, it turns the measuring on (I-162). */
    UMAMI_WEBSITE_ID: z.uuid().optional(),
    /**
     * The website's address for the search engines (task 14.13): an https origin with no path. Set, the site publishes its sitemap and lets the engines in;
     * unset (the development environment, a trial), `robots.txt` disallows everything and there is no sitemap.
     */
    SITE_ORIGIN: z
      .url({ protocol: /^https$/ })
      .refine((address) => new URL(address).origin === address, 'an origin has no path, query or trailing slash')
      .optional(),
    /** The token of Google's Search Console, the part of its DNS record after `google-site-verification=`: it is also the content of the verification tag. */
    /** Sentry's EU region for the errors of the code (record 0010, task 18.7): the server and the pages report there; unset, nowhere. */
    SENTRY_DSN: z
      .string()
      .refine(isEuSentryDsn, 'an address of Sentry’s EU region: https://<key>@<host>.ingest.de.sentry.io/<project id>')
      .optional(),
    /** The version of the release, which the image carries. */
    APP_VERSION: z.string().default('unknown'),
    SEARCH_CONSOLE_CODE: z
      .string()
      .regex(/^[A-Za-z0-9_-]{20,100}$/)
      .optional()
  })
  .refine((values) => values.UMAMI_SCRIPT_URL === undefined || values.UMAMI_WEBSITE_ID !== undefined, {
    error: 'UMAMI_SCRIPT_URL is set only with UMAMI_WEBSITE_ID',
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
