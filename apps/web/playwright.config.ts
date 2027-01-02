import { defineConfig, devices, type Project } from '@playwright/test'
import parts from './e2e/parts.json'
import { PHONE_WIDTH } from './e2e/support/phone'
import {
  PORTS,
  SEARCH_CONSOLE_CODE,
  SEARCH_ORIGIN,
  SITE_URL,
  SUPPORT_URL,
  UMAMI_SCRIPT_URL,
  UMAMI_WEBSITE_ID
} from './e2e/support/ports'

// The end-to-end specs of the web (record 0007): the built app behind an edge like Caddy's, over the built API with a stub of Cognito, a
// desktop and a 360-pixel phone. CI installs Playwright's Chromium; on a developer's machine the installed Chrome is used, so nothing is
// downloaded. The backend needs Docker (PostgreSQL and Redis in containers).
// Where the web server's output is kept for the specs (e2e/support/server-log.ts reads it): beside the folder of the specs' own results,
// which Playwright empties when it starts
const WEB_LOG = 'test-results/web-server.log'
const CI = Boolean(process.env['CI'])
const channel = CI ? {} : { channel: 'chrome' }
// A notice to every user reaches the users of the other specs, which count their notifications: its spec runs alone, after all of them
const NOTICES = /notices\.spec\.ts/
// The landing page at each state of the sign-up's switches closes the sign-up to every spec that signs up: it runs last, alone
const SWITCHES = /landing-switches\.spec\.ts/
// A number that lets in the next people of the waiting list takes the longest-waiting, whoever they are, so the people of the other specs must not
// be there: its spec runs alone, last (task 13.16)
const ADMISSION = /admit-next\.spec\.ts/
// The public content switched on and off is the service's one state, which every spec that opens the landing page reads: its spec runs alone, last (task 14.14)
const CONTENT = /content-visibility\.spec\.ts/
// The bots library switched on and off is the same state: its links are in every header and on the landing page, so its spec runs alone, after the content's (task 25.3)
const LIBRARY = /bots-library\.spec\.ts/
// The schedule a new bot starts with and the limits of a plan are the service's one state, which every spec that makes a bot or counts a limit reads: its spec runs alone, last (task 13.14)
const DEFAULTS = /admin-defaults\.spec\.ts/
// The plans, their prices, order and visibility are the service's one state, which the plans page and the landing page read: its spec runs alone, one test after another (task 17.2)
const PLANS = /admin-plans\.spec\.ts/
const BUYING = /admin-buying\.spec\.ts/
// The promo codes are made while buying is open, the same one switch: their spec runs alone after the one of the switch (task 17.5)
const PROMOS = /admin-promo-codes\.spec\.ts/
// Billing in the cabinet (task 17.7) opens the switch of buying for its bigger change, so it runs in the same chain, after the switch's own spec
const BILLING = /billing-cabinet\.spec\.ts/
// The maintenance mode closes the whole website to every spec that reads it while it is on: its spec runs alone, last but one, before the legal pages (task 14.6)
const MAINTENANCE = /maintenance\.spec\.ts/
// A published version of the terms sends every user to accept it, so the spec of the legal pages runs alone, after all the others (task 14.11)
const LEGAL = /admin-legal\.spec\.ts/
// The words of the website that an admin saves are the service's one state, which every spec that opens the landing page reads: its spec runs alone, last (task 14.10)
const WEBSITE = /admin-website\.spec\.ts/
// The pass over every page at 375 pixels (task 14.9), a spec for each two languages of the website (26.7), is a project of its own, so that the desktop and the 360-pixel phone do not run it again
const WIDTH_PASS = /phone-width(-[a-z-]+)?\.spec\.ts/
// The landing page's lists of bots are the service's one state too, which the lists of every language share: its spec runs alone, one test after another, at the desktop's width and then the phone's (I-234)
const LANDING_LISTS = /admin-landing-lists\.spec\.ts/
// What the fetching servers read is the service's one state too, which every read from outside goes by: its spec runs alone, last (task 28.10)
const FETCHERS = /admin-fetching-servers\.spec\.ts/
// The bots' taking of new sources by themselves is the service's one switch, which the page of every bot's sources reads: its spec runs alone, last (task 28.8)
const TAKING = /bot-take-sources\.spec\.ts/
const BY_THEMSELVES =
  /bot-take-sources\.spec\.ts|admin-fetching-servers\.spec\.ts|admin-landing-lists\.spec\.ts|notices\.spec\.ts|landing-switches\.spec\.ts|admit-next\.spec\.ts|content-visibility\.spec\.ts|bots-library\.spec\.ts|admin-defaults\.spec\.ts|admin-plans\.spec\.ts|admin-buying\.spec\.ts|admin-promo-codes\.spec\.ts|billing-cabinet\.spec\.ts|maintenance\.spec\.ts|admin-legal\.spec\.ts|admin-website\.spec\.ts/
const DESKTOP = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }
const PHONE = { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } }
const PHONE_375 = { ...devices['Pixel 7'], viewport: { width: PHONE_WIDTH, height: 812 } }

