import type { INestApplicationContext } from '@nestjs/common'

/**
 * Makes an app close on SIGTERM and SIGINT and then end the process itself.
 *
 * Nest's own way is to send the signal to the process again once the app has closed, which a process that runs as PID 1 of a container ignores
 * (it has no handler for it): the container then waited its whole grace period, 10 seconds, and was killed with code 137, at each deployment (I-192).
 */
export function stopAtTheSignal(app: INestApplicationContext): void {
  app.enableShutdownHooks(undefined, { useProcessExit: true })
}
