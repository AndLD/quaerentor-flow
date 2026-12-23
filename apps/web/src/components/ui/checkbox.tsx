'use client'

import { CheckIcon, MinusIcon } from 'lucide-react'
import { Checkbox as CheckboxPrimitive } from 'radix-ui'
import type { ComponentProps, JSX } from 'react'
import { cn } from '@/lib/utils'

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>): JSX.Element {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        // The hit box is 24 pixels (WCAG 2.2, 2.5.8) and the box that is drawn 16: the box is the root's own `after`, so that a press anywhere in the 24 is the checkbox's
        'peer group relative size-6 shrink-0 rounded-md bg-transparent outline-none after:absolute after:inset-1 after:rounded-[4px] after:border after:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:after:border-destructive data-[state=checked]:text-primary-foreground data-[state=checked]:after:border-primary data-[state=checked]:after:bg-primary data-[state=indeterminate]:text-primary-foreground data-[state=indeterminate]:after:border-primary data-[state=indeterminate]:after:bg-primary',
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="relative z-10 flex items-center justify-center">
        <CheckIcon className="size-3.5 group-data-[state=indeterminate]:hidden" />
        <MinusIcon className="hidden size-3.5 group-data-[state=indeterminate]:block" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}
