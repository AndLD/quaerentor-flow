import { readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { expect, type Page } from '@playwright/test'

// What the pass at phone width (task 14.9) looks at on a page, and how it finds the pages of the app.

/** The width of the pass: the phone of the task, between the 360 pixels of the other specs' phone and a larger phone's 390. */
export const PHONE_WIDTH = 375

/** The smallest side of a control that a thumb presses: WCAG 2.2's level AA (success criterion 2.5.8) names 24 CSS pixels. */
export const MINIMUM_TARGET = 24

/** How many of a page's controls that open something are pressed. */
const MOST_TOGGLES = 6

const APP_ROOT = join(__dirname, '..', '..', 'src', 'app', '[locale]')

/**
 * The pages of the app that have a file, by their folder under `src/app/[locale]` (route groups kept, `/` for the language's own page), and the
 * language's not-found page: the list that a page added later joins without anyone writing it down.
 */
export function pagesOfTheApp(): string[] {
  const found: string[] = []
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(folder, entry.name))
      else if (entry.name === 'page.tsx' || entry.name === 'not-found.tsx') {
        const path = relative(APP_ROOT, folder).split(sep).join('/')
        found.push(entry.name === 'not-found.tsx' ? `${path}not-found` : path === '' ? '/' : path)
      }
    }
  }
  walk(APP_ROOT)
  return found.sort()
}

interface Offender {
  readonly kind: 'sideways' | 'outside' | 'small' | 'covered'
  readonly what: string
  readonly detail: string
}

/**
 * What is wrong with the page as it stands: it scrolls sideways, something of it lies outside the screen, a control is too small to press, or
 * a control is under something else at its centre. Each finding names the element by its tag, its classes and its words.
 */
export async function findingsOf(page: Page): Promise<string[]> {
  return (await findings(page, MINIMUM_TARGET, true)).map(({ kind, what, detail }) => `${kind}: ${what} ${detail}`)
}

