import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { BOT_HISTORY_FOR_USERS, PERMISSIONS } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { CONTENT_CATALOG, CONTENT_KIND } from '../../src/lib/site/content-catalog'
import { DOC_PAGES } from '../../src/lib/site/doc-pages'
import {
  chooseAtGoogle,
  createAccount,
  type AccountLanguage,
  signedInAccount,
  signInThroughApi,
  uniqueEmail
} from './account'
import { adminOf } from './admin'
import { makeBot, makePublishingBot, newestRun, publishInLibrary, sentBy, withFailures } from './bots'
import { openUserMenu } from './menu'
import { expectUsableOnPhone, expectUsableWhenOpened, PHONE_WIDTH } from './phone'
import { messages } from '../../src/i18n/messages'
import { UNBROKEN, wordsOf } from './words'
import { ADMIN_URL, SUPPORT_SITE_URL, UMAMI_SCRIPT_URL } from './ports'
import { joinChat, seedReader } from './readers'

// Task 14.9: every page of the website, the cabinet and the admin area at 375 pixels, in every language of the website (26.7). The pages are the files of the app, so
// a page added later without its visits here fails the first test. One pass per page: it is opened once, read for what scrolls sideways, lies
// outside the screen, is too small to press or lies under something, and then each control that opens something is pressed and the page is read
// again. The specs of each page keep their own checks; this is the pass over all of them together. `PHONE_SCREENSHOTS=1` keeps a picture of each
// page under `test-results/phone-screens`, for the eye: nothing of it is committed.

/** Who looks at the page, and so which data it shows. */
type Who = 'visitor' | 'person' | 'admin' | 'waiting' | 'terms' | 'deleting'

/** What the data of a person and of the admin put in the addresses of the pages that open a bot, a run or a user. */
interface Fixture {
  readonly bot: string
  readonly longBot: string
  /** A bot in the bots library, of a long name, with long tags and five feeds, so that its list of sources is folded after the third (I-215). */
  readonly libraryBot: string
  /** A bot of a long name with a second version that changed a description with an unbroken word (I-204). */
  readonly versioned: string
  readonly run: string
  /** A bot whose run failed, and that run. */
  readonly failedBot: string
  readonly failedRun: string
  readonly user: string
  /** A report of a user of a long address with a long text, and an incident with a long name (task 18.4). */
  readonly supportReport: string
  readonly incident: string
}

interface Visit {
  readonly who: Who
  /** The path after the language, with what the fixture holds. */
  readonly path: (fixture: Fixture) => string
  /** The page in a state that its path alone does not reach: it is read again after this. */
  readonly then?: (page: Page, language: AccountLanguage) => Promise<void>
}

/** The tags of the service that the pages of the users show: some with long titles, which must wrap. Their ids; a tag made already is found by its title. */
async function makeTags(page: Page): Promise<string[]> {
  for (const title of ['Press', 'Beta testers of the first autumn of the service, with a long title that wraps']) {
    await page.request.post('/api/admin/user-tags', { data: { title, colour: title === 'Press' ? 'teal' : 'rose' } })
  }
  const { tags } = (await (await page.request.get('/api/admin/user-tags')).json()) as { tags: { id: string }[] }
  return tags.map(({ id }) => id)
}

const at = (who: Who, path: string, then?: Visit['then']): Visit => ({ who, path: () => path, ...(then && { then }) })
const by = (who: Who, path: (fixture: Fixture) => string): Visit => ({ who, path })

/** A page of a bot as a person with a new bot sees it, and as the admin with a bot that has runs, a failed run and a long name. */
const ofBot = (page: string): Visit[] => [
  by('person', (f) => `/app/bots/${f.bot}${page}`),
  by('admin', (f) => `/app/bots/${f.bot}${page}`),
  by('admin', (f) => `/app/bots/${f.longBot}${page}`)
]

/**
 * The visits by the folder of the page: every page of the app has its key here (the first test says which one has not), and a visit is the
 * address that fills it with data or leaves it empty. The pages that a hidden entry of the website's content has are previewed by the admin.
 */
