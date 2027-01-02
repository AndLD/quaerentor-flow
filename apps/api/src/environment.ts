import { logLevelSchema, portSchema } from '@quaerentor/kernel'
import { fileStorageEnvironment, identityEnvironment, signUpLimitEnvironment } from '@quaerentor/modules/accounts'
import { errorReportingEnvironment } from '@quaerentor/modules/errors'
import { paymentGatewayEnvironment } from '@quaerentor/modules/billing'
import { addressLimitEnvironment, proxyTrustEnvironment } from '@quaerentor/modules/http'
import { runSettingsEnvironment } from '@quaerentor/modules/runs'
import { z } from 'zod'

export const environmentSchema = z.object({
  API_PORT: portSchema.default(3001),
  /** The pooled connection of the queries, and the direct one of the migrations (record 0003). */
  DATABASE_URL: z.url(),
  DIRECT_DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  /** The sign-in (record 0005): the user pool and the key of the sessions; with none of it no one signs in. */
  ...identityEnvironment,
  /** The bucket of the users' files, such as their avatars (record 0006): all five values, or none to keep no file. */
  ...fileStorageEnvironment,
  /** The public key of the secrets (record 0008), `<key id>.<X25519 key>.<ML-KEM-768 key>`; empty refuses to save a token or a key. */
  SECRETS_PUBLIC_KEY: z.string().default(''),
  /** Telegram's Bot API, which checks a destination's token when it is saved. */
  TELEGRAM_API_URL: z.url().default('https://api.telegram.org'),
  /** The public name of the service's Telegram bot, without the @ (record 0013): empty hides the joining. The API never has its token. */
  SERVICE_TELEGRAM_BOT_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_]{5,32}$|^$/)
    .default(''),
  /**
   * Who answers in the terms of use and the privacy policy (task 14.5): the name and the contact email, both or none. With none the pages
   * say that the service is not open yet, and no new person can sign up. The postal address is optional and shown only when set (I-155).
   * Never in the repository.
   */
  LEGAL_OPERATOR_NAME: z.string().default(''),
  LEGAL_CONTACT_EMAIL: z.string().default(''),
  LEGAL_OPERATOR_ADDRESS: z.string().default(''),
  /**
   * The address of support (task 18.8), which "Report this bot", the service's Telegram bot and the page "Report a problem" name. Empty, it is
   * the contact of the legal pages. A public value.
   */
  SUPPORT_EMAIL: z.string().trim().default(''),
  /** The limits of the sign-up by address and by email in an hour (I-153), beside the user pool's own. */
  ...signUpLimitEnvironment,
  /** The proxies in front of the API, whose word about a request's address is taken (I-161); the defaults fit one edge proxy. */
  ...proxyTrustEnvironment,
  /** How often one address may open the open routes of the bots library (I-198), a minute's window; the defaults fit what a person does. */
  ...addressLimitEnvironment,
  /** The providers of the search and of the model, which check a user's key when it is saved. */
  TAVILY_API_URL: z.url().default('https://api.tavily.com'),
  GEMINI_API_URL: z.url().default('https://generativelanguage.googleapis.com'),
  ...runSettingsEnvironment,
  // The admins' alarm chat in Telegram (task 15.7): without both, no message is sent
  ALARM_TELEGRAM_TOKEN: z.string().default(''),
  ALARM_TELEGRAM_CHAT: z.string().default(''),
  // The emails of the notifications (task 15.5): without the sender's address and SES's region they are only logged, until Amazon SES is set (16.7);
  // the address and the region are set together, and so are the two values of the key
  EMAIL_FROM: z.string().default(''),
  SES_REGION: z.string().default(''),
  /** The configuration set of SES that publishes bounces, complaints and deliveries. */
  SES_CONFIGURATION_SET: z.string().default(''),
  /** The key of the IAM user that may only send from that address (16.7); both or none. A server outside AWS has no role to send with. */
  SES_ACCESS_KEY_ID: z.string().default(''),
  SES_SECRET_ACCESS_KEY: z.string().default(''),
  /** The password of the subscription that SES's events reach the API by; empty, the route of the events is not there. */
  EMAIL_EVENTS_SECRET: z.string().default(''),
  /** The ARN of the SNS topic that those events are published to (an output of deploy/terraform/identity); set with the secret, and only its messages are taken. */
  EMAIL_EVENTS_TOPIC_ARN: z.string().default(''),
  /**
   * The payment gateway (record 0009): for Creem's live store and its test store each, the key and the secret of its webhook, both or none (17.15);
   * with no live store nothing is sold, and with no test store the page of test payments buys nothing.
   */
  ...paymentGatewayEnvironment,
  /** Sentry's EU region for the errors of the code (record 0010), and the version that the image carries; with no address nothing is reported. */
  ...errorReportingEnvironment,
  LOG_LEVEL: logLevelSchema
})