// CI runs the specs in parts, a job for each (I-192, e2e/parts.json). E2E_PART names one: an ordinary part runs the specs it lists, the last one
// every spec that no other part lists, and `alone` the specs that run by themselves, in their chain, with no ordinary project before it. With none,
// the whole command runs as before: the ordinary projects, then the chain.
const PART = process.env['E2E_PART'] === '' ? undefined : process.env['E2E_PART']
const ALONE = 'alone'
const ORDINARY_PARTS = parts.parts.filter((part) => part !== ALONE)
if (PART !== undefined && !parts.parts.includes(PART)) {
  throw new Error(`E2E_PART is "${PART}", which is none of ${parts.parts.join(', ')}`)
}
const specsOf = (part: string): readonly string[] => (parts.specs as Record<string, string[] | undefined>)[part] ?? []
const endsWithOneOf = (names: readonly string[]): string =>
  `/(${names.map((name) => name.replaceAll('.', '\\.')).join('|')})$`
// The specs that the part in hand leaves to the others, as a pattern of their paths: none with no part. A listed part leaves every spec but its own,
// and the last ordinary part leaves the listed ones of the others.
const LEFT_TO_OTHERS: RegExp[] = (() => {
  if (PART === undefined || PART === ALONE) return []
  const listedByOthers = ORDINARY_PARTS.filter((part) => part !== PART).flatMap(specsOf)
  return PART === ORDINARY_PARTS[ORDINARY_PARTS.length - 1]
    ? [new RegExp(endsWithOneOf(listedByOthers))]
    : [new RegExp(`^(?!.*${endsWithOneOf(specsOf(PART))})`)]
})()
// The ordinary projects, which the first project of the chain waits for: in a part of its own, the others are the other jobs' and nothing is waited for
const ORDINARY = ['desktop', 'phone', 'phone-375']
const BEFORE_THE_CHAIN = PART === undefined ? ORDINARY : []

const ordinaryProjects: Project[] = [
  { name: 'desktop', testIgnore: [BY_THEMSELVES, WIDTH_PASS, ...LEFT_TO_OTHERS], use: DESKTOP },
  { name: 'phone', testIgnore: [BY_THEMSELVES, WIDTH_PASS, ...LEFT_TO_OTHERS], use: PHONE },
  { name: 'phone-375', testMatch: WIDTH_PASS, testIgnore: LEFT_TO_OTHERS, use: PHONE_375 }
]
// The specs that change the service's one state, one after another, each at the desktop's width and then the phone's
const chainProjects: Project[] = [
  { name: 'notices-desktop', testMatch: NOTICES, dependencies: BEFORE_THE_CHAIN, use: DESKTOP },
  { name: 'notices-phone', testMatch: NOTICES, dependencies: ['notices-desktop'], use: PHONE },
  { name: 'switches-desktop', testMatch: SWITCHES, dependencies: ['notices-phone'], use: DESKTOP },
  { name: 'switches-phone', testMatch: SWITCHES, dependencies: ['switches-desktop'], use: PHONE },
  { name: 'admission-desktop', testMatch: ADMISSION, dependencies: ['switches-phone'], use: DESKTOP },
  { name: 'admission-phone', testMatch: ADMISSION, dependencies: ['admission-desktop'], use: PHONE },
  { name: 'content-desktop', testMatch: CONTENT, dependencies: ['admission-phone'], use: DESKTOP },
  { name: 'content-phone', testMatch: CONTENT, dependencies: ['content-desktop'], use: PHONE },
  { name: 'library-desktop', testMatch: LIBRARY, dependencies: ['content-phone'], use: DESKTOP },
  { name: 'library-phone', testMatch: LIBRARY, dependencies: ['library-desktop'], use: PHONE },
  { name: 'defaults-desktop', testMatch: DEFAULTS, dependencies: ['library-phone'], use: DESKTOP },
  { name: 'defaults-phone', testMatch: DEFAULTS, dependencies: ['defaults-desktop'], use: PHONE },
  { name: 'plans-desktop', testMatch: PLANS, dependencies: ['defaults-phone'], use: DESKTOP },
  { name: 'plans-phone', testMatch: PLANS, dependencies: ['plans-desktop'], use: PHONE },
  { name: 'maintenance-desktop', testMatch: MAINTENANCE, dependencies: ['plans-phone'], use: DESKTOP },
  { name: 'maintenance-phone', testMatch: MAINTENANCE, dependencies: ['maintenance-desktop'], use: PHONE },
  { name: 'legal-desktop', testMatch: LEGAL, dependencies: ['maintenance-phone'], use: DESKTOP },
  { name: 'legal-phone', testMatch: LEGAL, dependencies: ['legal-desktop'], use: PHONE },
  { name: 'website-desktop', testMatch: WEBSITE, dependencies: ['legal-phone'], use: DESKTOP },
  { name: 'website-phone', testMatch: WEBSITE, dependencies: ['website-desktop'], use: PHONE },
  { name: 'landing-lists-desktop', testMatch: LANDING_LISTS, dependencies: ['website-phone'], use: DESKTOP },
  { name: 'landing-lists-phone', testMatch: LANDING_LISTS, dependencies: ['landing-lists-desktop'], use: PHONE },
  { name: 'fetchers-desktop', testMatch: FETCHERS, dependencies: ['landing-lists-phone'], use: DESKTOP },
  { name: 'fetchers-phone', testMatch: FETCHERS, dependencies: ['fetchers-desktop'], use: PHONE },
  { name: 'taking-desktop', testMatch: TAKING, dependencies: ['fetchers-phone'], use: DESKTOP },
  { name: 'taking-phone', testMatch: TAKING, dependencies: ['taking-desktop'], use: PHONE },
  { name: 'buying-desktop', testMatch: BUYING, dependencies: ['taking-phone'], use: DESKTOP },
  { name: 'buying-phone', testMatch: BUYING, dependencies: ['buying-desktop'], use: PHONE },
  { name: 'promos-desktop', testMatch: PROMOS, dependencies: ['buying-phone'], use: DESKTOP },
  { name: 'promos-phone', testMatch: PROMOS, dependencies: ['promos-desktop'], use: PHONE },
  { name: 'billing-desktop', testMatch: BILLING, dependencies: ['promos-phone'], use: DESKTOP },
  { name: 'billing-phone', testMatch: BILLING, dependencies: ['billing-desktop'], use: PHONE }
]

