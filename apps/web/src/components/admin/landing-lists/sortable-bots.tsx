'use client'

import type { LandingListBot, LandingMark } from '@quaerentor/contracts'
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon, XIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type JSX, type PointerEvent, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Where a bot is dragged from and to: the rows are the list's, in the order that visitors see. */
interface Drag {
  readonly from: number
  readonly over: number
}

/**
 * The bots of one list, in the order that visitors see, each with a handle to drag it by (a mouse and a finger: the pointer events, and `touch-action: none` on
 * the handle so that a finger drags and the page does not scroll), and the buttons "up" and "down", which work by the keyboard, and "take out". A move or a
 * removal is the page's to save: this list holds nothing of its own.
 */
export function SortableBots({
  bots,
  marks,
  disabled,
  onMove,
  onTakeOut
}: {
  bots: readonly LandingListBot[]
  marks: readonly LandingMark[]
  disabled: boolean
  onMove: (from: number, to: number) => void
  onTakeOut: (index: number) => void
}): JSX.Element {
  const t = useTranslations('AdminBotsLibrary.landingLists')
  const rows = useRef<HTMLOListElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)

  /** The row that the pointer is over, by its height: above the first is the first, below the last is the last. */
  const rowAt = (clientY: number): number => {
    const items = Array.from(rows.current?.children ?? [])
    const found = items.findIndex((item) => clientY < item.getBoundingClientRect().bottom)
    return found === -1 ? Math.max(items.length - 1, 0) : found
  }
  const begin = (from: number) => (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || (event.pointerType === 'mouse' && event.button !== 0)) return
    // The pointer stays with the handle until it is let go, wherever it moves
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ from, over: from })
  }
  const follow = (event: PointerEvent<HTMLButtonElement>): void => {
    if (drag !== null) setDrag({ from: drag.from, over: rowAt(event.clientY) })
  }
  const drop = (event: PointerEvent<HTMLButtonElement>): void => {
    if (drag === null) return
    const to = rowAt(event.clientY)
    setDrag(null)
    if (to !== drag.from) onMove(drag.from, to)
  }

  return (
    <ol ref={rows} aria-label={t('list')} className="grid gap-2">
      {bots.map((bot, index) => (
        <li
          key={bot.botId}
          data-testid="landing-bot"
          data-bot-id={bot.botId}
          className={cn(
            'grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[auto_1fr_auto] sm:items-center',
            drag?.from === index && 'opacity-60',
            drag !== null && drag.over === index && drag.from !== index && 'border-primary'
          )}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={t('drag', { name: bot.name })}
              disabled={disabled}
              className="flex size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-md border select-none disabled:cursor-not-allowed disabled:opacity-50"
              onPointerDown={begin(index)}
              onPointerMove={follow}
              onPointerUp={drop}
              onPointerCancel={() => {
                setDrag(null)
              }}
            >
              <GripVerticalIcon aria-hidden className="size-4" />
            </button>
            <span className="w-6 text-sm text-muted-foreground tabular-nums">{index + 1}</span>
          </div>
          <div className="grid min-w-0 gap-0.5">
            <span data-selectable className="font-medium [overflow-wrap:anywhere]">
              {bot.name}
            </span>
            <span data-testid="landing-mark" className="text-sm text-muted-foreground">
              {t(`mark.${marks[index] as LandingMark}`)}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t('up', { name: bot.name })}
              disabled={disabled || index === 0}
              onClick={() => {
                onMove(index, index - 1)
              }}
            >
              <ArrowUpIcon aria-hidden />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t('down', { name: bot.name })}
              disabled={disabled || index === bots.length - 1}
              onClick={() => {
                onMove(index, index + 1)
              }}
            >
              <ArrowDownIcon aria-hidden />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t('takeOut', { name: bot.name })}
              disabled={disabled}
              onClick={() => {
                onTakeOut(index)
              }}
            >
              <XIcon aria-hidden />
            </Button>
          </div>
        </li>
      ))}
    </ol>
  )
}
