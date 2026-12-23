import { expect, type Page } from '@playwright/test'
import { deviceWidth, fitsDevice } from './device-width'

/**
 * A list of the admin area is a table with these columns, on a desktop and on a phone, where the rows are stacked: the page does not scroll
 * sideways, and every control of the table is within the screen.
 */
export async function expectTable(page: Page, name: string, columns: readonly string[]): Promise<void> {
  const table = page.getByRole('table', { name })
  await expect(table.getByRole('columnheader')).toHaveText([...columns])
  expect(await fitsDevice(page)).toBe(true)
  const outside = await table.locator('a, button, select').evaluateAll(
    (controls, width) =>
      controls.filter((control) => {
        const { left, right } = control.getBoundingClientRect()
        return left < 0 || right > width
      }),
    deviceWidth(page)
  )
  expect(outside).toHaveLength(0)
}
