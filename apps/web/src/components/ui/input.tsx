import type { ComponentProps, JSX } from 'react'
import { cn } from '@/lib/utils'

export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>): JSX.Element {
  return (
    <input
      type={type}
      className={cn(
        'h-9 w-full min-w-0 rounded-md border bg-background px-3 py-1 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm',
        className
      )}
      {...props}
    />
  )
}