export const ROUTES: Readonly<Record<string, readonly Visit[]>> = {
  'not-found': [at('visitor', '/nothing-is-here'), at('admin', '/nothing-is-here')],
  // The page of an invitation (27.5) with a link that works has its own spec, in the six languages, on the phone and the desktop; the pass sees the page of one that does not
  'invite/[code]': [at('visitor', `/invite/${'E'.repeat(43)}`)],
  '(site)': [at('visitor', ''), at('admin', '')],
  '(site)/[...rest]': [
    ...CONTENT_CATALOG.filter(({ kind }) => kind === CONTENT_KIND.Page).map(({ path }) => at('admin', path)),
    // The bots library with a search that finds nothing, with its filters chosen, and by the pages that follow
    at('admin', '/bots-library?q=nothing-is-found-for-this-at-all'),
    at('admin', '/bots-library?order=newest&language=en&tag=long-tag-name'),
    // The page of a public bot (task 25.4), with a run that published a post, and one whose sources are folded after the third (I-215)
    by('admin', (f) => `/bots-library/${f.bot}`),
    by('admin', (f) => `/bots-library/${f.libraryBot}`)
  ],
  '(site)/checkout': [at('visitor', '/checkout')],
  '(site)/docs': [at('visitor', '/docs')],
  '(site)/docs/[page]': DOC_PAGES.map((page) => at('visitor', `/docs/${page}`)),
  '(site)/plans': [at('visitor', '/plans')],
  '(site)/cookies': [at('visitor', '/cookies')],
  '(site)/privacy': [at('visitor', '/privacy')],
  '(site)/terms': [at('visitor', '/terms')],
  '(account)/accept-terms': [at('terms', '/accept-terms')],
  '(account)/confirm-email': [at('visitor', '/confirm-email')],
  '(account)/deletion': [at('deleting', '/deletion')],
  '(account)/maintenance': [at('visitor', '/maintenance')],
  '(account)/reset-password': [at('visitor', '/reset-password')],
  '(account)/sign-in': [
    at('visitor', '/sign-in'),
    at('visitor', '/sign-in?notice=deletion-scheduled'),
    at('visitor', '/sign-in', async (page, language) => {
      await page.getByLabel(wordsOf(language).email, { exact: true }).fill(uniqueEmail('nobody'))
      await page.getByLabel(wordsOf(language).password, { exact: true }).fill('a password that fits nothing')
      await page.getByRole('button', { name: wordsOf(language).signIn }).click()
      await expect(page.getByRole('alert').filter({ hasText: wordsOf(language).signInRefused })).toBeVisible()
    })
  ],
  '(account)/sign-up': [at('visitor', '/sign-up')],
  '(account)/unsubscribe': [at('visitor', '/unsubscribe'), at('visitor', '/unsubscribe?token=nonsense')],
  '(account)/waiting': [at('waiting', '/waiting')],
  admin: [at('admin', '/admin')],
  'admin/admins': [at('admin', '/admin/admins')],
  'admin/alarm-chat': [at('admin', '/admin/alarm-chat')],
  'admin/support': [at('admin', '/admin/support')],
  'admin/support/reports/[reportId]': [by('admin', (f) => `/admin/support/reports/${f.supportReport}`)],
  'admin/support/incidents/[incidentId]': [by('admin', (f) => `/admin/support/incidents/${f.incident}`)],
  'admin/analytics': [at('admin', '/admin/analytics')],
  'admin/audit': [at('admin', '/admin/audit')],
  'admin/billing': [at('admin', '/admin/billing')],
  'admin/buying': [at('admin', '/admin/buying')],
  'admin/promo-codes': [at('admin', '/admin/promo-codes')],
  'admin/bots': [at('admin', '/admin/bots')],
  'admin/bots/[botId]': [by('admin', (f) => `/admin/bots/${f.bot}`), by('admin', (f) => `/admin/bots/${f.longBot}`)],
  'admin/bots/[botId]/runs/[runId]': [
    by('admin', (f) => `/admin/bots/${f.bot}/runs/${f.run}`),
    by('admin', (f) => `/admin/bots/${f.failedBot}/runs/${f.failedRun}`)
  ],
  'admin/bots/[botId]/versions': [by('admin', (f) => `/admin/bots/${f.versioned}/versions`)],
  'admin/bots/[botId]/versions/[version]': [
    by('admin', (f) => `/admin/bots/${f.versioned}/versions/1`),
    by('admin', (f) => `/admin/bots/${f.versioned}/versions/2`)
  ],
  'admin/content': [at('admin', '/admin/content')],
  'admin/data-requests': [at('admin', '/admin/data-requests')],
  'admin/dashboard': [at('admin', '/admin/dashboard')],
  'admin/defaults': [
    at('admin', '/admin/defaults'),
    // The starter sets of sources (28.9) with a search of the library asked: the sources that may be given, each with a box for every language of the website
    at('admin', '/admin/defaults', async (page, language) => {
      const words = messages[language].AdminDefaults.starterSets
      await page.getByRole('button', { name: words.search, exact: true }).click()
      await page.getByRole('list', { name: words.candidates }).or(page.getByText(words.noCandidates)).first().waitFor()
    })
  ],
  'admin/deletions': [at('admin', '/admin/deletions')],
  'admin/emails': [at('admin', '/admin/emails')],
  'admin/maintenance': [at('admin', '/admin/maintenance')],
  'admin/legal': [
    at('admin', '/admin/legal'),
    // With the editor of a new version open on the last language tab (26.5): the tabs wrap and the fields of the language fit
    at('admin', '/admin/legal', async (page, language) => {
      await page.getByRole('button', { name: messages[language].AdminLegal.editor.open, exact: true }).first().click()
      await page.getByRole('tab').last().click()
    })
  ],
  'admin/bots-library': [
    at('admin', '/admin/bots-library'),
    // With a bot blocked for a long reason and another marked for the landing page (a place among the promoted would reorder the public library that the other specs read), with the form of a block open
    at('admin', '/admin/bots-library', async (page, language) => {
      const { bots } = (await (await page.request.post('/api/admin/bots-library/search', { data: {} })).json()) as {
        bots: { botId: string }[]
      }
      const [blocked, marked] = bots
      if (blocked !== undefined) {
        const reason = `A long reason of the block, with an unbroken word: ${'x'.repeat(120)}`
        await page.request.put(`/api/admin/bots-library/${blocked.botId}/block`, { data: { reason } })
      }
      if (marked !== undefined) {
        await page.request.put(`/api/admin/bots-library/${marked.botId}/landing`, { data: { order: 2 } })
      }
      await page.reload()
      await page.getByRole('button', { name: messages[language].AdminBotsLibrary.block, exact: true }).first().click()
    })
  ],
  'admin/library': [at('admin', '/admin/library')],
  'admin/outside-sources': [
    at('admin', '/admin/outside-sources'),
    // With the form of a limit open and a pause refused, which shows its reason (28.5): the long names of the hosts must wrap too
    at('admin', '/admin/outside-sources', async (page, language) => {
      const outside = messages[language].AdminOutsideSources
      const long = `${'a'.repeat(60)}.${'b'.repeat(60)}.example`
      await page.request.put(`/api/admin/outside-sources/${long}/limit`, {
        data: { pause: { fromMs: 1000, toMs: 2000 }, perMinute: 10, perHour: null, atOnce: null, tries: 3 }
      })
      await page.reload()
      const card = page.getByRole('region', { name: long })
      await card.getByText(outside.changeLimit, { exact: true }).click()
      await card.getByRole('textbox', { name: outside.limit.pauseFrom }).fill('5')
      await card.getByRole('textbox', { name: outside.limit.pauseTo }).fill('1')
      await card.getByRole('button', { name: outside.limit.save }).click()
      await expect(card.getByText(outside.limit.errors.pauseOrder)).toBeVisible()
    }),
    // The fetching servers (28.10): a server with a long name and a long public address, the question before it is taken away open, and an address that is refused
    at('admin', '/admin/outside-sources', async (page, language) => {
      const manage = messages[language].AdminOutsideSources.manage
      const name = `fetch-${randomUUID().slice(0, 8)}-${'x'.repeat(20)}`
      await page.request.post('/api/admin/fetching-servers', {
        data: { name, address: `http://${name}:3003`, publicAddress: `${'a'.repeat(60)}.example` }
      })
      await page.reload()
      await page.getByRole('region', { name, exact: true }).getByRole('button', { name: manage.server.remove }).click()
      const adding = page.getByRole('form', { name: manage.add.formLabel })
      await adding.getByRole('textbox', { name: new RegExp(`^${manage.add.name}`) }).fill('second')
      await adding.getByRole('textbox', { name: new RegExp(`^${manage.add.address}`) }).fill('http://api:3001')
      await adding.getByRole('textbox', { name: new RegExp(`^${manage.add.publicAddress}`) }).fill('main')
      await adding.getByRole('button', { name: manage.add.submit }).click()
      await expect(adding.getByRole('alert')).toBeVisible()
    })
  ],
  'admin/notices': [
    at('admin', '/admin/notices'),
    // On the last language tab, which holds the optional text (26.5)
    at('admin', '/admin/notices', async (page) => {
      await page.getByRole('tab').last().click()
    })
  ],
  'admin/plans': [at('admin', '/admin/plans')],
  'admin/posts': [at('admin', '/admin/posts')],
  'admin/queues': [at('admin', '/admin/queues')],
  'admin/roles': [at('admin', '/admin/roles')],
  'admin/search': [at('admin', '/admin/search')],
  'admin/readers': [
    at('admin', '/admin/readers'),
    // With every reader's actions open, and a link made for a bot: the two buttons and their lines (27.3)
    at('admin', '/admin/readers', async (page, language) => {
      const readers = messages[language].AdminReaders
      // A button that opens its row's actions is named by what it does, so the next one is the first that still has the name
      const manage = page.getByRole('button', { name: new RegExp(`^${readers.manage}`) })
      while ((await manage.count()) > 0) await manage.first().click()
      await page.getByRole('button', { name: readers.make }).first().click()
      await expect(page.getByTestId('reader-link-copy').first()).toBeVisible()
    }),
    // With the folded list of the links opened, and the window of the clean-up over the page (I-240); the pass has pressed what opens, so each is opened only if it is not
    at('admin', '/admin/readers', async (page, language) => {
      const readers = messages[language].AdminReaders
      await page.getByRole('button', { name: readers.make }).first().click()
      const fold = page.getByRole('button', { name: readers.linksFold.split('{count}')[0] ?? readers.linksFold })
      if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click()
      await expect(page.getByRole('table', { name: readers.linksTable })).toBeVisible()
      const window = page.getByRole('dialog', { name: readers.cleanupTitle })
      if ((await window.count()) === 0) await page.getByRole('button', { name: readers.cleanupOpen }).click()
      await expect(window).toBeVisible()
    })
  ],
  'admin/runners': [at('admin', '/admin/runners')],
  'admin/signup': [at('admin', '/admin/signup')],
  'admin/test-payments': [at('admin', '/admin/test-payments')],
  'admin/users': [
    at('admin', '/admin/users'),
    // With tags in the filter, and the form of a new tag open, its colours and all
    at('admin', '/admin/users', async (page, language) => {
      await makeTags(page)
      await page.reload()
      await page.getByRole('button', { name: messages[language].AdminUsers.tags.new, exact: true }).click()
      await expect(page.getByRole('radio').first()).toBeAttached()
    })
  ],
  'admin/website': [
    at('admin', '/admin/website'),
    // With the first question and answer opened: they are folded until then (I-185)
    at('admin', '/admin/website', async (page) => {
      const questions = page.getByTestId('questions')
      await questions.getByRole('button', { expanded: false }).first().click()
      await expect(questions.getByRole('button', { expanded: true })).toHaveCount(1)
    }),
    // With the last language tab of the questions open (26.5): the tabs wrap and the fields of that language fit
    at('admin', '/admin/website', async (page) => {
      const questions = page.getByTestId('questions')
      await questions.getByRole('tab').last().click()
      await questions.getByRole('button', { expanded: false }).first().click()
    })
  ],
  'admin/users/[userId]': [
    by('admin', (f) => `/admin/users/${f.user}`),
    // With the tags of the service on the page, one of them on the user
    {
      who: 'admin',
      path: (f) => `/admin/users/${f.user}`,
      then: async (page: Page): Promise<void> => {
        const [first] = await makeTags(page)
        await page.request.put(`/api/admin/users/${page.url().split('/').pop() ?? ''}/tags/${first ?? ''}`)
        await page.reload()
      }
    }
  ],
  app: [at('person', '/app'), at('admin', '/app')],
  'app/bots': [at('person', '/app/bots'), at('admin', '/app/bots')],
  'app/bots/[botId]': ofBot(''),
  'app/bots/[botId]/channels': ofBot('/channels'),
  'app/bots/[botId]/draft': ofBot('/draft'),
  'app/bots/[botId]/items': ofBot('/items'),
  'app/bots/[botId]/keys': ofBot('/keys'),
  'app/bots/[botId]/library': ofBot('/library'),
  'app/bots/[botId]/post': ofBot('/post'),
  'app/bots/[botId]/runs': ofBot('/runs'),
  'app/bots/[botId]/runs/[runId]': [
    by('admin', (f) => `/app/bots/${f.bot}/runs/${f.run}`),
    by('admin', (f) => `/app/bots/${f.failedBot}/runs/${f.failedRun}`)
  ],
  'app/bots/[botId]/schedule': ofBot('/schedule'),
  'app/bots/[botId]/search': ofBot('/search'),
  'app/bots/[botId]/sources': ofBot('/sources'),
  'app/bots/[botId]/versions': ofBot('/versions'),
  'app/bots/[botId]/versions/[version]': [
    by('person', (f) => `/app/bots/${f.bot}/versions/1`),
    by('admin', (f) => `/app/bots/${f.versioned}/versions/1`),
    by('admin', (f) => `/app/bots/${f.versioned}/versions/2`)
  ],
  'app/invitations/[token]': [at('person', '/app/invitations/nothing~at-all')],
  'app/keys': [at('person', '/app/keys'), at('admin', '/app/keys')],
  'app/reports': [at('person', '/app/reports')],
  'app/reports/new': [at('person', '/app/reports/new')],
  'app/reports/[reportId]': [at('person', '/app/reports/nothing-is-here')],
  'app/settings': [at('person', '/app/settings'), at('admin', '/app/settings')],
  'app/settings/billing': [at('person', '/app/settings/billing')],
  'app/settings/notifications': [at('person', '/app/settings/notifications')],
  'app/settings/plan-choice': [at('person', '/app/settings/plan-choice')],
  'app/settings/security': [at('person', '/app/settings/security'), at('admin', '/app/settings/security')],
  'app/welcome': [at('person', '/app/welcome')]
}

