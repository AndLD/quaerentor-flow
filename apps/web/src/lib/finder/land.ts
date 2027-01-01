/** The event that a choice in the header's search sends once it has led to the page: the anchor in the address is then landed on (I-246). */
export const LAND_EVENT = 'finder:land'

/** How long the mark on a card that was landed on stays, in milliseconds; the same as the animation in `globals.css`. */
export const MARK_MILLISECONDS = 2200

const TRIES = 40
const TRY_EVERY = 100

/** The first fold inside an element that is folded: a card or a part of a page that opens by its heading. */
function foldedInside(element: HTMLElement): HTMLElement | null {
  const button = element.querySelector(
    'h1 > button[aria-expanded="false"], h2 > button[aria-expanded="false"], h3 > button[aria-expanded="false"]'
  )
  return button instanceof HTMLElement ? button : null
}

/** Opens every fold that holds the element, and the first one inside it: a part of a page that folds by its heading, a `details`, a card of the page that starts folded. */
export function openAround(element: HTMLElement): void {
  foldedInside(element)?.click()
  for (let node: HTMLElement | null = element; node !== null; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement) node.open = true
    if (node.hidden && node.id !== '') {
      const opener = document.querySelector(`[aria-controls~="${CSS.escape(node.id)}"]`)
      if (opener instanceof HTMLElement && opener.getAttribute('aria-expanded') === 'false') opener.click()
    }
  }
}

/** Marks an element for a moment, which a reader of a screen reads as nothing: the mark is for the eyes. */
function mark(element: HTMLElement): void {
  element.setAttribute('data-landed', '')
  window.setTimeout(() => {
    element.removeAttribute('data-landed')
  }, MARK_MILLISECONDS)
}

/**
 * Lands on the anchor of an address: waits for the element while the page is still being drawn, opens what folds around it, scrolls it to the top
 * of the page and marks it. Returns what stops the waiting.
 */
export function landOn(anchor: string): () => void {
  let tries = 0
  let timer: number | undefined
  const attempt = (): void => {
    const element = document.getElementById(anchor)
    if (element === null) {
      tries += 1
      if (tries < TRIES) timer = window.setTimeout(attempt, TRY_EVERY)
      return
    }
    openAround(element)
    element.scrollIntoView({ block: 'start' })
    mark(element)
  }
  attempt()
  return () => {
    window.clearTimeout(timer)
  }
}
