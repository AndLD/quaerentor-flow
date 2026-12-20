/** The process's `EmailSender` (packages/kernel): Amazon SES where it is set, else one that only logs. Only the API has one. */
export const EMAIL_SENDER = Symbol('EmailSender')

/** The site's address, which the emails' links begin with (a string; empty where the process has none). */
export const EMAIL_SITE_URL = Symbol('EmailSiteUrl')

/** The password of the subscription that SES's events reach the API by (a string); empty, the route of the events is not there. */
export const EMAIL_EVENTS_SECRET = Symbol('EmailEventsSecret')
