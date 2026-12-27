'use client'

import { type JSX, type ReactNode, useEffect, useRef } from 'react'

/**
 * The settings of a bot as a viewer sees them (task 22.4): the same page, every field shown as text that cannot be changed and no button that they may
 * not press. A button that only opens or closes a part (`aria-expanded`) stays, and the links. The fields are switched off in the browser as well as
 * in the style, so that no key of the keyboard changes or sends anything; nothing here is what keeps a viewer from changing a bot, the API refuses them.
 */
export function ReadOnlyArea({ children }: { children: ReactNode }): JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = root.current
    if (element === null) return
    const lock = (): void => {
      for (const field of element.querySelectorAll<HTMLElement>(
        "input, textarea, select, button[role='checkbox'], button[role='switch'], button[role='radio']"
      )) {
        if (field.hasAttribute('data-readonly-locked')) continue
        field.setAttribute('data-readonly-locked', '')
        field.setAttribute('disabled', '')
      }
    }
    lock()
    // A part that opens later brings fields of its own
    const watch = new MutationObserver(lock)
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
