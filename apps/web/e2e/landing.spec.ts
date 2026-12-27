import { expect, test } from '@playwright/test'
import type { Language } from './support/account'
import { noOverflow } from './support/bots'

// The landing page (task 14.1; the testimonials' slider is 14.3, built with the fixture e2e/fixtures/testimonials.json in place of the empty
// content file): its sections in order, the place of the intro video, the links to the documentation and the social project,
// and the main button while the sign-up is open as the specs leave it. The button at each state of the switches is in
// landing-switches.spec.ts, which runs alone since the switches reach every spec that signs up.
const TEXT = {
  uk: {
    promise: 'Те, за чим ви стежите, знайде вас',
    sections: [
      'Як це працює',
      'Один сервіс, будь-яка тема',
      'Що ви отримуєте',
      'Що кажуть люди',
      'Плани',
      'Питання й відповіді',
      'Читати далі'
    ],
    testimonials: {
      names: ['Олена з Харкова', 'Тарас', 'Марта'],
      text: 'Налаштувала за десять хвилин, а читаю щодня.',
      next: 'Наступний відгук',
      previous: 'Попередній відгук'
    },
    signUp: 'Зареєструватися',
    waiting: 'Долучитися до списку очікування',
    docs: 'Документація',
    social: 'Соціальний проєкт',
    question: 'Що таке Quaerentor Flow?',
    answer: 'Сервіс, що шукає'
  },
  en: {
    promise: 'What you follow finds you',
    sections: [
      'How it works',
      'One service, any subject',
      'What you get',
      'What people say',
      'Plans',
      'Questions and answers',
      'Read more'
    ],
    testimonials: {
      names: ['Olena from Kharkiv', 'Taras', 'Marta'],
      text: 'I set it up in ten minutes, and I read it every day.',
      next: 'Next testimonial',
      previous: 'Previous testimonial'
    },
    signUp: 'Sign up',
    waiting: 'Join the waiting list',
    docs: 'Documentation',
    social: 'The social project',
    question: 'What is Quaerentor Flow?',
    answer: 'A service that searches'
  }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the landing page in ${language}`, () => {
    test('says the promise, has its sections in order and the place of the intro video', async ({ page }) => {
      await page.goto(`/${language}`)

      await expect(page.locator('html')).toHaveAttribute('lang', language)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.promise)
      await expect(page.getByRole('heading', { level: 2 })).toHaveText([...text.sections])
      await expect(page.getByTestId('intro-video')).toBeVisible()
      await expect(page.getByTestId('intro-video').locator('img')).toBeVisible()
      await noOverflow(page)
    })

    test('links to the documentation, has no card of the social project while it is hidden, and opens an answer', async ({
      page
    }) => {
      await page.goto(`/${language}`)

      await expect(page.getByRole('main').getByRole('link', { name: new RegExp(text.docs) })).toHaveAttribute(
        'href',
        `/${language}/docs`
      )
      // The social project's page is content that an admin makes visible (task 14.14); its own spec switches it on
      await expect(page.getByRole('link', { name: new RegExp(text.social) })).toHaveCount(0)
      await page.getByText(text.question).click()
      await expect(page.getByText(new RegExp(`^${text.answer}`))).toBeVisible()
      await noOverflow(page)
    })

    test('shows the testimonials in a slider that steps by a card, from the fixture file', async ({ page }) => {
      await page.goto(`/${language}`)

      const cards = page.getByTestId('testimonial')
      await expect(cards).toHaveCount(text.testimonials.names.length)
      await expect(page.getByText(text.testimonials.names[0])).toBeVisible()
      await expect(cards.first().locator('img')).toBeVisible()
      await expect(cards.nth(1).locator('img')).toHaveCount(0)
      await noOverflow(page)

      // The last card lies out of the slider's view until the slider is stepped to the end; each step is a smooth scroll, awaited to its end
      const track = page.getByTestId('testimonial-track')
      const scrolledTo = async (): Promise<number> => {
        let before = -1
        await expect
          .poll(async () => {
            const now = await track.evaluate((element) => element.scrollLeft)
            const settled = now === before
            before = now
            return settled
          })
          .toBe(true)
        return before
      }
      await expect(cards.last()).not.toBeInViewport()
      expect(await scrolledTo()).toBe(0)

      await page.getByRole('button', { name: text.testimonials.next }).click()
      const first = await scrolledTo()
      expect(first).toBeGreaterThan(0)
      await expect(cards.nth(1)).toBeInViewport({ ratio: 0.9 })

      await page.getByRole('button', { name: text.testimonials.next }).click()
      const second = await scrolledTo()
      expect(second).toBeGreaterThanOrEqual(first)
      await expect(cards.last()).toBeInViewport({ ratio: 0.9 })

      await page.getByRole('button', { name: text.testimonials.previous }).click()
      expect(await scrolledTo()).toBeLessThan(second)
      await noOverflow(page)
    })

    test('leads the main button to the sign-up while accounts open by themselves', async ({ page }) => {
      await page.goto(`/${language}`)

      await expect(page.getByRole('link', { name: text.waiting })).toHaveCount(0)
      await page.getByRole('main').getByRole('link', { name: text.signUp }).click()
      await expect(page).toHaveURL(`/${language}/sign-up`)
    })
  })
}
