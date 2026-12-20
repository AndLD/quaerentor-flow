'use client'

import { Popover as Radix } from 'radix-ui'
import type { ComponentProps, JSX } from 'react'
import { cn } from '@/lib/utils'

export const Popover = Radix.Root
export const PopoverTrigger = Radix.Trigger

/** A panel under its button, never wider than the screen. */
export function PopoverContent({ className, ...props }: ComponentProps<typeof Radix.Content>): JSX.Element {
  return (
    <Radix.Portal>
      <Radix.Content
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className={cn(
          'z-50 w-96 max-w-[calc(100vw-1.5rem)] rounded-md border bg-background p-3 text-foreground shadow-md',
          className
        )}
        {...props}
      />
    </Radix.Portal>
  )
}