const visitsOf = (who: Who): Visit[] =>
  Object.values(ROUTES).flatMap((visits) => visits.filter((visit) => visit.who === who))

/** What a page loads for itself has come: the network is quiet, or has been for a moment. */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined)
}

async function shoot(page: Page, language: AccountLanguage, path: string): Promise<void> {
  if (process.env['PHONE_SCREENSHOTS'] === undefined) return
  const folder = join(__dirname, '..', '..', 'test-results', 'phone-screens', language)
  mkdirSync(folder, { recursive: true })
  const name = path.replace(/^\/[a-z]{2}/, '').replace(/[^a-zA-Z0-9]+/g, '_') || 'home'
  await page.screenshot({ path: join(folder, `${name}.png`), fullPage: true })
}

const NEW_LANGUAGES: readonly AccountLanguage[] = ['fr', 'de', 'pl']

/**
 * A page in French, German or Polish has no text of Ukrainian or Russian (task 26.7): the names of the languages are each in their own language, and what is
 * in a field, a select, a tab or a script is what a person wrote or the page's code. The editors of the admin area show the Ukrainian text of what they edit, so
 * the pages of the admin's editors are left out of this check (their own specs read the labels), and so are the admin's pages with data, which show what
 * every other pass of the run made, in its own language (`french.spec.ts`, `german.spec.ts` and `polish.spec.ts` read the admin's pages with none).
 */
