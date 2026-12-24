import { z } from 'zod'

/** The user pool of the environment and its client (deploy/terraform/identity prints them). */
export interface CognitoSettings {
  /** `<region>_<id>`. */
  readonly userPoolId: string
  readonly clientId: string
  readonly clientSecret: string
  /** Where Cognito answers; AWS's own address of the region when not given. The tests and a machine without an account name a stub. */
  readonly endpoint?: string
  /** The key of AWS that the pool's administrator's calls are signed with; none for the calls that the client's secret proves. */
  readonly credentials?: { readonly accessKeyId: string; readonly secretAccessKey: string }
}

/** An answer of Cognito slower than this counts as none. */
export const COGNITO_TIMEOUT_MS = 10_000

export const regionOf = (userPoolId: string): string => userPoolId.slice(0, userPoolId.indexOf('_'))

const given = z.string().default('')

/** The environment values of the sign-in, which the API reads: all of them, or none to have no sign-in. */
export const identityEnvironment = {
  COGNITO_USER_POOL_ID: given.refine((id) => id === '' || /^[a-z]{2}(-[a-z]+)+-\d_\w+$/.test(id), '<region>_<id>'),
  COGNITO_CLIENT_ID: given,
  COGNITO_CLIENT_SECRET: given,
  /**
   * The key of an IAM user that may only reset a person's multi-factor sign-in at the pool (task 13.11, docs/operations/identity.md); both or
   * none. Without it everything works but that reset.
   */
  COGNITO_ADMIN_ACCESS_KEY_ID: given,
  COGNITO_ADMIN_SECRET_ACCESS_KEY: given,
  /** A stub of Cognito in place of AWS. */
  COGNITO_ENDPOINT: z.url().optional(),
  /** The address of the pool's own pages, which a sign-in with Google passes through (task 12.12); none to have no such sign-in. */
  COGNITO_DOMAIN: z.url().optional(),
  /** The site's own address: the pool sends a sign-in with Google back to it (needed with `COGNITO_DOMAIN`), and the links of the emails begin with it. */
  SITE_URL: z.url().optional(),
  /** The key of the sessions' tokens at rest (record 0008): 32 random bytes in base64url. */
  SESSIONS_KEY: given
}
