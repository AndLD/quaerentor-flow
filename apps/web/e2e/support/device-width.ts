import type { Page } from '@playwright/test'

// A phone's browser makes its layout viewport as wide as what overflows it, so `window.innerWidth` is never narrower than the page: a check of
// overflow reads the device's width, which the project's viewport holds (found by the pass at phone width, task 14.9).

const widthOf = (page: Page): number => page.viewportSize()?.width ?? 0

/** How far the page reaches beyond the device's width, in pixels; zero or less when it fits. */
export const scrollOverflow = async (page: Page): Promise<number> =>
  (await page.evaluate(() => document.documentElement.scrollWidth)) - widthOf(page)

/** Whether the page fits the device's width. */
export const fitsDevice = async (page: Page): Promise<boolean> => (await scrollOverflow(page)) <= 0

/** The device's width, for a check of where a control lies. */
export const deviceWidth = widthOf
