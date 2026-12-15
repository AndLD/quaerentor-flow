/** The names of the same time zone that a runtime still gives by its old name, and the name the service uses. */
const CURRENT_NAME: Readonly<Record<string, string>> = { 'Europe/Kiev': 'Europe/Kyiv' }

const UTC = 'UTC'

/** The name of a time zone as it is shown and sent. */
export const timeZoneName = (name: string): string => CURRENT_NAME[name] ?? name

/**
 * The time zones to choose from, sorted: those the runtime knows by their current names, UTC, and the user's own, which is there even when
 * the runtime does not know it. The server makes the list, so that the server and the browser render the same one.
 */
export function timeZoneChoices(supported: readonly string[], own: string): readonly string[] {
  return [...new Set([...supported.map(timeZoneName), UTC, timeZoneName(own)])].sort((first, second) =>
    first.localeCompare(second, 'en')
  )
}
