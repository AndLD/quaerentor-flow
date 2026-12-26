import { expect, test } from '@playwright/test'
import { findingsOf } from './support/phone'
import { ROUTES, settle, widthPass } from './support/phone-width-pass'
import { pagesOfTheApp } from './support/phone'

// Task 14.9, in the six languages of the website since 26.7: the pass over every page at 375 pixels is in `support/phone-width-pass.ts`, and each of
// the three specs of it runs two languages (this one Ukrainian and English, `phone-width-ru-fr.spec.ts` and `phone-width-de-pl.spec.ts` the others),
// which CI runs as parts of their own, so that the checks of a pull request are as long as one of them (I-192).

test('every page of the app has its visits in this pass', () => {
  expect(Object.keys(ROUTES).sort()).toEqual(pagesOfTheApp())
  for (const [key, visits] of Object.entries(ROUTES)) expect(visits.length, `${key} has a visit`).toBeGreaterThan(0)
})

test('the pass sees what it is for: a wide box, a small button, a link under a cover and a clean page', async ({
  page
}) => {
  await page.goto('/en/plans')
  await settle(page)
  expect(await findingsOf(page)).toEqual([])
  await page.evaluate(() => {
    const wide = document.createElement('div')
    wide.textContent = 'a wide box'
    wide.style.cssText = 'width: 600px; height: 30px; background: #ddd'
    const small = document.createElement('div')
    small.innerHTML =
      '<button style="width: 10px; height: 10px">x</button><button style="width: 10px; height: 10px">y</button>'
    const covered = document.createElement('a')
    covered.href = '/en'
    covered.textContent = 'a covered link of a fair size'
    covered.style.cssText = 'display: block; width: 200px; height: 40px'
    const cover = document.createElement('div')
    cover.style.cssText = 'position: absolute; width: 200px; height: 40px; margin-top: -40px; background: #fff'
    document.querySelector('main')?.append(wide, small, covered, cover)
  })
  const found = (await findingsOf(page)).map((line) => line.split(':')[0])
  expect(found).toEqual(expect.arrayContaining(['sideways', 'outside', 'small', 'covered']))
})

widthPass(['uk', 'en'])
