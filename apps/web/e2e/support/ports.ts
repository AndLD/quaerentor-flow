// The ports of the end-to-end run of this checkout (I-129). Two checkouts that run the specs at once, such as two git worktrees, must not
// share a port: each would test the other's servers. So a checkout takes a block of ports of its own, chosen by the path of this folder,
// which every process of one run (Playwright's, its workers' and its web servers') computes alike. `E2E_PORT_BASE` names a block by hand,
// for the rare case that two checkouts got the same one.
import { createHash } from 'node:crypto'

/** The first port of the blocks; all of them end below the range that the system gives to outgoing connections. */
const FIRST_BASE = 20000
/** The width of a block, more than the run needs, and how many blocks there are: they end at 49000. */
const BLOCK = 10
const BLOCKS = 2900
const HIGHEST_BASE = 65000

export type E2ePorts = Readonly<
  Record<
    'edge' | 'api' | 'web' | 'cognito' | 'files' | 'admin' | 'runnerHealth' | 'supportWeb' | 'creem' | 'creemTest',
    number
  >
>

function baseOf(checkout: string, override: string | undefined): number {
  if (override === undefined || override === '') {
    const digest = createHash('sha256').update(checkout).digest()
    return FIRST_BASE + (digest.readUInt32BE(0) % BLOCKS) * BLOCK
  }
  const base = Number(override)
  if (!Number.isInteger(base) || base < 1024 || base > HIGHEST_BASE) {
    throw new Error(`E2E_PORT_BASE must be a whole number from 1024 to ${String(HIGHEST_BASE)}, not "${override}"`)
  }
  return base
}

export function portsOf(checkout: string, override?: string): E2ePorts {
  const base = baseOf(checkout, override)
  return {
    edge: base,
    api: base + 1,
    web: base + 2,
    cognito: base + 3,
    files: base + 4,
    admin: base + 5,
    runnerHealth: base + 6,
    supportWeb: base + 7,
    // The stand-ins of Creem's live store (task 17.7) and of its test store (task 17.15)
    creem: base + 8,
    creemTest: base + 9
  }
}

export const PORTS = portsOf(__dirname, process.env['E2E_PORT_BASE'])

/** The origin the browser opens the site at. */
export const SITE_URL = `http://localhost:${String(PORTS.edge)}`

/** The address of the "Support us" link that the second web server is given (task 14.8); the first has none, as a deployment before its setting. */
export const SUPPORT_URL = 'https://donate.example.test/flow'

/** Umami's script and the site's id that the second web server is given (task 14.12): an address nobody serves, which the specs answer themselves. */
export const UMAMI_SCRIPT_URL = 'https://analytics.example.test/script.js'
export const UMAMI_WEBSITE_ID = '0b7c2f4e-2f3a-4a49-9f4c-6f1d0c1a2b3c'
/** The address and the token of Search Console that the second web server is given (task 14.13); the first has none, as a development environment. */
export const SEARCH_ORIGIN = 'https://flow.example.test'
export const SEARCH_CONSOLE_CODE = 'e2e-search-console-token-0123456789'

/** The origin of the second web server, which has the address set and no edge: the specs of the link open it directly. */
export const SUPPORT_SITE_URL = `http://127.0.0.1:${String(PORTS.supportWeb)}`

/** The backend's own helper of the specs, which raises limits, moves bots and tells what a bot's Telegram got. */
export const ADMIN_URL = `http://127.0.0.1:${String(PORTS.admin)}`
