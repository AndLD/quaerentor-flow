'use client'

import { DropdownMenu as Menu } from 'radix-ui'
import type { ComponentProps, JSX } from 'react'
import { cn } from '@/lib/utils'

export const DropdownMenu = Menu.Root
export const DropdownMenuTrigger = Menu.Trigger

/** The list under its trigger: arrows move in it, Escape closes it and gives the trigger the focus back (Radix). */
export function DropdownMenuContent({ className, ...props }: ComponentProps<typeof Menu.Content>): JSX.Element {
  return (
    <Menu.Portal>
      <Menu.Content
        sideOffset={8}
        collisionPadding={8}
        className={cn('z-50 min-w-48 rounded-md border bg-background p-1 text-foreground shadow-md', className)}
        {...props}
      />
    </Menu.Portal>
  )
}

export function DropdownMenuItem({ className, ...props }: ComponentProps<typeof Menu.Item>): JSX.Element {
  return (
    <Menu.Item
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0',
        className
      )}
      {...props}
    />
  )
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof Menu.Label>): JSX.Element {
  return <Menu.Label className={cn('px-2 py-2 text-sm text-muted-foreground', className)} {...props} />
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof Menu.Separator>): JSX.Element {
  return <Menu.Separator className={cn('my-1 h-px bg-border', className)} {...props} />
}
