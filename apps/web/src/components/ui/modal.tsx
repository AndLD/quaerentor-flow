'use client'

import { XIcon } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { type JSX, type ReactNode, useRef } from 'react'
import { cn } from '@/lib/utils'

/**
 * A window over the page: it takes the focus and gives it back to what opened it, closes by Escape or its cross, has a title that a screen
 * reader reads, and scrolls inside on a small screen. It is shown while it is rendered. While `dirty`, a press outside it does not close it,
 * so that what was typed is not lost by accident.
 */
export function Modal({
  title,
  closeLabel,
  dirty = false,
  onClose,
  children,
  className
}: {
  title: string
  closeLabel: string
  dirty?: boolean
  onClose: () => void
  children: ReactNode
  className?: string
}): JSX.Element {
  const opener = useRef<Element | null>(null)
  // Open while rendered: the one change it can ask for is to close
  return (
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus()
          }}
          onInteractOutside={(event) => {
            if (dirty) event.preventDefault()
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
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
