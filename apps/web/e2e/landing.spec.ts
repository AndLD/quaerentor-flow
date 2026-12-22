import { expect, test } from '@playwright/test'
import type { Language } from './support/account'
import { noOverflow } from './support/bots'

// The landing page (task 14.1): its sections in order, the place of the intro video, the links to the documentation and the social project,
// and the main button while the sign-up is open as the specs leave it. The button at each state of the switches is in
// landing-switches.spec.ts, which runs alone since the switches reach every spec that signs up.
const TEXT = {
  uk: {
    promise: 'Те, за чим ви стежите, знайде вас',
    sections: [
      'Як це працює',
      'Один сервіс, будь-яка тема',
      'Що ви отримуєте',
      'Плани',
      'Питання й відповіді',
      'Читати далі'
    ],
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
      'Plans',
      'Questions and answers',
      'Read more'
    ],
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

    test('links to the documentation and the social project, and opens an answer', async ({ page }) => {
      await page.goto(`/${language}`)

      await expect(page.getByRole('link', { name: new RegExp(text.docs) })).toHaveAttribute('href', `/${language}/docs`)
      await expect(page.getByRole('link', { name: new RegExp(text.social) })).toHaveAttribute(
        'href',
        `/${language}/social-project`
      )
      await page.getByText(text.question).click()
      await expect(page.getByText(new RegExp(`^${text.answer}`))).toBeVisible()
      await noOverflow(page)
    })

    test('leads the main button to the sign-up while accounts open by themselves', async ({ page }) => {
      await page.goto(`/${language}`)

      await expect(page.getByRole('link', { name: text.waiting })).toHaveCount(0)
      await page.getByRole('link', { name: text.signUp }).click()
      await expect(page).toHaveURL(`/${language}/sign-up`)
    })
  })
}
