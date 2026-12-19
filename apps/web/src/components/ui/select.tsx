import type { ComponentProps, JSX } from 'react'
import { cn } from '@/lib/utils'

/** The browser's own select, in the look of an input: it works with a keyboard, a screen reader and a phone with nothing added. */
export function Select({ className, ...props }: ComponentProps<'select'>): JSX.Element {
  return (
    <select
      className={cn(
        'h-9 w-full min-w-0 rounded-md border bg-background px-3 py-1 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm',
        className
      )}
      {...props}
    />
  )
}