async function findings(page: Page, minimum: number, covering: boolean): Promise<Offender[]> {
  // The device's width, not `window.innerWidth`: a mobile browser makes its layout viewport as wide as what overflows it, so that the page never
  // seems wider than its window (as the note of `noOverflow` says)
  const width = page.viewportSize()?.width ?? PHONE_WIDTH
  return page.evaluate(
    ({ smallest, covering: checkCovered, width }) => {
      const found: Offender[] = []
      const name = (element: Element): string => {
        const label = element.getAttribute('aria-label') ?? element.textContent
        const classes = [...element.classList].slice(0, 3).join('.')
        return `<${element.tagName.toLowerCase()}${classes === '' ? '' : `.${classes}`}> “${label.trim().replace(/\s+/g, ' ').slice(0, 40)}”`
      }
      // Drawn: what a closed `details` holds has a box and is not drawn, which `checkVisibility` knows and `display` does not
      const shown = (element: Element, box: DOMRect): boolean =>
        box.width > 0 &&
        box.height > 0 &&
        element.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true })
      const inside = (element: Element, test: (ancestor: Element) => boolean): boolean => {
        for (let up = element.parentElement; up !== null; up = up.parentElement) if (test(up)) return true
        return false
      }

      if (document.documentElement.scrollWidth > width) {
        found.push({
          kind: 'sideways',
          what: 'the page',
          detail: `scrolls sideways: ${String(document.documentElement.scrollWidth)} > ${String(width)}`
        })
      }

      // Content outside the screen that no scrolling box of its own holds, and that is not decoration
      for (const element of document.body.querySelectorAll('*')) {
        const box = element.getBoundingClientRect()
        if (!shown(element, box) || (box.right <= width + 1 && box.left >= -1)) continue
        if (
          inside(element, (up) => {
            const style = getComputedStyle(up)
            return ['auto', 'scroll'].includes(style.overflowX) || up.getAttribute('aria-hidden') === 'true'
          })
        ) {
          continue
        }
        if (
          element.closest('[aria-hidden="true"]') !== null ||
          element.tagName === 'svg' ||
          element instanceof SVGElement
        )
          continue
        // Only the outermost: its children lie outside as well, and say nothing more
        const parent = element.parentElement
        if (parent !== null) {
          const parentBox = parent.getBoundingClientRect()
          if (parentBox.right > width + 1 || parentBox.left < -1) continue
        }
        found.push({
          kind: 'outside',
          what: name(element),
          detail: `lies at ${String(Math.round(box.left))}–${String(Math.round(box.right))} of ${String(width)}`
        })
      }

      // A control smaller than the minimum is allowed when a circle of the minimum's diameter around its centre touches no other control, and no
      // other small control's circle (2.5.8's exception for spacing)
      const targets: { element: Element; box: DOMRect }[] = []
      const spaced = (control: Element, box: DOMRect): boolean => {
        const radius = smallest / 2
        const cx = box.left + box.width / 2
        const cy = box.top + box.height / 2
        return targets.every((other) => {
          if (other.element === control || control.contains(other.element) || other.element.contains(control))
            return true
          const near = other.box
          const small = near.width < smallest || near.height < smallest
          if (small) return Math.hypot(near.left + near.width / 2 - cx, near.top + near.height / 2 - cy) >= smallest
          const dx = Math.max(near.left - cx, 0, cx - near.right)
          const dy = Math.max(near.top - cy, 0, cy - near.bottom)
          return Math.hypot(dx, dy) >= radius
        })
      }
      // The controls
      const controls = document.body.querySelectorAll(
        'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="checkbox"], [role="switch"], [role="tab"], [role="combobox"], [role="menuitem"], [role="radio"]'
      )
      for (const control of controls) {
        const box = control.getBoundingClientRect()
        if (
          box.width > 1 &&
          box.height > 1 &&
          shown(control, box) &&
          control.closest('.sr-only, [aria-hidden="true"]') === null
        ) {
          targets.push({ element: control, box })
        }
      }
      const pressable: Element[] = []
      for (const control of controls) {
        const box = control.getBoundingClientRect()
        if (!shown(control, box)) continue
        if (control.matches(':disabled, [aria-disabled="true"]')) continue
        // What is there for a screen reader alone, and the skip link until it has the focus
        if (box.width <= 1 || box.height <= 1 || control.closest('.sr-only, [data-skip-link]') !== null) continue
        if (control.closest('[aria-hidden="true"]') !== null) continue
        // A link in the middle of a sentence is read in its line and is exempt (2.5.8)
        if (control.tagName === 'A' && getComputedStyle(control).display === 'inline') {
          const block = control.parentElement
          const words = [...(block?.childNodes ?? [])].some(
            (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== ''
          )
          if (words) continue
        }
        // A box that is hidden inside its label: the label is what is pressed
        const label = control instanceof HTMLInputElement ? control.closest('label') : null
        const pressed = label === null ? box : label.getBoundingClientRect()
        if ((pressed.width < smallest || pressed.height < smallest) && !spaced(control, pressed)) {
          found.push({
            kind: 'small',
            what: name(control),
            detail: `is ${String(Math.round(pressed.width))}×${String(Math.round(pressed.height))}`
          })
          continue
        }
        pressable.push(control)
      }
      // Covered: what is at its centre belongs to it or to its label (after the sizes: scrolling moves the boxes they were measured at)
      for (const control of checkCovered ? pressable : []) {
        control.scrollIntoView({ block: 'center', inline: 'nearest' })
        const at = control.getBoundingClientRect()
        const top = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2)
        // A notice over the foot of the page comes and goes by itself, and its own button closes it
        if (top?.closest('[role="log"]') != null) continue
        const inItsLabel = control.closest('label')?.contains(top) ?? false
        if (top !== null && top !== control && !control.contains(top) && !top.contains(control) && !inItsLabel) {
          found.push({ kind: 'covered', what: name(control), detail: `is under ${name(top)}` })
        }
      }
      window.scrollTo(0, 0)
      return found
    },
    { smallest: minimum, covering, width }
  )
}

/** Every finding of the page, softly, so that one page's problems are all listed at once. */
export async function expectUsableOnPhone(page: Page, where: string, covering = true): Promise<void> {
  const offenders = await findings(page, MINIMUM_TARGET, covering)
  const lines = offenders.map(({ kind, what, detail }) => `${kind}: ${what} ${detail}`)
  expect.soft(lines, `${where} at ${String(page.viewportSize()?.width ?? 0)} pixels`).toEqual([])
}

/** Shows what the controls that open something show: each is pressed, the page is read, and the open thing is closed with Escape. */
export async function expectUsableWhenOpened(page: Page, where: string): Promise<void> {
  // Marked first: pressing one changes what the others are
  const count = await page
    .getByRole('main')
    .locator('[aria-expanded="false"]:visible, summary:visible')
    .evaluateAll((toggles, most) => {
      toggles.slice(0, most).forEach((toggle, at) => {
        toggle.setAttribute('data-phone-toggle', String(at))
      })
      return Math.min(toggles.length, most)
    }, MOST_TOGGLES)
  for (let at = 0; at < count; at += 1) {
    const toggle = page.locator(`[data-phone-toggle="${String(at)}"]`)
    const label = ((await toggle.textContent({ timeout: 2_000 }).catch(() => '')) ?? '').trim().slice(0, 30)
    await toggle.scrollIntoViewIfNeeded({ timeout: 2_000 }).catch(() => undefined)
    await toggle.click({ timeout: 2_000 }).catch(() => undefined)
    await expectUsableOnPhone(page, `${where}, after pressing “${label}”`, false)
    await page.keyboard.press('Escape')
  }
}