async function expectNoCyrillicIn(page: Page, language: AccountLanguage, who: Who, path: string): Promise<void> {
  if (!NEW_LANGUAGES.includes(language) || who === 'admin' || EDITOR_PAGES.test(path) || SHARED_TAGS_PAGE.test(path))
    return
  const text = await page.locator('body').evaluate((body) => {
    const copy = body.cloneNode(true) as HTMLElement
    copy.querySelectorAll('select, textarea, input, script, style, [role="tab"]').forEach((element) => {
      element.remove()
    })
    return copy.textContent
  })
  const found = text
    .replaceAll('Українська', '')
    .replaceAll('Русский', '')
    .match(/.{0,30}\p{Script=Cyrillic}.{0,30}/u)
  expect.soft(found?.[0] ?? '', `${path} has no text of another language`).toBe('')
}

/** A bot's page of the library lists the tags that the whole library holds, which the pass in Russian made in Russian letters. */
const SHARED_TAGS_PAGE = /\/app\/bots\/[^/]+\/library$/

const EDITOR_PAGES = /\/admin\/(website|legal|notices|content)\b/

/** The pages of a user's history of a bot's versions, which answer as pages that do not exist while it is closed to users (I-222). */
const CLOSED_HISTORY = /\/app\/bots\/[^/]+\/versions(\/|$)/

