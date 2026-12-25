import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'

const ITEMS = {
  uk: {
    title: 'Сталі рядки',
    none: 'Ваш тариф не має сталих рядків.',
    limit: 'Ваш тариф дозволяє не більше ніж 1 сталий рядок в одному боті.',
    add: 'Додати рядок із запитом',
    text: 'Текст рядка',
    subject: 'Про що він, по одному в рядку',
    link: 'Посилання на джерело',
    label: 'Назва джерела',
    url: 'Адреса',
    headers: 'Заголовки, по одному Name: value в рядку',
    secret: 'Значення API_KEY',
    saveValue: 'Зберегти значення',
    name: 'Назва значення',
    place: 'Шлях JSON',
    test: 'Перевірити запит',
    save: 'Зберегти',
    saved: 'Збережено. Діє з наступного запуску.',
    savedKey: 'Збережено: …-123.',
    badUrl: 'Введіть адресу HTTPS.',
    help: 'Що таке сталі рядки?',
    helpText: /рядок пропускається, а допис усе одно виходить/,
    editValue: 'Змінити значення 1',
    editRequest: 'Змінити запит 1',
    addValue: 'Додати значення',
    removeValue: 'Вилучити значення 2',
    yes: 'Так, вилучити',
    done: 'Готово',
    valueLine: 'Значення 1: USD (число)',
    requestLine: 'Запит 1: GET https://data.e2e.test/rates',
    blocked: 'Запит заблоковано (forbidden-address)'
  },
  en: {
    title: 'Fixed items',
    none: 'Your plan has no fixed items.',
    limit: 'Your plan allows no more than 1 fixed item in a bot.',
    add: 'Add an item filled by a request',
    text: 'Text of the line',
    subject: 'What it is about, one per line',
    link: 'Link of the source',
    label: 'Name of the source',
    url: 'Address',
    headers: 'Headers, one Name: value per line',
    secret: 'Value of API_KEY',
    saveValue: 'Save the value',
    name: 'Name of the value',
    place: 'JSON path',
    test: 'Test the request',
    save: 'Save',
    saved: 'Saved. The next run uses it.',
    savedKey: 'Saved: …-123.',
    badUrl: 'Enter an HTTPS address.',
    help: 'What are fixed items?',
    helpText: /left out and the post still goes out/,
    editValue: 'Edit value 1',
    editRequest: 'Edit request 1',
    addValue: 'Add a value',
    removeValue: 'Remove value 2',
    yes: 'Yes, remove',
    done: 'Done',
    valueLine: 'Value 1: USD (number)',
    requestLine: 'Request 1: GET https://data.e2e.test/rates',
    blocked: 'The request was blocked (forbidden-address)'
  },
  ru: {
    title: 'Фиксированные строки',
    none: 'В вашем тарифе нет фиксированных пунктов.',
    limit: 'Ваш тариф допускает не более 1 фиксированного пункта в одном боте.',
    add: 'Добавить пункт с запросом',
    text: 'Текст пункта',
    subject: 'О чем он, по одному в строке',
    link: 'Ссылка на источник',
    label: 'Название источника',
    url: 'Адрес',
    headers: 'Заголовки, по одному Name: value в строке',
    secret: 'Значение API_KEY',
    saveValue: 'Сохранить значение',
    name: 'Название значения',
    place: 'Путь JSON',
    test: 'Проверить запрос',
    save: 'Сохранить',
    saved: 'Сохранено. Действует со следующего запуска.',
    savedKey: 'Сохранено: …-123.',
    badUrl: 'Введите адрес HTTPS.',
    help: 'Что такое фиксированные пункты?',
    helpText: /пункт пропускается, а пост все равно выходит/,
    editValue: 'Изменить значение 1',
    editRequest: 'Изменить запрос 1',
    addValue: 'Добавить значение',
    removeValue: 'Удалить значение 2',
    yes: 'Да, удалить',
    done: 'Готово',
    valueLine: 'Значение 1: USD (числовое)',
    requestLine: 'Запрос 1: GET https://data.e2e.test/rates',
    blocked: 'Запрос заблокирован (forbidden-address)'
  }
} as const

