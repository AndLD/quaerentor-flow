/** The process's `EmailSender` (packages/kernel): Amazon SES where it is set, else one that only logs. Only the API has one. */
export const EMAIL_SENDER = Symbol('EmailSender')

/** The site's address, which the emails' links begin with (a string; empty where the process has none). */
export const EMAIL_SITE_URL = Symbol('EmailSiteUrl')

/** The password of the subscription that SES's events reach the API by (a string); empty, the route of the events is not there. */
export const EMAIL_EVENTS_SECRET = Symbol('EmailEventsSecret')

/**
 * The ARN of the SNS topic that SES's events are published to (a string): only a message of that topic is taken (I-180). Set with the secret, which
 * `emailEventsOf` makes sure of at start; empty, no message is taken.
 */
export const EMAIL_EVENTS_TOPIC = Symbol('EmailEventsTopic')
