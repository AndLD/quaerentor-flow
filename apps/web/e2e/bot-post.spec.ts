import { expect, test } from '@playwright/test'
import { newBotOf } from '../src/lib/bots/new-bot'
import { signedInAccount } from './support/account'
import { makePublishingBot, noOverflow, sentBy } from './support/bots'

const POST = {
  uk: {
    title: 'Дизайн дописів',
    preview: 'Попередній перегляд',
    footer: 'Рядок 1 у кінці',
    header: 'Заголовок',
    text: 'Текст',
    icon: 'Значок',
    pick: 'Обрати емодзі для «Значок»',
    pickerTitle: 'Емодзі для «Значок»',
    search: 'Шукати емодзі',
    rocket: 'ракета',
    refused: 'Такий шаблон показати не можна.',
    save: 'Зберегти',
    saved: 'Збережено. Діє з наступного запуску.',
    wrongWord: 'У тексті є слово в дужках, якого цей рядок не приймає.',
    sample: 'Приклад ще однієї знахідки цієї теми',
    titles: ['Нова електростанція запрацювала', 'Сонячну станцію відкрили'],
    back: 'Назад до «Energy news»',
    run: 'Запустити зараз',
    itemLimit: 'Знахідок у дописі щонайбільше',
    topicItemLimit: 'Знахідок цієї теми в дописі щонайбільше',
    noChannel: 'Каналу ще немає'
  },
  en: {
    title: 'Post design',
    preview: 'Preview',
    footer: 'Footer line 1',
    header: 'Header',
    text: 'Text',
    icon: 'Icon',
    pick: 'Choose an emoji for “Icon”',
    pickerTitle: 'Emoji for “Icon”',
    search: 'Search emoji',
    rocket: 'rocket',
    refused: 'This template cannot be shown as it is.',
    save: 'Save',
    saved: 'Saved. The next run uses it.',
    wrongWord: 'The text has a word in braces that this line does not take.',
    sample: 'A sample of one more item of this topic',
    titles: ['A new power station has started working', 'A solar station has opened'],
    back: 'Back to Energy news',
    run: 'Run now',
    itemLimit: 'Items in one post, at most',
    topicItemLimit: 'Items of this topic in one post, at most',
    noChannel: 'No channel yet'
  }
} as const

for (const language of ['uk', 'en'] as const) {
  const text = POST[language]

  test.describe(`the post of a bot in ${language}`, () => {
    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
    })

    test('shows a changed footer in the preview, and in the next post that its channel gets', async ({ page }) => {
      const { id, token } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('link', { name: text.title }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      const preview = page.getByRole('region', { name: text.preview })
      await expect(preview.getByText(text.sample)).toBeVisible()
      await expect(preview.getByText('#first')).toBeVisible()

      await page.getByRole('group', { name: 'Energy' }).getByLabel(text.icon, { exact: true }).fill('⚡')
      await page.getByRole('group', { name: text.footer }).getByLabel(text.text).fill('#changed')

      // The preview is of what is typed, before it is saved
      await expect(preview.getByText('#changed')).toBeVisible()
      await expect(preview.getByText('#first')).toHaveCount(0)
      await expect(preview.getByText('⚡ Energy')).toBeVisible()
      await noOverflow(page)
      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(page.getByRole('status')).toHaveText(text.saved)

      await page.getByRole('link', { name: text.back }).click()
      await page.getByRole('button', { name: text.run }).click()

      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
      const [post = ''] = await sentBy(page, token)
      expect(post).toContain('<b>⚡ Energy</b>')
      expect(post).toContain(text.titles[0])
      expect(post).toMatch(/\n\n#changed$/)
    })

    test('picks the icon of a topic from the list of emoji, in a picker that fits the screen (I-190)', async ({
      page
    }) => {
      const { id } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}/post`)
      const preview = page.getByRole('region', { name: text.preview })
      const topic = page.getByRole('group', { name: 'Energy' })
      await expect(preview.getByText(text.sample)).toBeVisible()

      await topic.getByRole('button', { name: text.pick }).click()
      const picker = page.getByRole('dialog', { name: text.pickerTitle })
      await picker.getByRole('searchbox', { name: text.search }).fill(text.rocket)
      const rocket = picker.getByRole('button', { name: text.rocket, exact: true })
      await expect(rocket).toBeVisible()
      const box = await picker.boundingBox()
      const width = page.viewportSize()?.width ?? 0
      expect(box?.x).toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width)
      await noOverflow(page)
      await rocket.click()

      await expect(picker).toHaveCount(0)
      await expect(topic.getByLabel(text.icon, { exact: true })).toHaveValue('🚀')
      await expect(preview.getByText('🚀 Energy')).toBeVisible()
      await noOverflow(page)
    })

    test('holds a lower limit of news items in the next post that its channel gets', async ({ page }) => {
      // A search whose topic names a pair finds two news items of the stub
      const { id, token } = await makePublishingBot(page, language, 'Energy pair')
      await page.goto(`/${language}/app/bots/${id}/post`)
      await page.getByLabel(text.itemLimit).fill('1')
      await noOverflow(page)
      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(page.getByRole('status')).toHaveText(text.saved)

      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.run }).click()

      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
      const [post = ''] = await sentBy(page, token)
      expect(text.titles.filter((title) => post.includes(title))).toHaveLength(1)
    })

    test('holds the limit of a topic in the next post that its channel gets, with none set by default (I-189)', async ({
      page
    }) => {
      const { id, token } = await makePublishingBot(page, language, 'Energy pair')
      await page.goto(`/${language}/app/bots/${id}/post`)
      const limit = page.getByRole('group', { name: 'Energy' }).getByLabel(text.topicItemLimit)
      await expect(limit).toHaveValue('')
      await limit.fill('1')
      await noOverflow(page)
      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(page.getByRole('status')).toHaveText(text.saved)

      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.run }).click()

      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
      const [post = ''] = await sentBy(page, token)
      expect(text.titles.filter((title) => post.includes(title))).toHaveLength(1)
    })

    test('refuses a word that a line does not take, on its field, and keeps the last preview', async ({ page }) => {
      const { id } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}/post`)
      const preview = page.getByRole('region', { name: text.preview })
      await expect(preview.getByText(text.sample)).toBeVisible()
      const header = page.getByRole('group', { name: text.header, exact: true }).getByLabel(text.text)

      // A word alone, which tells no language, so the field says only what is wrong
      await header.fill('{title} {date}')

      await expect(preview.getByText(text.refused)).toBeVisible()
      await expect(preview.getByText(text.sample)).toBeVisible()
      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(header).toHaveAccessibleDescription(text.wrongWord)
      await expect(header).toBeFocused()
      expect(((await (await page.request.get(`/api/bots/${id}`)).json()) as { version: number }).version).toBe(1)
    })

    test('has no template while the bot has no channel', async ({ page }) => {
      const response = await page.request.post('/api/bots', {
        data: newBotOf({ name: 'Energy news', topic: 'Energy' }, language)
      })
      const { id } = (await response.json()) as { id: string }

      await page.goto(`/${language}/app/bots/${id}/post`)

      await expect(page.getByRole('region', { name: text.noChannel })).toBeVisible()
      await expect(page.getByRole('region', { name: text.preview })).toHaveCount(0)
      await noOverflow(page)
    })
  })
}
