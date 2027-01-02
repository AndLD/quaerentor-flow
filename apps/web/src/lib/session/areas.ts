/** The paths, without their language, of the areas that need a signed-in person. */
export const AREA_PATH = { Cabinet: '/app', Admin: '/admin' } as const

/** The page of the user's own keys of the search and the model (task 12.13). */
/** The list of the user's bots, where a bot is made. */
export const BOTS_PATH = '/app/bots'

export const KEYS_PATH = '/app/keys'

/** The page of the sessions and of the ways to sign in, without its language (task 12.17); the API brings a person back to it from Google. */
export const SETTINGS_PATH = '/app/settings'
export const SECURITY_PATH = '/app/settings/security'

/** The plan, the next payment, and the change and the cancellation of a subscription (task 17.7). */
export const BILLING_SETTINGS_PATH = '/app/settings/billing'

/** What a person chooses to be told (task 15.4). */
export const NOTIFICATION_SETTINGS_PATH = '/app/settings/notifications'

/** The page of a person on the waiting list, without its language (task 12.16). */
export const WAITING_PATH = '/waiting'

export type AreaPath = (typeof AREA_PATH)[keyof typeof AREA_PATH]

/** A page inside an area, which a visitor who is not signed in comes back to after signing in: the invitation to a bot that a link leads to (task 22.3). */
export const INVITATIONS_PATH = '/app/invitations'

export type AreaTarget = AreaPath | `${typeof INVITATIONS_PATH}/${string}`

/** The page of a person whose account is being deleted, without its language (task 12.18): the only page they have until the data is erased or they keep the account. */
export const DELETION_PATH = '/deletion'

/** The page of the onboarding, which makes the first bot in a few steps, without its language (task 12.10). */
export const WELCOME_PATH = '/app/welcome'

/** What stays active after the plan shrank, without its language (task 17.9): the notice of the service leads to it. */
export const PLAN_CHOICE_PATH = '/app/settings/plan-choice'

/** The user's reports to the support (task 18.2): the list, the form and a conversation. */
export const REPORTS_PATH = '/app/reports'
