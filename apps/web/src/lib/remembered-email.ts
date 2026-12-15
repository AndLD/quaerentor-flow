import { useSyncExternalStore } from 'react'

const KEY = 'account-email'

const listeners = new Set<() => void>()

/** The email a person typed on an account page, kept for the tab only so that the next page does not ask again. Storage may be refused. */
const read = (): string => {
  try {
    return window.sessionStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function rememberEmail(email: string): void {
  try {
    window.sessionStorage.setItem(KEY, email)
  } catch {
    // Without storage the next page asks for the email again
  }
  listeners.forEach((listener) => {
    listener()
  })
}

/** The remembered email and a way to change it; empty on the server, and until the page is in the browser. */
export function useRememberedEmail(): readonly [string, (email: string) => void] {
  return [useSyncExternalStore(subscribe, read, () => ''), rememberEmail]
}
