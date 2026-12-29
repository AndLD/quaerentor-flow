import { type Browser, expect, type Locator, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type Language } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'
import { openLanguage } from './support/language-tabs'

// The words of the website in the admin area (task 14.10): the landing page's texts, its questions and answers and its testimonials, and the
// texts of the social project's page. What an admin saves is the service's one state, which every spec that opens the landing page reads, so this
// spec runs by itself, after the others (playwright.config.ts); each test puts back what it changed, and the API does when it fails halfway.

test.describe.configure({ mode: 'serial' })

const MARK = { uk: 'Змінений заголовок', en: 'Changed heading' } as const
const ORIGINAL_HEADING = { uk: 'Як це працює', en: 'How it works' } as const
const SHIPPED_QUESTIONS = 5
/** A picture of one pixel, which the page redraws as a JPEG square before it sends it. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

const TEXT = {
  uk: {
    title: 'Тексти сайту',
    landing: 'Тексти головної сторінки',
    social: 'Тексти сторінки проєкту',
    saveTexts: 'Зберегти тексти',
    savedTexts: /^Збережено\. Сторінки вже показують ці тексти\./,
    restoreText: 'Повернути стандартний текст',
    invalidText: /^Текст має бути не довшим за 2000 символів/,
    questions: 'Запитання й відповіді',
    questionsSection: 'Питання й відповіді',
    addQuestion: 'Додати запитання',
    saveQuestions: 'Зберегти запитання',
    savedQuestions: /^Збережено\. Головна сторінка вже показує ці запитання\./,
    restoreQuestions: 'Повернути стандартні запитання',
    testimonials: 'Відгуки',
    addTestimonial: 'Додати відгук',
    saveTestimonials: 'Зберегти відгуки',
    savedTestimonials: /^Збережено\. Головна сторінка вже показує ці відгуки\./,
    restoreTestimonials: 'Повернути файл вмісту',
    people: 'Що кажуть люди',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    title: 'Texts of the website',
    landing: 'Texts of the landing page',
    social: 'Texts of the project’s page',
    saveTexts: 'Save the texts',
    savedTexts: /^Saved\. The pages show the texts now\./,
    restoreText: 'Back to the shipped text',
    invalidText: /^A text must be at most 2000 characters/,
    questions: 'Questions and answers',
    questionsSection: 'Questions and answers',
    addQuestion: 'Add a question',
    saveQuestions: 'Save the questions',
    savedQuestions: /^Saved\. The landing page shows these questions now\./,
    restoreQuestions: 'Back to the shipped questions',
    testimonials: 'Testimonials',
    addTestimonial: 'Add a testimonial',
    saveTestimonials: 'Save the testimonials',
    savedTestimonials: /^Saved\. The landing page shows these testimonials now\./,
    restoreTestimonials: 'Back to the content file',
    people: 'What people say',
    notFound: 'Page not found'
  }
} as const satisfies Record<Language, object>

/** A visitor with no session, in a browser of their own. */
async function visitor(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage()
}

/** Puts back everything the spec may have changed, as the admin of the page; what cannot be put back (no admin session) is left to the next run's first read. */
async function putBack(page: Page): Promise<void> {
  for (const [method, path, data] of [
    ['PUT', '/api/admin/site-content/texts/landing', { texts: {} }],
    ['PUT', '/api/admin/site-content/texts/social-project', { texts: {} }],
    ['PUT', '/api/admin/site-content/questions', { entries: null }],
    ['PUT', '/api/admin/site-content/testimonials', { entries: null }],
    ['PUT', '/api/admin/site-content/samples', { hidden: [] }]
  ] as const) {
    await page.request.fetch(path, { method, data }).catch(() => undefined)
  }
}

/** Deletes every intro video, as the admin of the page: what the spec uploaded, and what another run left. */
async function noVideos(page: Page): Promise<void> {
  const list = await page.request.get('/api/admin/site-content/videos').catch(() => null)
  if (list === null || !list.ok()) return
  const { videos } = (await list.json()) as { videos: { id: string }[] }
  for (const { id } of videos) await page.request.delete(`/api/admin/site-content/videos/${id}`).catch(() => undefined)
}

test.afterEach(async ({ page }) => {
  await putBack(page)
  await noVideos(page)
})

/**
 * A WebM of two seconds that the browser records from a canvas: a real video that every build of Chromium plays, which no file of the repository has to be.
 * Its frames have a white frame at the four edges, so that a poster that is cropped loses it. 320 by 180 as the figure, or any other proportions.
 */
