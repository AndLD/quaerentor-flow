'use client'

import { type JSX, type ReactNode, useEffect, useRef } from 'react'

/** The fields, and the controls that are buttons of a field: a checkbox, a switch and a radio of the page's own kit. */
const FIELDS = "input, textarea, select, button[role='checkbox'], button[role='switch'], button[role='radio']"

/** Switches off each field below that is not yet. */
function lock(element: HTMLElement): void {
  for (const field of element.querySelectorAll<HTMLElement>(FIELDS)) {
    if (field.hasAttribute('data-readonly-locked')) continue
    field.setAttribute('data-readonly-locked', '')
    field.setAttribute('disabled', '')
  }
}

/**
 * The settings of a bot as a viewer sees them (task 22.4): the same page, every field shown as text that cannot be changed and no button that they may
 * not press. A button that only opens or closes a part (`aria-expanded`) stays, and the links. The fields are switched off in the browser as well as
 * in the style, so that no key of the keyboard changes or sends anything; nothing here is what keeps a viewer from changing a bot, the API refuses them.
 */
export function ReadOnlyArea({ children }: { children: ReactNode }): JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The effect runs once the area is on the page, so that its element is there
    const element = root.current as HTMLDivElement
    lock(element)
    // A part that opens later brings fields of its own
    const watch = new MutationObserver(() => {
      lock(element)
    })
    watch.observe(element, { childList: true, subtree: true })
    return () => {
      watch.disconnect()
    }
  }, [])
  return (
    <div ref={root} data-readonly-area className="contents">
      {children}
    </div>
  )
}
