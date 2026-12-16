import { useFormatter } from 'next-intl'

/** The times of the runs, in the user's time zone. */
export function useRunTime(timeZone: string): (iso: string) => string {
  const format = useFormatter()
  return (iso) => format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short', timeZone })
}
