import { EXAMPLE_SUBJECTS } from './pages'
import type { ExampleSubject } from './sample-posts'

const COOKIE = 'example'
/** The example waits this long: a person on the waiting list may be let in days later. */
const KEPT_DAYS = 30
const DAY_SECONDS = 86_400

/** Keeps the example that a visitor pressed "Make one like this" on, for the first setup that follows the sign-up. */
export function keepExample(subject: ExampleSubject): void {
  document.cookie = `${COOKIE}=${subject}; Path=/; Max-Age=${String(KEPT_DAYS * DAY_SECONDS)}; SameSite=Lax`
}

/** The example kept, or nothing when none was or the cookie holds something else. */
export function keptExample(): ExampleSubject | undefined {
  const value = document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1)
  return EXAMPLE_SUBJECTS.find((subject) => subject === value)
}

/** Lets the example go once the bot is made from it. */
export function forgetExample(): void {
  document.cookie = `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}