const server = (port: number, path: string): { url: string; reuseExistingServer: boolean; timeout: number } => ({
  url: `http://127.0.0.1:${String(port)}${path}`,
  // A server that is already there is another run's, perhaps of another checkout: the run stops and says so (I-129)
  reuseExistingServer: false,
  timeout: 300000
})

export default defineConfig({
  testDir: './e2e',
  outputDir: 'test-results/specs',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  // CI keeps what each spec took beside the annotations (the artifact e2e-report-<part>), which the parts of e2e/parts.json are balanced by
  reporter: CI ? [['github'], ['json', { outputFile: 'test-results/report.json' }]] : 'list',
  use: { baseURL: SITE_URL, trace: 'retain-on-failure', ...channel },
  projects: [
    ...(PART === ALONE ? [] : ordinaryProjects),
    ...(PART === undefined || PART === ALONE ? chainProjects : [])
  ],
  webServer: [
    {
      // The API and what it needs are built here, so that the command alone is enough on a fresh checkout
      command:
        'npm run build -w @quaerentor/kernel -w @quaerentor/contracts -w @quaerentor/modules -w @quaerentor/api -w @quaerentor/runner && node ../api/test/e2e/support/backend.mjs',
      env: {
        E2E_API_PORT: String(PORTS.api),
        E2E_SITE_URL: SITE_URL,
        E2E_COGNITO_PORT: String(PORTS.cognito),
        E2E_FILES_PORT: String(PORTS.files),
        E2E_ADMIN_PORT: String(PORTS.admin),
        E2E_CREEM_PORT: String(PORTS.creem),
        E2E_CREEM_TEST_PORT: String(PORTS.creemTest),
        E2E_RUNNER_HEALTH_PORT: String(PORTS.runnerHealth)
      },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 60000 },
      ...server(PORTS.api, '/api/ready')
    },
    {
      // The server's output goes to a file as well, which the specs that look for errors in its log read
      command: `mkdir -p test-results && npm run build && npm run start -- --port ${String(PORTS.web)} 2>&1 | tee ${WEB_LOG}`,
      env: {
        API_URL: `http://127.0.0.1:${String(PORTS.api)}/api`,
        // The landing page's testimonials come from a fixture at build, since the content file is empty until a pull request fills it
        TESTIMONIALS_FILE: './e2e/fixtures/testimonials.json'
      },
      ...server(PORTS.web, '/uk')
    },
    {
      command: 'node e2e/support/edge.mjs',
      env: {
        E2E_EDGE_PORT: String(PORTS.edge),
        E2E_WEB_PORT: String(PORTS.web),
        E2E_API_PORT: String(PORTS.api)
      },
      ...server(PORTS.edge, '/uk')
    },
    {
      // A second web server of the same build, started once the first has built it, with the address of the "Support us" link set (task 14.8)
      // and Umami's script and site (task 14.12): the first has none, so that the link and the cookie notice are absent in every other spec and
      // present in the specs of the link and of the notice
      command: `npm run start -- --port ${String(PORTS.supportWeb)}`,
      env: {
        API_URL: `http://127.0.0.1:${String(PORTS.api)}/api`,
        SUPPORT_URL,
        UMAMI_SCRIPT_URL,
        UMAMI_WEBSITE_ID,
        // The same server has the site's address for the search engines (task 14.13): the first is closed to them
        SITE_ORIGIN: SEARCH_ORIGIN,
        SEARCH_CONSOLE_CODE
      },
      ...server(PORTS.supportWeb, '/uk')
    }
  ]
})