async function recordedWebm(
  page: Page,
  size: { width: number; height: number } = { width: 320, height: 180 }
): Promise<Buffer> {
  const base64 = await page.evaluate(async ({ width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d') as CanvasRenderingContext2D
    const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm' })
    const parts: Blob[] = []
    recorder.ondataavailable = (event) => {
      parts.push(event.data)
    }
    const stopped = new Promise((resolve) => {
      recorder.onstop = resolve
    })
    recorder.start()
    const began = performance.now()
    await new Promise<void>((resolve) => {
      const draw = (): void => {
        const passed = performance.now() - began
        context.fillStyle = `hsl(${String(Math.round(passed / 8) % 360)} 70% 45%)`
        context.fillRect(0, 0, width, height)
        context.strokeStyle = 'white'
        context.lineWidth = 8
        context.strokeRect(4, 4, width - 8, height - 8)
        if (passed < 2200) requestAnimationFrame(draw)
        else resolve()
      }
      draw()
    })
    recorder.stop()
    await stopped
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return btoa(binary)
  }, size)
  return Buffer.from(base64, 'base64')
}

/** What of a picture is seen in the box of its `img`, as `object-fit` draws it: whether the whole picture is inside the box, and in its own proportions. */
async function seenWhole(image: Locator): Promise<{ whole: boolean; proportions: boolean; ratio: number }> {
  return image.evaluate((element: HTMLImageElement) => {
    const box = element.getBoundingClientRect()
    const cover = getComputedStyle(element).objectFit === 'cover'
    const scale = (cover ? Math.max : Math.min)(box.width / element.naturalWidth, box.height / element.naturalHeight)
    const drawn = { width: element.naturalWidth * scale, height: element.naturalHeight * scale }
    return {
      whole: drawn.width <= box.width + 0.5 && drawn.height <= box.height + 0.5,
      proportions: getComputedStyle(element).objectFit === 'contain',
      ratio: box.width / box.height
    }
  })
}

type VideoWords = (typeof messages)['en']['AdminWebsite']['videos']

/** The form of a language in the section "Intro video" (I-235): there is one for each language, named by it. */
const placesOf = (section: Locator, languageName: string): Locator =>
  section.getByRole('form', { name: languageName, exact: true })

/** Sets what a language shows and saves it; the form is a new one when it is saved, so the saved message is looked for in the new one. */
async function savePlaces(
  section: Locator,
  languageName: string,
  words: VideoWords,
  choose: (form: Locator) => Promise<void>
): Promise<void> {
  const form = placesOf(section, languageName)
  await choose(form)
  await form.getByRole('button', { name: words.where.save }).click()
  await expect(placesOf(section, languageName).getByRole('status')).toHaveText(
    words.where.saved.replace('{language}', languageName)
  )
}

/** Gives a language its shared video, by the name that the list shows, which both devices show. */
const showsIn = (section: Locator, languageName: string, videoName: string, words: VideoWords): Promise<void> =>
  savePlaces(section, languageName, words, (form) =>
    form
      .getByRole('combobox', { name: words.where.shared })
      .selectOption({ label: videoName })
      .then(() => undefined)
  )

const SUBTITLES = Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.500\nHello\n')

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]
  const other: Language = language === 'uk' ? 'en' : 'uk'

  test.describe(`the words of the website in the admin area in ${language}`, () => {
    test('is not there for an admin who may not edit the content, nor open to a visitor', async ({ page, browser }) => {
      await adminOf(page, language, ['content.visibility'])
      expect((await page.goto(`/${language}/admin/website`))?.status()).toBe(404)
      expect((await page.request.get('/api/admin/site-content')).status()).toBe(403)
      expect((await page.request.put('/api/admin/site-content/questions', { data: { entries: null } })).status()).toBe(
        403
      )

      const anonymous = await visitor(browser)
      expect((await anonymous.request.get('/api/admin/site-content')).status()).toBe(401)
    })

    test('changes a text of the landing page, shown to a visitor at once and only in its language, and takes it back', async ({
      page,
      browser
    }) => {
      await adminOf(page, language, ['content.manage'])
      await page.goto(`/${language}/admin/website`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      const form = page.getByRole('form', { name: text.landing })
      await form.getByText('Landing.how', { exact: true }).click()
      await openLanguage(form, language)
      await form.locator(`[name="Landing.how.title.${language}"]`).fill(MARK[language])
      await form.getByRole('button', { name: text.saveTexts }).click()
      await expect(form.getByRole('status')).toHaveText(text.savedTexts)

      const anonymous = await visitor(browser)
      await anonymous.goto(`/${language}`)
      await expect(anonymous.getByRole('heading', { level: 2, name: MARK[language] })).toBeVisible()
      await anonymous.goto(`/${other}`)
      await expect(anonymous.getByRole('heading', { level: 2, name: ORIGINAL_HEADING[other] })).toBeVisible()

      await form
        .locator('fieldset', { has: page.locator(`[name="Landing.how.title.${language}"]`) })
        .getByRole('button', { name: text.restoreText })
        .click()
      await form.getByRole('button', { name: text.saveTexts }).click()
      await expect(form.getByRole('status')).toHaveText(text.savedTexts)
      await anonymous.goto(`/${language}`)
      await expect(anonymous.getByRole('heading', { level: 2, name: ORIGINAL_HEADING[language] })).toBeVisible()
      await expect(anonymous.getByText(MARK[language])).toHaveCount(0)
    })

    test('refuses a text with a tag in it, with no request', async ({ page }) => {
      await adminOf(page, language, ['content.manage'])
      await page.goto(`/${language}/admin/website`)
      const saved: string[] = []
      page.on('request', (request) => {
        if (request.method() === 'PUT') saved.push(request.url())
      })
      const form = page.getByRole('form', { name: text.landing })
      await form.getByText('Landing.how', { exact: true }).click()
      await openLanguage(form, language)
      await form.locator(`[name="Landing.how.title.${language}"]`).fill('<img src=x onerror=alert(1)>')
      await form.getByRole('button', { name: text.saveTexts }).click()

      await expect(form.getByRole('alert')).toHaveText(text.invalidText)
      expect(saved).toEqual([])
    })

    test('adds a question that shows as plain words, and brings the shipped questions back', async ({
      page,
      browser
    }) => {
      await adminOf(page, language, ['content.manage'])
      await page.goto(`/${language}/admin/website`)
      const form = page.getByRole('form', { name: text.questions })
      await expect(form.getByRole('group')).toHaveCount(SHIPPED_QUESTIONS)
      // Each is folded by its question until it is opened (I-185); the one just added is open
      await expect(form.getByRole('button', { expanded: false })).toHaveCount(SHIPPED_QUESTIONS)
      await expect(form.getByRole('button', { expanded: true })).toHaveCount(0)
      await expect(form.locator('[name="question-0-uk"]')).toBeHidden()
      await form.getByRole('button', { name: text.addQuestion }).click()
      await expect(form.getByRole('button', { expanded: true })).toHaveCount(1)
      for (const lang of ['uk', 'en'] as const) {
        await openLanguage(form, lang)
        await form
          .locator(`[name="question-${String(SHIPPED_QUESTIONS)}-${lang}"]`)
          .fill(`Is <b>this</b> safe? ${lang}`)
        await form
          .locator(`[name="answer-${String(SHIPPED_QUESTIONS)}-${lang}"]`)
          .fill(`Yes, <script>alert(1)</script> is text. ${lang}`)
      }
      await form.getByRole('button', { name: text.saveQuestions }).click()
      await expect(form.getByRole('status')).toHaveText(text.savedQuestions)

      const anonymous = await visitor(browser)
      await anonymous.goto(`/${language}`)
      const section = anonymous.getByRole('region', { name: text.questionsSection })
      await expect(section.locator('details')).toHaveCount(SHIPPED_QUESTIONS + 1)
      await section.locator('summary', { hasText: `Is <b>this</b> safe? ${language}` }).click()
      await expect(section.getByText(`Yes, <script>alert(1)</script> is text. ${language}`)).toBeVisible()
      await expect(section.locator('b, script')).toHaveCount(0)

      await form.getByRole('button', { name: text.restoreQuestions }).click()
      await expect(form.getByRole('status')).toHaveText(text.savedQuestions)
      await anonymous.goto(`/${language}`)
      await expect(anonymous.getByRole('region', { name: text.questionsSection }).locator('details')).toHaveCount(
        SHIPPED_QUESTIONS
      )
    })

    test('adds a testimonial with a photo, shown on the landing page, and deletes the photo when it is taken away', async ({
      page,
      browser
    }) => {
      await adminOf(page, language, ['content.manage'])
      await page.goto(`/${language}/admin/website`)
      const form = page.getByRole('form', { name: text.testimonials })
      await form.getByRole('button', { name: text.addTestimonial }).click()
      for (const [name, value] of [
        ['name-0-uk', 'Ганна Тест'],
        ['name-0-en', 'Hanna Test'],
        ['text-0-uk', 'Дуже корисно'],
        ['text-0-en', 'Very useful']
      ] as const) {
        await openLanguage(form, name.endsWith('-uk') ? 'uk' : 'en')
        await form.locator(`[name="${name}"]`).fill(value)
      }
      await form.locator('[name="photo-0"]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG })
      const photo = form.locator('img[src^="/api/files/site/"]')
      await expect(photo).toBeVisible()
      const source = (await photo.getAttribute('src')) ?? ''
      await form.getByRole('button', { name: text.saveTestimonials }).click()
      await expect(form.getByRole('status')).toHaveText(text.savedTestimonials)

      const anonymous = await visitor(browser)
      await anonymous.goto(`/${language}`)
      const slider = anonymous.getByRole('region', { name: text.people })
      await expect(slider.getByText(language === 'uk' ? 'Дуже корисно' : 'Very useful')).toBeVisible()
      const shown = slider.locator(`img[src="${source}"]`)
      await expect(shown).toBeVisible()
      // The picture is loaded when it comes near the screen
      await shown.scrollIntoViewIfNeeded()
      await expect.poll(() => shown.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
      const file = await anonymous.request.get(source)
      expect(file.status()).toBe(200)
      expect(file.headers()['content-type']).toBe('image/jpeg')

      await form.getByRole('button', { name: text.restoreTestimonials }).click()
      await expect(form.getByRole('status')).toHaveText(text.savedTestimonials)
      await anonymous.goto(`/${language}`)
      await expect(anonymous.getByText(language === 'uk' ? 'Дуже корисно' : 'Very useful')).toHaveCount(0)
      expect((await anonymous.request.get(source)).status()).toBe(404)
    })

    test('changes a text of the social project’s page, which only an admin who previews it sees while it is hidden', async ({
      page,
      browser
    }) => {
      await adminOf(page, language, ['content.manage', 'content.preview'])
      await page.goto(`/${language}/admin/website`)
      const form = page.getByRole('form', { name: text.social })
      await form.locator('summary', { hasText: /^SocialProject\.kicker$/ }).click()
      await openLanguage(form, language)
      await form.locator(`[name="SocialProject.kicker.${language}"]`).fill(MARK[language])
      await form.getByRole('button', { name: text.saveTexts }).click()
      await expect(form.getByRole('status')).toHaveText(text.savedTexts)

      await page.goto(`/${language}/social-project`)
      await expect(page.getByText(MARK[language])).toBeVisible()

      // The page is hidden from a visitor, and so are the words an admin set for it
      const anonymous = await visitor(browser)
      expect((await anonymous.goto(`/${language}/social-project`))?.status()).toBe(404)
      await expect(anonymous.getByRole('heading', { level: 1 })).toHaveText(text.notFound)
      const words = await anonymous.request.get('/api/site/texts/social-project')
      expect(words.status()).toBe(404)
      expect(await words.text()).not.toContain(MARK[language])
      const landing = await anonymous.request.get('/api/site/texts/landing')
      expect(await landing.text()).not.toContain(MARK[language])
    })

    test('hides the samples of the landing page one by one and then all, which takes the section off with no bot marked, and shows them again (task 25.8)', async ({
      page,
      browser
    }) => {
      const words = messages[language].AdminWebsite.samples
      const titles = messages[language].Landing.examples
      await adminOf(page, language, ['content.manage'])
      await page.goto(`/${language}/admin/website`)
      const form = page.getByRole('form', { name: words.title })
      const anonymous = await visitor(browser)
      const save = async (): Promise<void> => {
        await form.getByRole('button', { name: words.save }).click()
        await expect(form.getByRole('status')).toHaveText(words.saved)
      }
      const shown = async (subject: 'news' | 'prices' | 'tickets', visible: boolean): Promise<void> => {
        await anonymous.goto(`/${language}`)
        await expect(anonymous.getByTestId(`example-post-${subject}`)).toHaveCount(visible ? 1 : 0)
      }

      await form.getByRole('checkbox', { name: words.show.replace('{sample}', titles.prices.title) }).click()
      await save()
      await shown('prices', false)
      await shown('news', true)
      await shown('tickets', true)
      await expect(anonymous.getByRole('heading', { level: 3, name: titles.prices.title })).toHaveCount(0)

      for (const subject of ['news', 'tickets'] as const) {
        await form.getByRole('checkbox', { name: words.show.replace('{sample}', titles[subject].title) }).click()
      }
      await expect(form.getByText(words.allHidden)).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)
      await save()
      await anonymous.goto(`/${language}`)
      await expect(anonymous.getByRole('heading', { level: 1 })).toBeVisible()
      for (const subject of ['news', 'prices', 'tickets'] as const) {
        await expect(anonymous.getByTestId(`example-post-${subject}`)).toHaveCount(0)
      }
      // With no bot marked either, the section is not on the page
      await expect(anonymous.getByRole('heading', { level: 2, name: titles.title })).toHaveCount(0)
      expect(await fitsDevice(anonymous)).toBe(true)

      for (const subject of ['news', 'prices', 'tickets'] as const) {
        await form.getByRole('checkbox', { name: words.show.replace('{sample}', titles[subject].title) }).click()
      }
      await save()
      await anonymous.goto(`/${language}`)
      await expect(anonymous.getByRole('heading', { level: 2, name: titles.title })).toBeVisible()
      for (const subject of ['news', 'prices', 'tickets'] as const) await shown(subject, true)
    })

    test('uploads an intro video for two languages, shows it to visitors by its poster until it is pressed, moves a language to the picture, and deletes it (I-166)', async ({
      page,
      browser
    }) => {
      const words = messages[language].AdminWebsite.videos
      const intro = messages[language].Landing.intro
      const otherName = { uk: 'English', en: 'Українська' }[language]
      const ownName = { uk: 'Українська', en: 'English' }[language]
      await adminOf(page, language, ['content.manage'])
      await page.goto(`/${language}/admin/website`)
      const section = page.getByTestId('intro-videos')
      await expect(section.getByRole('heading', { level: 2, name: words.title })).toBeVisible()
      await expect(section.getByText(words.empty)).toBeVisible()

      // The browser opens the file before it is sent, and the poster is a frame of it
      const webm = await recordedWebm(page)
      const add = section.getByRole('form', { name: words.addTitle })
      await add.locator('[name="video"]').setInputFiles({ name: 'intro.webm', mimeType: 'video/webm', buffer: webm })
      await expect(add.getByText(/intro\.webm: [12] /)).toBeVisible()
      await expect(add.locator('img').first()).toBeVisible()
      await add.getByRole('button', { name: words.upload }).click()
      await expect(add.getByText(words.added)).toBeVisible()

      // It has no language yet: nothing on the website changes until a language is given it
      const anonymous = await visitor(browser)
      await anonymous.goto(`/${language}`)
      await expect(anonymous.getByText(intro.caption)).toBeVisible()
      const card = section.getByRole('form', { name: 'intro' })
      await card
        .locator(`[name="subtitles-${language}"]`)
        .setInputFiles({ name: 'sub.vtt', mimeType: 'text/vtt', buffer: SUBTITLES })
      await expect(card.getByText(words.subtitlesSet.replace('{language}', ownName))).toBeVisible()
      await card.getByRole('button', { name: words.save }).click()
      await expect(section.getByRole('form', { name: 'intro' }).getByRole('status')).toHaveText(words.saved)
      await showsIn(section, ownName, 'intro', words)
      await showsIn(section, otherName, 'intro', words)
      await expect(card.getByTestId('intro-video-stands')).toContainText(otherName)
      expect(await fitsDevice(page)).toBe(true)

      // The poster and a button: nothing of the video is asked for before the press
      const asked: string[] = []
      anonymous.on('request', (request) => asked.push(request.url()))
      await anonymous.goto(`/${language}`)
      const figure = anonymous.getByTestId('intro-video')
      await expect(figure.locator('img')).toBeVisible()
      await expect(anonymous.getByRole('button', { name: intro.play })).toBeVisible()
      await anonymous.waitForTimeout(800)
      expect(asked.filter((url) => url.includes('site-videos') && url.endsWith('.webm'))).toEqual([])
      expect(asked.some((url) => url.includes('site-videos') && url.endsWith('.jpg'))).toBe(true)
      expect(await figure.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
      expect(await fitsDevice(anonymous)).toBe(true)

      // After the press it plays in the page, by ranges
      await anonymous.getByRole('button', { name: intro.play }).click()
      const player = figure.locator('video')
      await expect(player).toBeVisible()
      await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(2)
      expect(asked.some((url) => url.includes('site-videos') && url.endsWith('.webm'))).toBe(true)
      expect(await player.locator('source').getAttribute('src')).toMatch(/\/api\/files\/site-videos\/.+\.webm$/)
      expect(await fitsDevice(anonymous)).toBe(true)

      // The other language shows the same video; a language that is taken off shows the picture again
      const second = await visitor(browser)
      await second.goto(`/${other}`)
      await second.getByRole('button', { name: messages[other].Landing.intro.play }).click()
      expect(await second.getByTestId('intro-video').locator('source').getAttribute('src')).toBe(
        await player.locator('source').getAttribute('src')
      )
      await savePlaces(section, otherName, words, (form) =>
        form
          .getByRole('combobox', { name: words.where.shared })
          .selectOption({ label: words.where.picture })
          .then(() => undefined)
      )
      await second.goto(`/${other}`)
      await expect(second.getByText(messages[other].Landing.intro.caption)).toBeVisible()

      // A video that is shown asks first, and its deletion takes it off the website at once, with its files
      const source = await player.locator('source').getAttribute('src')
      await section.getByRole('form', { name: 'intro' }).getByRole('button', { name: words.delete }).click()
      await expect(section.getByRole('alertdialog')).toBeVisible()
      await expect(section.getByRole('alertdialog')).toContainText(ownName)
      await section.getByRole('button', { name: words.confirmYes }).click()
      await expect(section.getByText(words.empty)).toBeVisible()
      await anonymous.goto(`/${language}`)
      await expect(anonymous.getByText(intro.caption)).toBeVisible()
      expect((await anonymous.request.get(source as string)).status()).toBe(404)
    })

    test('shows the whole poster of a vertical and of a horizontal video, in the three places, in both themes (I-225, I-229)', async ({
      page,
      browser
    }) => {
      const words = messages[language].AdminWebsite.videos
      const intro = messages[language].Landing.intro
      const ownName = { uk: 'Українська', en: 'English' }[language]
      await adminOf(page, language, ['content.manage'])
      const anonymous = await visitor(browser)
      for (const size of [
        { width: 180, height: 320 },
        { width: 320, height: 180 }
      ]) {
        await page.goto(`/${language}/admin/website`)
        const section = page.getByTestId('intro-videos')
        await expect(section.getByText(words.empty)).toBeVisible()
        const add = section.getByRole('form', { name: words.addTitle })
        await add.locator('[name="video"]').setInputFiles({
          name: 'shape.webm',
          mimeType: 'video/webm',
          buffer: await recordedWebm(page, size)
        })
        await expect(add.locator('img').first()).toBeVisible()
        // The preview of the frame, before the upload
        await expect
          .poll(() =>
            add
              .locator('img')
              .first()
              .evaluate((image: HTMLImageElement) => image.naturalWidth)
          )
          .toBeGreaterThan(0)
        expect(await seenWhole(add.locator('img').first())).toMatchObject({ whole: true, proportions: true })
        await add.getByRole('button', { name: words.upload }).click()
        await expect(add.getByText(words.added)).toBeVisible()

        // The card of the list, with the poster as it is kept
        const card = section.getByRole('form', { name: 'shape' })
        await showsIn(section, ownName, 'shape', words)
        await expect
          .poll(() =>
            card
              .locator('img')
              .first()
              .evaluate((image: HTMLImageElement) => image.naturalWidth)
          )
          .toBeGreaterThan(0)
        expect(await seenWhole(card.locator('img').first())).toMatchObject({ whole: true, proportions: true })

        // The landing page, in each theme, at the figure's own place and size
        for (const colorScheme of ['light', 'dark'] as const) {
          await anonymous.emulateMedia({ colorScheme })
          await anonymous.goto(`/${language}`)
          const figure = anonymous.getByTestId('intro-video')
          await expect(anonymous.getByRole('button', { name: intro.play })).toBeVisible()
          const poster = figure.locator('img')
          await expect.poll(() => poster.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
          expect(await seenWhole(poster)).toMatchObject({ whole: true, proportions: true })
          const box = (await figure.boundingBox()) as { width: number; height: number }
          // The figure is wide from the breakpoint `sm` on; on a phone it has the shape of the video (I-229)
          const onPhone = (anonymous.viewportSize()?.width ?? 1280) < 640
          expect(box.width / box.height).toBeCloseTo(onPhone ? size.width / size.height : 16 / 9, 1)
          expect(await fitsDevice(anonymous)).toBe(true)
        }
        await noVideos(page)
      }
    })

    test('gives the player the shape of the video on a phone, whole on the screen, and the figure stays wide from sm on (I-229)', async ({
      page,
      browser
    }, testInfo) => {
      // The visitors have contexts of their own at the widths below, so that the second project of the spec has nothing more to look at
      test.skip(testInfo.project.name.endsWith('phone'), 'the visitors of this test choose their own widths')
      test.setTimeout(240_000)
      const words = messages[language].AdminWebsite.videos
      const intro = messages[language].Landing.intro
      const ownName = { uk: 'Українська', en: 'English' }[language]
      await adminOf(page, language, ['content.manage'])
      const SCREENS = [
        { name: 'a phone', width: 360, height: 740 },
        { name: 'a short phone', width: 360, height: 520 },
        { name: 'a computer', width: 1280, height: 720 }
      ] as const
      const SHAPES = [
        { name: 'vertical', width: 180, height: 320, ratio: 9 / 16 },
        { name: 'square', width: 240, height: 240, ratio: 1 },
        { name: 'wide', width: 320, height: 180, ratio: 16 / 9 }
      ] as const
      for (const shape of SHAPES) {
        await page.goto(`/${language}/admin/website`)
        const section = page.getByTestId('intro-videos')
        await expect(section.getByText(words.empty)).toBeVisible()
        const add = section.getByRole('form', { name: words.addTitle })
        await add.locator('[name="video"]').setInputFiles({
          name: `${shape.name}.webm`,
          mimeType: 'video/webm',
          buffer: await recordedWebm(page, shape)
        })
        // The admin area says the shape beside the length and the size, and keeps it
        await expect(add.getByText(new RegExp(`${String(shape.width)}×${String(shape.height)} px`))).toBeVisible()
        await add.getByRole('button', { name: words.upload }).click()
        await expect(add.getByText(words.added)).toBeVisible()
        const card = section.getByRole('form', { name: shape.name })
        await expect(card.getByText(new RegExp(`${String(shape.width)}×${String(shape.height)} px`))).toBeVisible()
        await showsIn(section, ownName, shape.name, words)

        for (const screen of SCREENS) {
          for (const colorScheme of ['light', 'dark'] as const) {
            const context = await browser.newContext({ viewport: screen, colorScheme })
            const visitorPage = await context.newPage()
            await visitorPage.goto(`/${language}`)
            const figure = visitorPage.getByTestId('intro-video')
            const poster = figure.locator('img')
            await expect(poster).toBeVisible()
            await expect.poll(() => poster.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
            await figure.evaluate((element) => {
              element.scrollIntoView({ block: 'center' })
            })
            const wide = screen.width >= 640
            const expected = wide ? 16 / 9 : shape.ratio
            const before = await figure.boundingBox()
            const height = await visitorPage.evaluate(() => document.documentElement.scrollHeight)
            expect(before, `${shape.name} on ${screen.name}`).not.toBeNull()
            const box = before as { x: number; y: number; width: number; height: number }
            expect(box.width / box.height).toBeCloseTo(expected, 1)
            // Whole on the screen with its controls (they are inside it): never taller than the screen, and in the middle of the page
            expect(box.height).toBeLessThanOrEqual(screen.height)
            expect(box.y).toBeGreaterThanOrEqual(0)
            expect(box.y + box.height).toBeLessThanOrEqual(screen.height + 1)
            expect(Math.abs(box.x + box.width / 2 - screen.width / 2)).toBeLessThan(1)
            if (!wide && shape.ratio < 1) expect(box.width).toBeLessThanOrEqual(screen.width - 32)
            // No black sides: the poster is the figure
            expect(await seenWhole(poster)).toMatchObject({ whole: true, proportions: true })
            expect(await fitsDevice(visitorPage)).toBe(true)

            // The press changes nothing around the figure
            await visitorPage.getByRole('button', { name: intro.play }).click()
            const player = figure.locator('video')
            await expect(player).toBeVisible()
            await expect
              .poll(() => player.evaluate((video: HTMLVideoElement) => video.readyState))
              .toBeGreaterThanOrEqual(2)
            expect(await figure.boundingBox()).toEqual(box)
            expect(await visitorPage.evaluate(() => document.documentElement.scrollHeight)).toBe(height)
            const played = (await player.boundingBox()) as { width: number; height: number }
            // The player fills the figure inside its one-pixel border
            expect(box.width - played.width).toBeCloseTo(2, 0)
            expect(box.height - played.height).toBeCloseTo(2, 0)
            await context.close()
          }
        }
        await noVideos(page)
      }
    })

    test('lets an admin choose the shape of the player of a language for a computer and for a phone, and go back to the one chosen beforehand, whole on every screen (I-230, I-235)', async ({
      page,
      browser
    }, testInfo) => {
      // The visitors have contexts of their own at the widths below, so that the second project of the spec has nothing more to look at
      test.skip(testInfo.project.name.endsWith('phone'), 'the visitors of this test choose their own widths')
      test.setTimeout(300_000)
      const words = messages[language].AdminWebsite.videos
      const players = words.players
      const intro = messages[language].Landing.intro
      const ownName = { uk: 'Українська', en: 'English' }[language]
      await adminOf(page, language, ['content.manage'])
      const SCREENS = [
        { name: 'a phone', width: 360, height: 740, computer: false },
        { name: 'a short phone', width: 360, height: 520, computer: false },
        { name: 'a tablet', width: 768, height: 1024, computer: true },
        { name: 'a computer', width: 1280, height: 720, computer: true }
      ] as const
      const SHAPE = { tall: 9 / 16, square: 1, wide: 16 / 9 } as const

      // A wide video: horizontal on both screens beforehand
      await page.goto(`/${language}/admin/website`)
      const section = page.getByTestId('intro-videos')
      await expect(section.getByText(words.empty)).toBeVisible()
      const add = section.getByRole('form', { name: words.addTitle })
      await add.locator('[name="video"]').setInputFiles({
        name: 'players.webm',
        mimeType: 'video/webm',
        buffer: await recordedWebm(page, { width: 320, height: 180 })
      })
      await add.getByRole('button', { name: words.upload }).click()
      await expect(add.getByText(words.added)).toBeVisible()
      await showsIn(section, ownName, 'players', words)

      // The form of the language shows the poster in the player that is chosen, the one beforehand marked, before anything is sent
      const form = placesOf(section, ownName)
      const computerPlayer = form.getByTestId('player-computer')
      const phonePlayer = form.getByTestId('player-phone')
      await expect(computerPlayer.getByTestId('player-preview-wide')).toBeVisible()
      await expect(phonePlayer.getByText(players.beforehand)).toBeVisible()
      await phonePlayer.getByRole('radio', { name: players.shape.tall }).click()
      await expect(phonePlayer.getByTestId('player-preview-tall')).toBeVisible()
      await phonePlayer.getByRole('button', { name: players.back }).click()
      await expect(phonePlayer.getByTestId('player-preview-wide')).toBeVisible()
      await savePlaces(section, ownName, words, async (places) => {
        await places.getByTestId('player-computer').getByRole('radio', { name: players.shape.tall }).click()
        await places.getByTestId('player-phone').getByRole('radio', { name: players.shape.square }).click()
        await expect(places.getByTestId('player-computer').getByTestId('player-preview-tall')).toBeVisible()
        await expect(places.getByTestId('player-phone').getByTestId('player-preview-square')).toBeVisible()
        expect(await fitsDevice(page)).toBe(true)
      })
      // The form at the width of a phone: the two choices and their previews are within the page's width
      await page.setViewportSize({ width: 360, height: 800 })
      await expect(placesOf(section, ownName).getByTestId('player-phone')).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)
      await page.setViewportSize({ width: 1440, height: 900 })

      const checkScreens = async (computer: keyof typeof SHAPE, phone: keyof typeof SHAPE): Promise<void> => {
        for (const screen of SCREENS) {
          for (const colorScheme of ['light', 'dark'] as const) {
            const context = await browser.newContext({ viewport: screen, colorScheme })
            const visitorPage = await context.newPage()
            await visitorPage.goto(`/${language}`)
            const figure = visitorPage.getByTestId('intro-video')
            const poster = figure.locator('img')
            await expect(poster).toBeVisible()
            await expect.poll(() => poster.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
            await figure.evaluate((element) => {
              element.scrollIntoView({ block: 'center' })
            })
            const chosen = screen.computer ? computer : phone
            const before = await figure.boundingBox()
            const height = await visitorPage.evaluate(() => document.documentElement.scrollHeight)
            const box = before as { x: number; y: number; width: number; height: number }
            expect(box.width / box.height, `${chosen} on ${screen.name}`).toBeCloseTo(SHAPE[chosen], 1)
            // Whole on the screen, in the middle, and the video whole in it: black sides or bands, never a cut
            expect(box.height).toBeLessThanOrEqual(screen.height)
            expect(box.y).toBeGreaterThanOrEqual(0)
            expect(box.y + box.height).toBeLessThanOrEqual(screen.height + 1)
            expect(Math.abs(box.x + box.width / 2 - screen.width / 2)).toBeLessThan(1)
            expect(await seenWhole(poster)).toMatchObject({ whole: true, proportions: true })
            expect(await poster.evaluate((image) => getComputedStyle(image).objectFit)).toBe('contain')
            expect(await fitsDevice(visitorPage)).toBe(true)

            // Nothing moves at the press
            await visitorPage.getByRole('button', { name: intro.play }).click()
            const player = figure.locator('video')
            await expect(player).toBeVisible()
            await expect
              .poll(() => player.evaluate((video: HTMLVideoElement) => video.readyState))
              .toBeGreaterThanOrEqual(2)
            expect(await player.evaluate((video) => getComputedStyle(video).objectFit)).toBe('contain')
            expect(await figure.boundingBox()).toEqual(box)
            expect(await visitorPage.evaluate(() => document.documentElement.scrollHeight)).toBe(height)
            await context.close()
          }
        }
      }
      // The two choices, each on its own kind of screen: vertical from sm on, square below it
      await checkScreens('tall', 'square')

      // The admin's page keeps both choices, and going back to the one chosen beforehand is kept too
      await page.goto(`/${language}/admin/website`)
      const kept = placesOf(section, ownName)
      await expect(kept.getByTestId('player-computer').getByRole('radio', { name: players.shape.tall })).toBeChecked()
      await expect(kept.getByTestId('player-phone').getByRole('radio', { name: players.shape.square })).toBeChecked()
      await savePlaces(section, ownName, words, async (places) => {
        await places.getByTestId('player-computer').getByRole('button', { name: players.back }).click()
        await places.getByTestId('player-phone').getByRole('button', { name: players.back }).click()
        await expect(
          places.getByTestId('player-computer').getByRole('radio', { name: players.shape.wide })
        ).toBeChecked()
        await expect(places.getByTestId('player-phone').getByRole('radio', { name: players.shape.wide })).toBeChecked()
      })
      await checkScreens('wide', 'wide')
      await noVideos(page)
    })

    test('shows a language one video on both devices, or another one on a phone, and a visitor’s browser asks for one poster and for nothing of a video before the press (I-235)', async ({
      page,
      browser
    }, testInfo) => {
      // The visitors have contexts of their own at the widths below, so that the second project of the spec has nothing more to look at
      test.skip(testInfo.project.name.endsWith('phone'), 'the visitors of this test choose their own widths')
      test.setTimeout(300_000)
      const words = messages[language].AdminWebsite.videos
      const ownName = { uk: 'Українська', en: 'English' }[language]
      const otherName = { uk: 'English', en: 'Українська' }[language]
      await adminOf(page, language, ['content.manage'])
      await page.goto(`/${language}/admin/website`)
      const section = page.getByTestId('intro-videos')
      await expect(section.getByText(words.empty)).toBeVisible()
      // A wide video, shared, and a vertical one that the phone of this language shows in its place
      for (const [name, size] of [
        ['shared', { width: 320, height: 180 }],
        ['phone', { width: 180, height: 320 }]
      ] as const) {
        const add = section.getByRole('form', { name: words.addTitle })
        await add.locator('[name="video"]').setInputFiles({
          name: `${name}.webm`,
          mimeType: 'video/webm',
          buffer: await recordedWebm(page, size)
        })
        await expect(add.locator('img').first()).toBeVisible()
        await add.getByRole('button', { name: words.upload }).click()
        await expect(add.getByText(words.added)).toBeVisible()
      }
      // One language has the shared video for both devices; the other has it, and another for a phone
      await showsIn(section, otherName, 'shared', words)
      await savePlaces(section, ownName, words, async (places) => {
        await places.getByRole('combobox', { name: words.where.shared }).selectOption({ label: 'shared' })
        await places.getByRole('button', { name: words.where.another.phone }).click()
        await places.getByRole('combobox', { name: words.where.ownLabel.phone }).selectOption({ label: 'phone' })
        // The phone's player is worked out from the video that it shows: vertical, while the computer's is horizontal
        await expect(places.getByTestId('player-phone').getByTestId('player-preview-tall')).toBeVisible()
        await expect(places.getByTestId('player-computer').getByTestId('player-preview-wide')).toBeVisible()
      })
      await expect(section.getByRole('form', { name: 'phone' }).getByTestId('intro-video-stands')).toContainText(
        ownName
      )
      await expect(section.getByRole('form', { name: 'shared' }).getByTestId('intro-video-stands')).toContainText(
        otherName
      )
      expect(await fitsDevice(page)).toBe(true)
      const kept = (await (await page.request.get('/api/admin/site-content/videos')).json()) as {
        videos: { name: string; poster: string; video: string }[]
      }
      const files = (name: string): { poster: string; video: string } => {
        const found = kept.videos.find((each) => each.name === name) as { poster: string; video: string }
        return { poster: `/api/files/${found.poster}`, video: `/api/files/${found.video}` }
      }
      const shared = files('shared')
      const phoneOnly = files('phone')

      const SCREENS = [
        { name: 'a phone', width: 360, height: 740, phone: true },
        { name: 'a computer', width: 1280, height: 720, phone: false }
      ] as const
      for (const screen of SCREENS) {
        for (const [tag, shown] of [
          [ownName, screen.phone ? phoneOnly : shared],
          [otherName, shared]
        ] as const) {
          const context = await browser.newContext({ viewport: screen })
          const visitorPage = await context.newPage()
          const asked: string[] = []
          visitorPage.on('request', (request) => asked.push(request.url()))
          const pageLanguage = tag === ownName ? language : other
          await visitorPage.goto(`/${pageLanguage}`)
          const figure = visitorPage.getByTestId('intro-video')
          const poster = figure.locator('img')
          await expect(poster).toBeVisible()
          await expect.poll(() => poster.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
          await visitorPage.waitForTimeout(800)
          // One poster, the one of this device, and nothing of any video before the press
          const posters = asked.filter((url) => url.includes('site-videos') && url.endsWith('.jpg'))
          expect(new Set(posters.map((url) => new URL(url).pathname)), `${tag} on ${screen.name}`).toEqual(
            new Set([shown.poster])
          )
          expect(asked.filter((url) => url.includes('site-videos') && url.endsWith('.webm'))).toEqual([])
          // The shape follows the video of the place: vertical on the phone that has the vertical video, wide elsewhere
          await figure.evaluate((element) => {
            element.scrollIntoView({ block: 'center' })
          })
          const before = await figure.boundingBox()
          const box = before as { width: number; height: number }
          const height = await visitorPage.evaluate(() => document.documentElement.scrollHeight)
          expect(box.width / box.height).toBeCloseTo(tag === ownName && screen.phone ? 9 / 16 : 16 / 9, 1)
          expect(await fitsDevice(visitorPage)).toBe(true)

          // The press plays the video of this device, and nothing around it moves
          await visitorPage.getByRole('button', { name: messages[pageLanguage].Landing.intro.play }).click()
          const player = figure.locator('video')
          await expect(player).toBeVisible()
          await expect
            .poll(() => player.evaluate((video: HTMLVideoElement) => video.readyState))
            .toBeGreaterThanOrEqual(2)
          expect(new URL((await player.locator('source').getAttribute('src')) as string, 'http://x').pathname).toBe(
            shown.video
          )
          expect(await figure.boundingBox()).toEqual(before)
          expect(await visitorPage.evaluate(() => document.documentElement.scrollHeight)).toBe(height)
          const videos = asked.filter((url) => url.includes('site-videos') && url.endsWith('.webm'))
          expect(new Set(videos.map((url) => new URL(url).pathname))).toEqual(new Set([shown.video]))
          await context.close()
        }
      }

      // The way back: the phone shows the shared video again, with the shape that was chosen kept
      await savePlaces(section, ownName, words, async (places) => {
        await places.getByRole('button', { name: words.where.sharedBack.phone }).click()
        await expect(places.getByTestId('player-phone').getByTestId('player-preview-wide')).toBeVisible()
      })
      const context = await browser.newContext({ viewport: SCREENS[0] })
      const back = await context.newPage()
      await back.goto(`/${language}`)
      await expect(back.getByTestId('intro-video').locator('img')).toHaveAttribute('src', shared.poster)
      await context.close()

      // Both videos are deleted in the admin area, which also ends the web server's kept copy of the words: the spec after this one sees the picture
      for (const name of ['phone', 'shared']) {
        const card = section.getByRole('form', { name, exact: true })
        await card.getByRole('button', { name: words.delete }).click()
        if (name === 'shared') await section.getByRole('button', { name: words.confirmYes }).click()
        await expect(section.getByRole('form', { name, exact: true })).toHaveCount(0)
      }
    })

    test('fits the screen of the device', async ({ page }) => {
      await adminOf(page, language, ['content.manage'])
      await page.goto(`/${language}/admin/website`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await page.getByRole('form', { name: text.landing }).getByText('Landing.how', { exact: true }).click()
      expect(await fitsDevice(page)).toBe(true)
    })
  })
}
