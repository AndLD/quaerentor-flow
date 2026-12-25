import { expect, test } from '@playwright/test'
import { createAccount, signInThroughApi } from './support/account'
import { makeBot, publishInLibrary } from './support/bots'

// The pictures of a bot are open to everyone only while the bot is in the bots library (I-194): a bot is published with its image, taken out, and
// published again, and its picture is asked for as a visitor with no session, and as its owner.

/** The smallest JPEG the API takes: its first bytes are all that it checks, and the page draws a real picture again before it sends one. */
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')

test('closes the picture of a bot to a visitor the moment the bot is taken out, and opens it again when it is published again', async ({
  page,
  request
}) => {
  const account = await createAccount(page.request, 'en', { label: 'pictures' })
  await signInThroughApi(page, account)
  const id = await makeBot(page, 'en', 'Pictured news')
  const stored = await page.request.put(`/api/bots/${id}/profile/images/image`, { data: { image: JPEG } })
  expect(stored.ok()).toBe(true)
  const { image } = (await stored.json()) as { image: string }

  // Uploaded and not published: only its owner reads it
  expect((await request.get(image)).status()).toBe(404)
  expect((await page.request.get(image)).status()).toBe(200)

  await publishInLibrary(page, id, { tags: ['pictures'] })
  const open = await request.get(image)
  expect(open.status()).toBe(200)
  expect(open.headers()['cache-control']).toBe('public, max-age=60')

  // Taken out: the visitor is told there is no such file at once, the owner still reads it
  expect((await page.request.put(`/api/bots/${id}/profile`, { data: { published: false } })).ok()).toBe(true)
  const closed = await request.get(image)
  expect(closed.status()).toBe(404)
  expect(closed.headers()['cache-control']).toBe('no-store')
  expect((await page.request.get(image)).status()).toBe(200)

  // Published again: the same address opens again, since the file stayed
  expect((await page.request.put(`/api/bots/${id}/profile`, { data: { published: true } })).ok()).toBe(true)
  expect((await request.get(image)).status()).toBe(200)
})
