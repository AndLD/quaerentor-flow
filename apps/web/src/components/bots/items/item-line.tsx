'use client'

import { CircleAlertIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type JSX, type ReactNode, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * One value or one request of a fixed item, as a line that says what it holds. Its form opens under the line, and only one line of an item is
 * open at a time. The line is marked when a save found a problem in it; edit and remove are buttons with their names, and a removal asks first.
 */
export function ItemLine({
  label,
  editLabel,
  removeLabel,
  removeAsk,
  removable = true,
  invalid,
  open,
  onToggle,
  onRemove,
  children
}: {
  label: string
  editLabel: string
  removeLabel: string
  removeAsk: string
  /** A request that is the last one of its item cannot be removed. */
  removable?: boolean
  invalid: boolean
  open: boolean
  onToggle: () => void
  onRemove: () => void
  children: ReactNode
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const id = useId()
  const [asking, setAsking] = useState(false)
  const trash = useRef<HTMLButtonElement>(null)
  return (
    <div className={cn('grid min-w-0 gap-3 rounded-md border p-2', invalid && 'border-destructive')}>
      <div className="flex min-w-0 items-center gap-1">
        <span className="min-w-0 flex-1 truncate px-1 text-sm font-medium" title={label}>
          {label}
        </span>
        {invalid && (
          <span className="flex shrink-0 items-center gap-1 text-xs text-destructive">
            <CircleAlertIcon aria-hidden className="size-4" />
            <span className="sr-only sm:not-sr-only">{t('lineProblem')}</span>
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={editLabel}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={onToggle}
        >
          <PencilIcon aria-hidden />
        </Button>
        {removable && (
          <Button
            ref={trash}
            type="button"
            variant="ghost"
            size="icon"
            aria-label={removeLabel}
            onClick={() => {
              setAsking(true)
            }}
          >
            <Trash2Icon aria-hidden />
          </Button>
        )}
      </div>
      {asking && (
        <div role="alert" className="flex flex-wrap items-center gap-2 px-1">
          <p className="text-sm">{removeAsk}</p>
          <Button type="button" variant="destructive" size="sm" onClick={onRemove}>
            {t('removeYes')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            autoFocus
            onClick={() => {
              setAsking(false)
              requestAnimationFrame(() => trash.current?.focus())
            }}
          >
            {t('removeNo')}
          </Button>
        </div>
      )}
      {open && (
        <div id={id} role="group" aria-label={label} className="grid min-w-0 gap-4 border-t px-1 pt-3">
          {children}
          <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={onToggle}>
            {t('done')}
          </Button>
        </div>
      )}
    </div>
  )
}
