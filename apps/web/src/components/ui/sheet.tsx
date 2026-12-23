'use client'

import { XIcon } from 'lucide-react'
import { Dialog } from 'radix-ui'
import type { ComponentProps, JSX } from 'react'
import { cn } from '@/lib/utils'

export const Sheet = Dialog.Root
export const SheetTrigger = Dialog.Trigger
export const SheetClose = Dialog.Close
export const SheetTitle = Dialog.Title

/** A panel that slides in from the left, for the menu below the width of the sidebar. */
export function SheetContent({
  className,
  children,
  closeLabel,
  ...props
}: ComponentProps<typeof Dialog.Content> & { closeLabel: string }): JSX.Element {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <Dialog.Content
        aria-describedby={undefined}
        className={cn('fixed inset-y-0 left-0 z-50 flex w-72 flex-col gap-4 border-r bg-background p-4', className)}
        {...props}
      >
        {children}
        <Dialog.Close
          className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-sm opacity-70 hover:opacity-100"
          aria-label={closeLabel}
        >
          <XIcon className="size-4" />
        </Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  )
}
