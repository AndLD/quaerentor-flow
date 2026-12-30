import AxeBuilder from '@axe-core/playwright'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { type Account, type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, noOverflow } from './support/bots'
import { expectTable } from './support/table'

// The users of the admin area (task 13.3): the search and the page of a user, the block with its effect on the user's requests and bots, and a
// raised limit that the user finds in their cabinet. The users of the shared store are many: each spec finds its own by the email.

const TEXT = {
  uk: {
    table: 'Користувачі',
    columns: ['Пошта', 'Ім’я', 'Доступ', 'Тариф', 'Реєстрація', 'Адмін', 'Теги', 'Дії'],
    searchLabel: 'Пошта, ім’я чи ідентифікатор',
    search: 'Шукати',
    none: 'Жоден користувач не підходить під пошук.',
    block: 'Заблокувати',
    blockNow: 'Заблокувати зараз',
    blocked: 'Цього користувача заблоковано.',
    unblock: 'Розблокувати',
    pausedByBlock: 'призупинено блокуванням',
    limitBots: 'Кількість ботів',
    save: 'Зберегти ліміти',
    saved: 'Ліміти збережено.',
    limitError: 'Введіть ціле число від 0 до 1 000 000 або залиште порожнім.',
    unlimitedBots: 'Кількість ботів: без обмеження',
    presetsLink: 'Набори',
    presetNew: 'Новий набір',
    presetName: 'Назва набору',
    presetMake: 'Створити набір',
    presetApply: (name: string) => `Застосувати ${name} до цього користувача`,
    presetConfirm: (name: string) => `Підтвердити застосування ${name}`,
    presetChange: 'Кількість ботів: зараз 1, з набором 5',
    presetApplied: (name: string) => `${name} застосовано. Користувача сповіщено.`,
    presetDelete: (name: string) => `Видалити ${name}`,
    presetConfirmDelete: (name: string) => `Підтвердити видалення ${name}`,
    presetNone: 'Наборів ще немає.',
    tagNew: 'Новий тег',
    tagTitle: 'Назва тега',
    tagMake: 'Створити тег',
    tagFilter: 'Теги',
    tagCard: 'Теги цього користувача',
    tagPut: (title: string) => `Поставити ${title} цьому користувачу`,
    tagTake: (title: string) => `Зняти ${title} з цього користувача`,
    tagTaken: 'Інший тег має таку назву (без огляду на регістр). Виберіть іншу.',
    tagDelete: (title: string) => `Видалити ${title}`,
    tagConfirmDelete: (title: string) => `Підтвердити видалення ${title}`,
    tagColour: 'Бірюзовий',
    tagHolders: 'Його має 1 користувач',
    legalTitle: 'Прийняті юридичні тексти',
    terms: /Умови користування, версія \d{4}-\d{2}-\d{2}/,
    privacy: /Політика конфіденційності, версія \d{4}-\d{2}-\d{2}/,
    serviceOn: 'Боти працюють на ключах сервісу.',
    serviceOnButton: 'Перевести ботів на ключі сервісу',
    serviceOffButton: 'Повернути ботів на власні ключі користувача',
    serviceOwn: /Боти працюють на власних ключах користувача/,
    cabinetKeysTitle: 'Ваші боти працюють на ключах сервісу',
    cabinetBots: 'Боти',
    cabinetNoLimit: 'без обмеження',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    table: 'Users',
    columns: ['Email', 'Name', 'Access', 'Plan', 'Signed up', 'Admin', 'Tags', 'Actions'],
    searchLabel: 'Email, name or id',
    search: 'Search',
    none: 'No user matches the search.',
    block: 'Block',
    blockNow: 'Block',
    blocked: 'This user is blocked.',
    unblock: 'Unblock',
    pausedByBlock: 'paused by the block',
    limitBots: 'Number of bots',
    save: 'Save the limits',
    saved: 'The limits are saved.',
    limitError: 'Enter a whole number from 0 to 1,000,000, or leave it empty.',
    unlimitedBots: 'Number of bots: unlimited',
    presetsLink: 'Presets',
    presetNew: 'New preset',
    presetName: 'Name of the preset',
    presetMake: 'Make the preset',
    presetApply: (name: string) => `Apply ${name} to this user`,
    presetConfirm: (name: string) => `Confirm applying ${name}`,
    presetChange: 'Number of bots: 1 now, 5 with the preset',
    presetApplied: (name: string) => `${name} is applied. The user is told.`,
    presetDelete: (name: string) => `Delete ${name}`,
    presetConfirmDelete: (name: string) => `Confirm deleting ${name}`,
    presetNone: 'No preset yet.',
    tagNew: 'New tag',
    tagTitle: 'Title of the tag',
    tagMake: 'Make the tag',
    tagFilter: 'Tags',
    tagCard: 'Tags of this user',
    tagPut: (title: string) => `Put ${title} on this user`,
    tagTake: (title: string) => `Take ${title} from this user`,
    tagTaken: 'Another tag has this title, in any case. Choose another one.',
    tagDelete: (title: string) => `Delete ${title}`,
    tagConfirmDelete: (title: string) => `Confirm deleting ${title}`,
    tagColour: 'Teal',
    tagHolders: '1 user holds it',
    legalTitle: 'Accepted legal texts',
    terms: /Terms of use, version \d{4}-\d{2}-\d{2}/,
    privacy: /Privacy policy, version \d{4}-\d{2}-\d{2}/,
    serviceOn: 'The bots work on the service’s keys.',
    serviceOnButton: 'Put the bots on the service’s keys',
    serviceOffButton: 'Put the bots on the user’s own keys',
    serviceOwn: /The bots work on the user’s own keys/,
    cabinetKeysTitle: 'Your bots work on the service’s keys',
    cabinetBots: 'Bots',
    cabinetNoLimit: 'no limit',
    notFound: 'Page not found'
  }
} as const satisfies Record<Language, object>