/** Opens a page and reads it; its problems are listed together, softly, so that one pass tells everything that is wrong. */
async function look(page: Page, language: AccountLanguage, visit: Visit, fixture: Fixture): Promise<void> {
  const path = `/${language}${visit.path(fixture)}`
  await test.step(path, async () => {
    const answer = await page.goto(path)
    const missing = path.includes('nothing-is-here') || (!BOT_HISTORY_FOR_USERS && CLOSED_HISTORY.test(path))
    expect.soft(answer?.status(), `${path} answers`).toBe(missing ? 404 : 200)
    await expect.soft(page.getByRole('heading').first(), `${path} has a heading`).toBeVisible()
    await settle(page)
    await expectUsableOnPhone(page, path)
    await expectUsableWhenOpened(page, path)
    await expectNoCyrillicIn(page, language, visit.who, path)
    if (visit.then) {
      await visit.then(page, language)
      await settle(page)
      await expectUsableOnPhone(page, `${path} after its own action`)
    }
    await shoot(page, language, path)
  })
}

async function lookAtAll(page: Page, language: AccountLanguage, who: Who, fixture: Fixture): Promise<void> {
  for (const visit of visitsOf(who)) await look(page, language, visit, fixture)
}

const NO_FIXTURE: Fixture = {
  bot: '',
  longBot: '',
  libraryBot: '',
  versioned: '',
  run: '',
  failedBot: '',
  failedRun: '',
  user: '',
  supportReport: '',
  incident: ''
}

