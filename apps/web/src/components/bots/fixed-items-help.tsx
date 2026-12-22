'use client'

import { InfoIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/**
 * The "i" button beside the fixed items of a bot, which opens what they are and how they work (the product's "fixed items"). It opens by a
 * press and by the keyboard, never by hover alone, and shuts by Escape or a press outside.
 */
export function FixedItemsHelp(): JSX.Element {
  const t = useTranslations('Bots.fixedItemsHelp')
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={t('button')}>
          <InfoIcon aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={t('title')}
        align="start"
        className="grid max-h-[70dvh] gap-2 overflow-y-auto text-sm"
      >
        <p className="font-medium">{t('title')}</p>
        <p>{t('what')}</p>
        <p>{t('ways')}</p>
        <ul className="grid list-disc gap-1 pl-5">
          <li>{t('api')}</li>
          <li>{t('search')}</li>
        </ul>
        <p>{t('days')}</p>
        <p>{t('left')}</p>
        <p>{t('cost')}</p>
      </PopoverContent>
    </Popover>
  )
}
