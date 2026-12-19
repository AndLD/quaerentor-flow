import { readWebEnvironment } from './environment'

/** Next.js calls it once when the server starts: a wrong value stops the start, not the first request. */
export function register(): void {
  readWebEnvironment()
}