/**
 * The navigation of an area opens and closes: the menu button opens the sheet, which lists every link and can be scrolled to the last, the
 * close button closes it, a link closes it and goes there, and the menu of the person opens and closes with Escape.
 */
async function lookAtNavigation(
  page: Page,
  language: AccountLanguage,
  area: 'app' | 'admin',
  link: string,
  goesTo: string
): Promise<void> {
  await test.step(`the navigation of /${area}`, async () => {
    const text = wordsOf(language)
    await page.goto(`/${language}/${area}`)
    await settle(page)
    const open = page.getByRole('button', { name: text.menu })
    const sheet = page.getByRole('dialog')
    await expect(sheet).toHaveCount(0)

    await open.click()
    await expect.soft(sheet).toBeVisible()
    await expectUsableOnPhone(page, `the menu of /${area}`, false)
    // The admin's menu is in named groups (I-173): the first heading is in the sheet, which scrolls to the last link
    if (area === 'admin') await expect.soft(sheet.getByRole('group', { name: text.adminGroup })).toBeVisible()
    const end = sheet.getByRole('link').last()
    await end.scrollIntoViewIfNeeded()
    const box = await end.boundingBox()
    expect
      .soft((box?.y ?? 0) + (box?.height ?? 0), 'the last link of the menu is on the screen')
      .toBeLessThanOrEqual(812)
    await sheet.getByRole('button', { name: text.close }).click()
    await expect.soft(sheet).toHaveCount(0)

    await open.click()
    await sheet.getByRole('link', { name: link, exact: true }).click()
    await expect.soft(page).toHaveURL(`/${language}/${area}/${goesTo}`)
    await expect.soft(sheet).toHaveCount(0)

    await openUserMenu(page, language)
    await expect.soft(page.getByRole('menu')).toBeVisible()
    await expectUsableOnPhone(page, `the person's menu of /${area}`, false)
    await page.keyboard.press('Escape')
    await expect.soft(page.getByRole('menu')).toHaveCount(0)
  })
}

/**
 * The pass of each language: the pages of a visitor, of a person and of an admin, the notice of cookies, the navigation. The specs of the pass say which
 * languages each runs, so that CI runs them as parts of their own (I-192, `parts.json`).
 */
