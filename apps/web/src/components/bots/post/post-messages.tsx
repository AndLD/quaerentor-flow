import type { PostPreview } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { TelegramText } from './telegram-text'

type Message = PostPreview['messages'][number]

/** One message of a post as a channel gets it: a text as Telegram shows it, or the address of the media. */
export function PostMessage({ kind, body, children }: Message & { children?: ReactNode }): JSX.Element {
  const t = useTranslations('Bots.post')
  return (
    <div data-selectable className="grid min-w-0 gap-2 rounded-lg border bg-background p-3">
      {kind === 'text' ? (
        <TelegramText html={body} />
      ) : (
        <p className="text-sm break-all">{t(`previewMedia.${kind}`, { url: body })}</p>
      )}
      {children}
    </div>
  )
}
