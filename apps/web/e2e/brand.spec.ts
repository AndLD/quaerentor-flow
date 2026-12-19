import { expect, test } from '@playwright/test'

test('the page names its favicons and manifest, and every one of them loads', async ({ page, request }) => {
  await page.goto('/uk')

  const links = await page
    .locator('head link[rel="icon"], head link[rel="apple-touch-icon"], head link[rel="manifest"]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('href') ?? ''))
  expect(links.some((href) => href.startsWith('/favicon.ico'))).toBe(true)
  expect(links.some((href) => href.startsWith('/icon1.png'))).toBe(true)
  expect(links.some((href) => href.startsWith('/apple-icon.png'))).toBe(true)
  for (const href of links) expect((await request.get(href)).status(), href).toBe(200)

  const manifest = (await (await request.get('/manifest.json')).json()) as { name: string; icons: { src: string }[] }
  expect(manifest.name).toBe('Quaerentor Flow')
  for (const { src } of manifest.icons) expect((await request.get(src)).status(), src).toBe(200)
})

for (const { scheme, background } of [
  { scheme: 'light', background: 'rgb(248, 250, 252)' },
  { scheme: 'dark', background: 'rgb(13, 19, 33)' }
] as const) {
  test(`the ${scheme} theme follows the system, with the brand's font and logo`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto('/uk')

    await expect(page.locator('body')).toHaveCSS('background-color', background)
    await expect(page.locator('body')).toHaveCSS('font-family', /Inter Variable/)
    await expect(page.locator('header img')).toHaveJSProperty('complete', true)
    expect(await page.evaluate(() => document.fonts.check('600 32px "Inter Variable"', 'Новини'))).toBe(true)
  })
}