export function widthPass(languages: readonly AccountLanguage[]): void {
  for (const language of languages) {
    test.describe(`at ${String(PHONE_WIDTH)} pixels in ${language}`, () => {
      test.setTimeout(480_000)

      test('the pages of a visitor', async ({ page }) => {
        await lookAtAll(page, language, 'visitor', NO_FIXTURE)
      })

      test('the website with the notice of cookies and the link to support us', async ({ page }) => {
        // The second web server has both set (playwright.config.ts); nothing leaves the machine
        await page.route(UMAMI_SCRIPT_URL, (route) => route.fulfill({ contentType: 'text/javascript', body: '' }))
        await page.goto(`${SUPPORT_SITE_URL}/${language}`)
        const notice = page.getByRole('region', { name: wordsOf(language).cookies.region })
        await expect(notice).toBeVisible()
        await settle(page)
        // The notice lies over the bottom of the page, as a notice does: what it covers is read again once it is answered
        await expectUsableOnPhone(page, `the cookie notice of /${language}`, false)
        await expect(page.getByRole('link', { name: wordsOf(language).cookies.support }).first()).toBeVisible()
        await shoot(page, language, `/${language}/with-the-notice`)
        await notice.getByRole('checkbox', { name: wordsOf(language).cookies.analytics }).check()
        await notice.getByRole('button', { name: wordsOf(language).cookies.save }).click()
        await expect(notice).toHaveCount(0)
        await expectUsableOnPhone(page, `/${language} after the notice is answered`)
      })

      test('the page of a person on the waiting list', async ({ page, request }) => {
        const { email } = await createAccount(request, language)
        await signInThroughApi(page, { email, password: 'a long enough password', language })
        expect((await page.request.post(`${ADMIN_URL}/?waitlist=${encodeURIComponent(email)}`)).status()).toBe(204)
        await lookAtAll(page, language, 'waiting', NO_FIXTURE)
      })

      test('the page of a person who signed up with Google and has terms to accept', async ({ page }) => {
        await page.goto(`/${language}/sign-up`)
        await page.getByRole('link', { name: wordsOf(language).google }).click()
        await chooseAtGoogle(page, uniqueEmail('google-terms'))
        await expect(page).toHaveURL(new RegExp(`/${language}/accept-terms`))
        await lookAtAll(page, language, 'terms', NO_FIXTURE)
      })

      test('the page of a person whose account is being deleted', async ({ page, request }) => {
        const account = await createAccount(request, language)
        await signInThroughApi(page, account)
        const asked = await page.request.post('/api/account/deletion', { data: { password: account.password } })
        expect(asked.ok()).toBe(true)
        await signInThroughApi(page, account)
        await lookAtAll(page, language, 'deleting', NO_FIXTURE)
      })

      test('the cabinet of a person who has just come', async ({ page }) => {
        await signedInAccount(page, language)
        const bot = await makeBot(page, language)
        await lookAtAll(page, language, 'person', { ...NO_FIXTURE, bot })
        await lookAtNavigation(page, language, 'app', wordsOf(language).bots, 'bots')
      })

      test('the cabinet and the admin area of an admin, with data', async ({ browser, page, request }) => {
        const { email } = await adminOf(page, language, PERMISSIONS)
        expect((await page.request.post(`${ADMIN_URL}/?raiseBotsOf=${encodeURIComponent(email)}`)).status()).toBe(204)

        // A bot that runs and has a failed source and a fixed item that fails, with a post that is sent, and a failed run of a bot of a long name
        // The readers of a bot: one in each state, and a person who joined their own chat and pressed Start by no invitation (27.3)
        await seedReader(page, { nickname: 'phone_active', name: 'An active reader of a long name that goes on' })
        await seedReader(page, { nickname: 'phone_stopped', name: 'Stopped', state: 'stopped' })
        await seedReader(page, { nickname: 'phone_removed', name: 'Removed', state: 'removed', wantsBack: true })
        await joinChat(page, email, 'Own chat')
        const { id: bot, token } = await makePublishingBot(page, language)
        await withFailures(page, bot)
        await page.goto(`/${language}/app/bots/${bot}`)
        await page.getByRole('button', { name: wordsOf(language).run }).click()
        await expect.poll(() => sentBy(page, token), { timeout: 40_000 }).toHaveLength(1)
        const { id: run } = await newestRun(page, bot)
        // The same bot is in the bots library, with no name of its author, and its page there is read with the run that published its post
        const published = await page.request.put(`/api/bots/${bot}/profile`, {
          data: {
            published: true,
            anonymous: true,
            description: 'A bot of the pass at phone width.',
            coverColor: 'teal'
          }
        })
        expect(published.ok()).toBe(true)

        const longBot = await makeBot(
          page,
          language,
          `${UNBROKEN[language].repeat(4)} and a long name of a bot that goes on`
        )
        // A bot of the same long name and one of ordinary size in the bots library, with long tags and a description with an unbroken word
        const libraryBot = await makeBot(page, language, `${UNBROKEN[language].repeat(4)} in the library`)
        for (const n of [1, 2, 3, 4, 5]) {
          const address = `https://feed-${String(n)}.example/${'a-long-path-of-a-feed-'.repeat(4)}rss`
          const added = await page.request.post(`/api/bots/${libraryBot}/sources`, {
            data: { kind: 'feed', address, name: address.slice(0, 100), private: false }
          })
          expect(added.ok(), `the feed ${String(n)} is added`).toBe(true)
        }
        await publishInLibrary(page, libraryBot, {
          tags: ['long-tag-name', `${UNBROKEN[language]}-tag`.toLowerCase()],
          description: `${UNBROKEN[language].repeat(6)} is a word that goes on and on, and then the text goes on for a while longer`
        })
        await publishInLibrary(page, await makeBot(page, language, 'Short'), {
          tags: ['long-tag-name'],
          language: 'en'
        })
        const versioned = await makeBot(page, language, `${UNBROKEN[language].repeat(4)} and its versions`)
        // A save of its settings, so that its second version tells a change with a word that does not break (I-204)
        const first = (await (await page.request.get(`/api/bots/${versioned}`)).json()) as {
          version: number
          configuration: { description: string }
        }
        const saved = await page.request.put(`/api/bots/${versioned}`, {
          data: {
            version: first.version,
            configuration: {
              ...first.configuration,
              description: `${UNBROKEN[language].repeat(5)} is what it gathers now`,
              tags: [`${UNBROKEN[language]}-tag`.toLowerCase()]
            }
          }
        })
        expect(saved.ok()).toBe(true)
        // A draft of the settings of that bot: the page of the draft, and the editors that show it, are read with it (task 21.15)
        const live = (await (await page.request.get(`/api/bots/${longBot}`)).json()) as {
          version: number
          configuration: { schedule: object }
        }
        const drafted = await page.request.put(`/api/bots/${longBot}/draft`, {
          data: {
            version: live.version,
            configuration: { ...live.configuration, schedule: { times: ['06:00', '20:00'] }, itemLimit: 12 }
          }
        })
        expect(drafted.ok()).toBe(true)
        // A bot whose search is refused (the specs' search names an outage): its run fails, as a real one does
        const failing = await makePublishingBot(page, language, 'Energy outage')
        await page.goto(`/${language}/app/bots/${failing.id}`)
        await page.getByRole('button', { name: wordsOf(language).run }).click()
        await expect
          .poll(async () => (await newestRun(page, failing.id).catch(() => ({ state: '' }))).state, { timeout: 40_000 })
          .toBe('failed')
        const failed = await newestRun(page, failing.id)

        // Users of long addresses and names: the admin's list of users, and the page of one of them, who has signed in once (that makes the user)
        const long = await createAccount(request, language, {
          label: 'a-very-long-address-of-a-person-who-signed-up-long'
        })
        const other = await browser.newContext()
        const there = await other.newPage()
        await signInThroughApi(there, long)
        const { id: user } = (await (await there.request.get('/api/account')).json()) as { id: string }
        // A report of that person, of a long unbroken word, for the admins' board of support (task 18.4), and an incident of a long name
        const sent = await there.request.post('/api/support/reports', {
          data: {
            kind: 'problem',
            text: `${UNBROKEN[language].repeat(8)} does not come, and the text goes on for a while longer so that it wraps`,
            pictures: [],
            context: { page: '/app/bots', browser: 'Firefox on Linux', botId: null, runId: null }
          }
        })
        expect(sent.ok()).toBe(true)
        const { id: supportReport } = (await sent.json()) as { id: string }
        const made = await page.request.post(
          `${ADMIN_URL}/?makeIncident=${encodeURIComponent(`${'Unbroken'.repeat(8)}Error`)}&place=${encodeURIComponent('POST:/bots/:botId/a-very-long-route-of-the-service/that-goes-on')}`
        )
        expect(made.ok()).toBe(true)
        const { id: incident } = (await made.json()) as { id: string }
        // The same person asks to delete the account, so that the admin's page of the pending deletions lists a long address (task 13.11)
        expect((await there.request.post('/api/account/deletion', { data: { password: long.password } })).ok()).toBe(
          true
        )
        await other.close()

        // An action of an admin, for the audit log to list: the bot of the long name is paused and resumed
        expect((await page.request.put(`/api/admin/bots/${longBot}/pause`)).ok()).toBe(true)
        expect((await page.request.put(`/api/admin/bots/${longBot}/resume`)).ok()).toBe(true)

        const fixture: Fixture = {
          bot,
          longBot,
          libraryBot,
          versioned,
          run,
          failedBot: failing.id,
          failedRun: failed.id,
          user,
          supportReport,
          incident
        }
        await lookAtAll(page, language, 'admin', fixture)
        await lookAtNavigation(page, language, 'admin', wordsOf(language).users, 'users')
      })
    })
  }
}
