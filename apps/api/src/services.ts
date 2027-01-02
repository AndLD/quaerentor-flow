import type { LegalOwner } from '@quaerentor/contracts'
import type {
  Clock,
  EmailSender,
  ErrorReporter,
  JobQueue,
  Logger,
  ResourceSamples,
  SecretEncrypter
} from '@quaerentor/kernel'
import type { RunSettings } from '@quaerentor/modules/runs'
import type { ApiKeyCheck, FileStorage, Identity, SignUpLimitSettings } from '@quaerentor/modules/accounts'
import type { Database } from '@quaerentor/modules/database'
import type { AddressLimit, ProxyTrust } from '@quaerentor/modules/http'
import type { AlarmChannel } from '@quaerentor/modules/notifications'
import type { PaymentGateways } from '@quaerentor/modules/billing'
import type { Readiness } from './readiness.js'

/** What the API's process makes at its start and its modules share. */
export interface ApiServices {
  readonly isReady: Readiness
  readonly database: Database
  /** The user pool, the check of its tokens and the key of the sessions (record 0005). */
  readonly identity: Identity
  /** The users' files in the bucket of the environment (record 0006), or a storage that keeps none. */
  readonly files: FileStorage
  readonly clock: Clock
  readonly log: Logger
  /** Where the errors that nothing expected are reported (record 0010); it reports nowhere when the deployment has no address for it. */
  readonly reporter: ErrorReporter
  /** The public key's encrypter of the secrets (record 0008), or null when none is configured: saving a secret is refused then. */
  readonly encrypter: SecretEncrypter | null
  /** The address of Telegram's Bot API, which checks a destination's token. */
  readonly telegramApiUrl: string
  /** The check of a user's key with its provider when it is saved. */
  readonly keyCheck: ApiKeyCheck
  readonly queue: JobQueue
  /** The queue's Redis, where the door of the outside sources keeps its turns shared with the runners; without it, in this process's memory. */
  readonly redisUrl?: string
  /** The use of resources over time, kept in the queue's server (task 13.17). */
  readonly samples: ResourceSamples
  readonly runSettings: RunSettings
  /** The public name of the service's Telegram bot (record 0013), empty where there is none. */
  readonly serviceBotName: string
  /** The owner the legal pages name (task 14.5), or none where the deployment has not set the details. */
  readonly legalOwner: LegalOwner | null
  /** The address of support (task 18.8): the deployment's own, else the contact of the legal pages, or none. */
  readonly supportAddress: string | null
  /** How many sign-ups a window lets through for an address and for an email (I-153). */
  readonly signUpLimits: SignUpLimitSettings
  /** The proxies in front of the API, whose `X-Forwarded-For` gives the address of a request (I-161). */
  readonly proxies: ProxyTrust
  /** How often one address may open the open routes of the bots library (I-198). */
  readonly addressLimit: AddressLimit
  /** The admins' alarm chat (task 15.7). */
  readonly alarms: AlarmChannel
  /** Amazon SES where it is set, else a sender that only logs (task 15.5). */
  readonly emails: EmailSender
  /** The site's address and the secret of the subscription that SES's events arrive by; empty where they are not set. */
  readonly siteUrl: string
  readonly emailEventsSecret: string
  /** The ARN of the SNS topic whose messages the route of the events takes; set with the secret (I-180). */
  readonly emailEventsTopic: string
  /**
   * The payment gateway's live store and its test store, each where its key is set, else one that sells nothing (record 0009, tasks 17.3 and
   * 17.15).
   */
  readonly gateways: PaymentGateways
}
