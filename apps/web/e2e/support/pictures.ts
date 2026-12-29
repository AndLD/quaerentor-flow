import type { Locator, Page } from '@playwright/test'

/**
 * Where a run that is asked for pictures keeps them (`I234_PICTURES` names the folder, which the log of I-234 points to); with none, no picture is taken.
 * The picture is of the element given, named with the width of the screen it was taken at.
 */
export async function picture(page: Page, target: Locator, name: string): Promise<void> {
  const folder = process.env['I234_PICTURES']
  if (folder === undefined) return
  await target.scrollIntoViewIfNeeded()
  await target.screenshot({ path: `${folder}/${name}-${String(page.viewportSize()?.width ?? 0)}.png` })
}
