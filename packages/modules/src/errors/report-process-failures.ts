import { REPORT_PLACE, type ErrorReporter, type Logger } from '@quaerentor/kernel'

/**
 * Reports what ends the process, and ends it as Node.js would: an error that nothing caught, and a promise that nothing awaited (which Node.js raises
 * as the same event). The report is sent first; the process then exits with the code 1.
 */
export function reportProcessFailures(
  reporter: ErrorReporter,
  logger: Logger,
  exit: (code: number) => void = (code) => {
    process.exit(code)
  }
): void {
  process.once('uncaughtException', (error: unknown) => {
    logger.error({ err: error }, 'The process failed with an error that nothing caught')
    reporter.report(error, REPORT_PLACE.Process)
    void reporter.flush().finally(() => {
      exit(1)
    })
  })
}
