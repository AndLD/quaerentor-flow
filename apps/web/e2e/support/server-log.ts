import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

// The file the web server's output goes to (playwright.config.ts); the specs run from the folder of the web
const WEB_LOG = resolve('test-results/web-server.log')

/** Where the log of the web server ends now; what is added after it is what a spec's own requests caused, with the other specs' too. */
export function logMark(): number {
  return statSync(WEB_LOG).size
}

/** The lines the web server logged since the mark that contain the text. */
export function logLinesSince(mark: number, text: string): string[] {
  return readFileSync(WEB_LOG)
    .subarray(mark)
    .toString('utf8')
    .split('\n')
    .filter((line) => line.includes(text))
}
