'use client'

import { XIcon } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { type JSX, type ReactNode, type RefObject, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** The words of the question that a window asks before it throws away what was typed. */
export interface LeaveTexts {
  message: string
  discard: string
  keep: string
}

/**
 * A window over the page: it takes the focus and gives it back to what opened it (`returnTo`, else what had the focus), closes by Escape or
 * its cross, has a title that a screen reader reads, and scrolls inside on a small screen. It is shown while it is rendered. While `dirty`,
 * a press outside it does not close it, so that what was typed is not lost by accident; with `leave`, every way to close it asks first
 * (what was typed stays while it asks) and a press outside it asks too.
 */
export function Modal({
  title,
  closeLabel,
  dirty = false,
  leave,
  returnTo,
  onClose,
  children,
  className
}: {
  title: string
  closeLabel: string
  dirty?: boolean
  leave?: LeaveTexts
  returnTo?: RefObject<HTMLElement | null>
  onClose: () => void
  children: ReactNode
  className?: string
}): JSX.Element {
  const opener = useRef<Element | null>(null)
  const content = useRef<HTMLDivElement>(null)
  const [asking, setAsking] = useState(false)
  // Open while rendered: the one change it can ask for is to close
  const requestClose = (): void => {
    if (dirty && leave !== undefined) setAsking(true)
    else onClose()
  }
  const keepEditing = (): void => {
    setAsking(false)
    // The form was hidden while the question was shown: the focus goes back to its first field
    requestAnimationFrame(() => {
      content.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus()
    })
  }
  return (
    <Dialog.Root open onOpenChange={requestClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          ref={content}
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const target = returnTo?.current ?? opener.current
            if (target instanceof HTMLElement && target.isConnected) target.focus()
          }}
          onInteractOutside={(event) => {
            if (dirty && leave === undefined) event.preventDefault()
          }}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 content-start gap-4 overflow-y-auto rounded-lg border bg-background p-4 sm:p-6',
            className
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <Dialog.Title className="min-w-0 text-lg font-semibold break-words">{title}</Dialog.Title>
            <Dialog.Close className="rounded-sm p-1 opacity-70 hover:opacity-100" aria-label={closeLabel}>
              <XIcon className="size-4" />
            </Dialog.Close>
          </div>
          {asking && leave !== undefined && (
            <div role="alert" className="grid gap-3">
              <p className="text-sm">{leave.message}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="destructive" onClick={onClose}>
                  {leave.discard}
                </Button>
                <Button type="button" variant="outline" autoFocus onClick={keepEditing}>
                  {leave.keep}
                </Button>
              </div>
            </div>
          )}
          <div className={cn('gap-4', asking ? 'hidden' : 'grid')}>{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** A button of a window's form that asks to close it, as its cross does (it asks before it throws away what was typed). */
export function ModalCancel({ children }: { children: ReactNode }): JSX.Element {
  return (
    <Dialog.Close asChild>
      <Button type="button" variant="outline">
        {children}
      </Button>
    </Dialog.Close>
  )
}