const codeOf = async (response: { json: () => Promise<unknown> }): Promise<string> =>
  ((await response.json()) as { code: string }).code

/** The text on the page that is hard to read in the theme the page is in, as axe sees the colours. */
async function contrastIssues(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()
  return violations.flatMap(({ nodes }) =>
    nodes.map(({ target, any }) => `${target.join(' ')}: ${any.map((check) => check.message).join(' ')}`)
  )
}

/** A person with a bot, in a browser of their own. */
async function personWithBot(browser: Browser, language: Language): Promise<{ page: Page; person: Account }> {
  const page = await (await browser.newContext()).newPage()
  const person = await signedInAccount(page, language)
  await makeBot(page, language, 'Energy news')
  return { page, person }
}

/** The admin's page of the user of an email, found by the search. */
async function openUser(page: Page, language: Language, email: string): Promise<void> {
  const text = TEXT[language]
  await page.goto(`/${language}/admin/users`)
  await page.getByLabel(text.searchLabel).fill(email)
  await page.getByRole('button', { name: text.search }).click()
  await expect(page.getByRole('rowheader', { name: email })).toBeVisible()
  await expectTable(page, text.table, text.columns)
  await page.getByRole('link', { name: email }).click()
  await expect(page.getByRole('heading', { level: 2, name: email })).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]{36}$/)
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the users of the admin area in ${language}`, () => {
    test('finds a user by their email, and tells when no one matches', async ({ browser, page }) => {
      await adminOf(page, language, ['users.view'])
      const { person } = await personWithBot(browser, language)

      await openUser(page, language, person.email)
      await expect(page.getByText('Energy news')).toBeVisible()

      await page.goto(`/${language}/admin/users`)
      await page.getByLabel(text.searchLabel).fill(`nobody-${person.email}`)
      await page.getByRole('button', { name: text.search }).click()
      await expect(page.getByText(text.none)).toBeVisible()
      // A page of a user that is not there is not found, and a viewer has no button to block or to raise
      await page.goto(`/${language}/admin/users/00000000-0000-4000-8000-00000000ffff`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.notFound)
    })

    test('shows the versions of the legal texts the user accepted at the sign-up, with the time, to a viewer (I-152)', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['users.view'])
      const { page: user, person } = await personWithBot(browser, language)

      await openUser(page, language, person.email)
      const card = page.getByRole('region', { name: text.legalTitle })
      await expect(card.getByText(text.terms)).toBeVisible()
      await expect(card.getByText(text.privacy)).toBeVisible()
      await expect(card.locator('time')).toHaveCount(2)
      await noOverflow(page)
      await user.context().close()
    })

    test('blocks a user: their next request and sign-in are refused and their bot is paused, until it is undone', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['users.view', 'users.manage'])
      const { page: user, person } = await personWithBot(browser, language)
      expect((await user.request.get('/api/bots')).status()).toBe(200)

      await openUser(page, language, person.email)
      await page.getByRole('button', { name: text.block, exact: true }).click()
      await page.getByRole('button', { name: new RegExp(`${text.blockNow}.*${person.email}`) }).click()
      await expect(page.getByText(text.blocked)).toBeVisible()
      await expect(page.getByText(text.pausedByBlock)).toBeVisible()

      // Refused at the next request, and at the sign-in
      expect((await user.request.get('/api/bots')).status()).toBe(401)
      const again = await user.request.post('/api/session', {
        data: { email: person.email, password: person.password }
      })
      expect([again.status(), await codeOf(again)]).toEqual([403, 'account_blocked'])

      await page.getByRole('button', { name: text.unblock }).click()
      await expect(page.getByText(text.blocked)).toHaveCount(0)
      const back = await user.request.post('/api/session', { data: { email: person.email, password: person.password } })
      expect(back.status()).toBe(200)
      // The bot stays paused for its user to resume
      const bots = (await (await user.request.get('/api/bots')).json()) as {
        bots: { state: string; pauseReason: string }[]
      }
      expect(bots.bots.map(({ state, pauseReason }) => [state, pauseReason])).toEqual([['paused', 'blocked']])
      await user.context().close()
    })

    test('raises a limit for a user, which they find in their cabinet, and refuses what is not a number', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['users.view', 'users.limits'])
      const { page: user, person } = await personWithBot(browser, language)
      const limits = async (): Promise<number> =>
        ((await (await user.request.get('/api/account/limits')).json()) as { limits: { bots: number } }).limits.bots
      expect(await limits()).toBe(1)

      await openUser(page, language, person.email)
      await page.getByLabel(text.limitBots, { exact: true }).fill('many')
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.limitError)).toBeVisible()
      expect(await limits()).toBe(1)

      await page.getByLabel(text.limitBots, { exact: true }).fill('5')
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.saved)).toBeVisible()
      expect(await limits()).toBe(5)

      await page.getByLabel(text.limitBots, { exact: true }).fill('')
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.saved)).toBeVisible()
      expect(await limits()).toBe(1)
      await user.context().close()
    })

    test('puts a user’s bots on the service’s keys and back, and the user is asked for no key meanwhile (13.21)', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['users.view', 'users.limits'])
      const { page: user, person } = await personWithBot(browser, language)
      const onServiceKeys = async (): Promise<boolean> =>
        ((await (await user.request.get('/api/account/keys')).json()) as { serviceKeys: boolean }).serviceKeys
      expect(await onServiceKeys()).toBe(false)

      await openUser(page, language, person.email)
      await expect(page.getByText(text.serviceOwn)).toBeVisible()
      await page.getByRole('button', { name: text.serviceOnButton }).click()
      await expect(page.getByText(text.serviceOn, { exact: false })).toBeVisible()
      await noOverflow(page)
      expect(await onServiceKeys()).toBe(true)

      await user.goto(`/${language}/app/keys`)
      await expect(user.getByRole('heading', { name: text.cabinetKeysTitle })).toBeVisible()
      await noOverflow(user)

      await page.getByRole('button', { name: text.serviceOffButton }).click()
      await expect(page.getByText(text.serviceOwn)).toBeVisible()
      expect(await onServiceKeys()).toBe(false)
      await user.context().close()
    })

    test('makes a limit unlimited, which the user finds in their cabinet in words, and takes it back', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['users.view', 'users.limits'])
      const { page: user, person } = await personWithBot(browser, language)
      const bots = async (): Promise<unknown> =>
        ((await (await user.request.get('/api/account/limits')).json()) as { limits: { bots: unknown } }).limits.bots

      await openUser(page, language, person.email)
      await page.getByRole('checkbox', { name: text.unlimitedBots }).click()
      await expect(page.getByLabel(text.limitBots, { exact: true })).toBeDisabled()
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.saved)).toBeVisible()
      expect(await bots()).toBe('unlimited')
      await noOverflow(page)

      // The cabinet says it in words, where it showed a number
      await user.goto(`/${language}/app`)
      await expect(user.getByText(text.cabinetNoLimit).first()).toBeVisible()
      await noOverflow(user)

      await page.getByRole('checkbox', { name: text.unlimitedBots }).click()
      await expect(page.getByLabel(text.limitBots, { exact: true })).toBeEnabled()
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.saved)).toBeVisible()
      expect(await bots()).toBe(1)
      await user.context().close()
    })

    test('makes a preset of limits on the page Defaults, says what applying it changes, applies it, and deletes it', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['users.view', 'users.limits'])
      const { page: user, person } = await personWithBot(browser, language)
      const name = `Pilot ${language} ${String(Date.now())}`
      const bots = async (): Promise<unknown> =>
        ((await (await user.request.get('/api/account/limits')).json()) as { limits: { bots: unknown } }).limits.bots

      // A user's page leads to the section of the presets, which an admin with users.limits alone opens (I-241)
      await openUser(page, language, person.email)
      await expect(page.getByRole('button', { name: text.presetNew })).toHaveCount(0)
      await page.getByRole('link', { name: text.presetsLink, exact: true }).click()
      await expect(page).toHaveURL(/\/admin\/defaults#presets$/)
      await expect(page.locator('#presets')).toBeInViewport()
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
      await page.getByRole('button', { name: text.presetNew }).click()
      const form = page.getByRole('form', { name: /^(New preset of limits|Новий набір лімітів)$/ })
      await form.getByLabel(text.presetName).fill(name)
      await form.getByLabel(text.limitBots, { exact: true }).fill('5')
      await noOverflow(page)
      await form.getByRole('button', { name: text.presetMake }).click()
      await expect(page.getByRole('heading', { name })).toBeVisible()

      // The page of the user says what will change before anything is applied
      await openUser(page, language, person.email)
      await page.getByRole('button', { name: text.presetApply(name) }).click()
      await expect(page.getByText(text.presetChange)).toBeVisible()
      expect(await bots()).toBe(1)
      await noOverflow(page)
      await page.getByRole('button', { name: text.presetConfirm(name) }).click()
      await expect(page.getByText(text.presetApplied(name))).toBeVisible()
      expect(await bots()).toBe(5)

      await page.goto(`/${language}/admin/defaults#presets`)
      await page.getByRole('button', { name: text.presetDelete(name) }).click()
      await page.getByRole('button', { name: text.presetConfirmDelete(name) }).click()
      await expect(page.getByRole('heading', { name })).toHaveCount(0)
      // A preset deleted changes no user
      expect(await bots()).toBe(5)
      await user.context().close()
    })

    test('puts tags on a user, shows them in the list, filters by them, hides them from the user, and has the colours readable in both themes', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['users.view', 'users.manage'])
      const { page: user, person } = await personWithBot(browser, language)
      const title = `Tag ${language} ${String(Date.now())}`

      await page.goto(`/${language}/admin/users`)
      await page.getByRole('button', { name: text.tagNew }).click()
      await page.getByLabel(text.tagTitle).fill(title)
      await page.getByRole('radio', { name: text.tagColour }).check({ force: true })
      await noOverflow(page)
      await page.getByRole('button', { name: text.tagMake }).click()
      await expect(page.getByRole('list').getByText(title, { exact: true })).toBeVisible()
      // The same title in another case is refused
      await page.getByRole('button', { name: text.tagNew }).click()
      await page.getByLabel(text.tagTitle).fill(title.toUpperCase())
      await page.getByRole('radio', { name: text.tagColour }).check({ force: true })
      await page.getByRole('button', { name: text.tagMake }).click()
      await expect(page.getByText(text.tagTaken)).toBeVisible()

      await openUser(page, language, person.email)
      await page.getByRole('button', { name: text.tagPut(title) }).click()
      await expect(page.getByRole('button', { name: text.tagTake(title) })).toHaveAttribute('aria-pressed', 'true')
      await noOverflow(page)
      for (const colorScheme of ['light', 'dark'] as const) {
        // A page that is loaded in the theme, since the colours of a page that changes it are in a transition when they are read
        await page.emulateMedia({ colorScheme })
        await page.reload()
        await expect(page.getByRole('main')).toBeVisible()
        expect(await contrastIssues(page)).toEqual([])
      }

      // The list shows the tag, and the filter keeps the users who hold it
      await page.goto(`/${language}/admin/users`)
      await page.getByRole('group', { name: text.tagFilter }).getByRole('button', { name: title }).click()
      const row = page.getByRole('rowheader', { name: person.email })
      await expect(row).toBeVisible()
      await expect(page.getByRole('rowheader')).toHaveCount(1)
      await expect(page.getByRole('row', { name: new RegExp(title) })).toBeVisible()
      await noOverflow(page)
      for (const colorScheme of ['light', 'dark'] as const) {
        // A page that is loaded in the theme, since the colours of a page that changes it are in a transition when they are read
        await page.emulateMedia({ colorScheme })
        await page.reload()
        await expect(page.getByRole('main')).toBeVisible()
        expect(await contrastIssues(page)).toEqual([])
      }

      // The user does not read it, and the tag deleted leaves the user
      expect(JSON.stringify(await (await user.request.get('/api/account')).json())).not.toContain(title)
      await page.getByRole('button', { name: text.tagDelete(title) }).click()
      await expect(page.getByText(text.tagHolders).first()).toBeVisible()
      await page.getByRole('button', { name: text.tagConfirmDelete(title) }).click()
      await expect(page.getByRole('list').getByText(title, { exact: true })).toHaveCount(0)
      await user.context().close()
    })

    test('shows a viewer no button to block and no limits, and refuses their endpoints', async ({ browser, page }) => {
      await adminOf(page, language, ['users.view'])
      const { page: user, person } = await personWithBot(browser, language)

      await openUser(page, language, person.email)
      await expect(page.getByRole('button', { name: text.block, exact: true })).toHaveCount(0)
      await expect(page.getByRole('button', { name: text.save })).toHaveCount(0)
      const id = page.url().split('/').pop() ?? ''
      expect((await page.request.put(`/api/admin/users/${id}/block`)).status()).toBe(403)
      expect((await user.request.get('/api/bots')).status()).toBe(200)
      await user.context().close()
    })
  })
}