for (const language of ['uk', 'en', 'ru'] as const) {
  const text = ITEMS[language]

  test.describe(`the fixed items in ${language}`, () => {
    test('are none on the Free plan', async ({ page }) => {
      await signedInAccount(page, language)
      const id = await makeBot(page, language)

      await page.goto(`/${language}/app/bots/${id}`)
      // The explanation opens by a press, from the setup of the bot and from the editor, and gives the focus back
      await page.getByRole('button', { name: text.help }).click()
      await expect(page.getByRole('dialog')).toContainText(text.helpText)
      await noOverflow(page)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(page.getByRole('button', { name: text.help })).toBeFocused()
      await page.getByRole('link', { name: text.title }).click()

      const help = page.getByRole('button', { name: text.help })
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await page.waitForLoadState('networkidle')
      await help.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog')).toContainText(text.helpText)
      const panel = await page.getByRole('dialog').boundingBox()
      expect((panel?.x ?? 0) + (panel?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0)
      await page.keyboard.press('Escape')
      await expect(help).toBeFocused()

      await expect(page.getByText(text.none)).toBeVisible()
      await expect(page.getByRole('button', { name: text.add })).toBeDisabled()
    })

    test('take a request, test it against a local server, keep its key and stop at the limit of the plan', async ({
      page
    }) => {
      const { email } = await signedInAccount(page, language)
      const id = await makeBot(page, language)
      expect((await page.request.post(`${ADMIN_URL}/?allowItemOf=${encodeURIComponent(email)}`)).ok()).toBe(true)
      await page.goto(`/${language}/app/bots/${id}/items`)

      await page.getByRole('button', { name: text.add }).click()
      await page.getByLabel(text.text, { exact: true }).fill('USD {USD}')
      await page.getByLabel(text.subject).fill('dollar rate')
      await page.getByLabel(text.link).fill('https://data.e2e.test/')
      await page.getByLabel(text.label).fill('Rates')
      // The first value of a new item is open, and its request opens in its place
      await page.getByLabel(text.name).fill('USD')
      await page.getByRole('textbox', { name: text.place }).fill('$.rate')
      await expect(page.getByText(text.valueLine)).toBeVisible()
      await page.getByRole('button', { name: text.editRequest }).click()
      await expect(page.getByLabel(text.name)).toBeHidden()
      await page.getByLabel(text.url, { exact: true }).fill('https://127.0.0.1/rates')
      // The key is not written in the header: its name is, and the value is kept apart, saved by its own button and never read back
      await page.getByLabel(text.headers).fill('X-API-Key: {secret:API_KEY}')
      await page.getByLabel(text.secret).first().fill('a-key-of-the-user-123')
      await page.getByRole('button', { name: text.saveValue }).first().click()
      await expect(page.getByText(text.savedKey).first()).toBeVisible()
      await noOverflow(page)

      // A private address is never asked
      await page.getByRole('button', { name: text.test }).click()
      await expect(page.getByText(text.blocked)).toBeVisible()
      await page.getByLabel(text.url, { exact: true }).fill('https://data.e2e.test/rates')
      await page.getByRole('button', { name: text.test }).click()
      await expect(page.getByRole('definition')).toHaveText('41.5')
      // The answer repeats the key, which the test hides
      await expect(page.locator('pre')).toContainText('••••')
      await expect(page.locator('pre')).not.toContainText('a-key-of-the-user-123')
      await noOverflow(page)

      // A long address is cut to the width of the line, and a removal asks first
      await page.getByLabel(text.url, { exact: true }).fill(`https://data.e2e.test/rates/${'a'.repeat(150)}`)
      await page.getByRole('button', { name: text.done }).click()
      await noOverflow(page)
      await page.getByRole('button', { name: text.editRequest }).click()
      await page.getByLabel(text.url, { exact: true }).fill('https://data.e2e.test/rates')
      await page.getByRole('button', { name: text.addValue }).click()
      await page.getByRole('button', { name: text.removeValue }).click()
      await page.getByRole('button', { name: text.yes }).click()
      await expect(page.getByRole('button', { name: text.removeValue })).toBeHidden()

      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(page.getByText(text.saved)).toBeVisible()
      await page.reload()
      // Every line is shut at first, and says what it holds
      await expect(page.getByLabel(text.url, { exact: true })).toBeHidden()
      await expect(page.getByText(text.requestLine)).toBeVisible()
      await page.getByRole('button', { name: text.editRequest }).click()
      await expect(page.getByLabel(text.url, { exact: true })).toHaveValue('https://data.e2e.test/rates')
      await expect(page.getByText(text.savedKey).first()).toBeVisible()
      await expect(page.getByLabel(text.secret).first()).toHaveValue('')
      // The saved bot holds the name and never the value
      const saved = await (await page.request.get(`/api/bots/${id}`)).text()
      expect(saved).toContain('{secret:API_KEY}')
      expect(saved).not.toContain('a-key-of-the-user-123')
      expect(await (await page.request.get(`/api/bots/${id}/request-secrets`)).text()).not.toContain(
        'a-key-of-the-user-123'
      )
      await expect(page.getByText(text.limit)).toBeVisible()
      await expect(page.getByRole('button', { name: text.add })).toBeDisabled()

      // A second item is refused by the API too
      const bot = (await (await page.request.get(`/api/bots/${id}`)).json()) as {
        version: number
        configuration: { topics: { fixedItems: { id: string }[] }[] }
      }
      const [topic] = bot.configuration.topics
      const item = topic?.fixedItems[0]
      if (topic === undefined || item === undefined) throw new Error('The item was not saved')
      topic.fixedItems.push({ ...item, id: 'second' })
      const { version, configuration } = bot
      const refused = await page.request.put(`/api/bots/${id}`, { data: { version, configuration } })
      expect([refused.status(), ((await refused.json()) as { code: string }).code]).toEqual([403, 'fixed_item_limit'])

      await page.getByLabel(text.url, { exact: true }).fill('http://data.e2e.test/rates')
      await page.getByRole('button', { name: text.done }).click()
      await page.getByRole('button', { name: text.save, exact: true }).click()
      // The line that has the error opens by itself
      await expect(page.getByText(text.badUrl)).toBeVisible()
      await expect(page.getByRole('button', { name: text.editRequest })).toHaveAttribute('aria-expanded', 'true')
      await noOverflow(page)
    })
  })
}
