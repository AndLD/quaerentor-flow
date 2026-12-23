import type { Bot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { FixedItemsHelp } from '@/components/bots/fixed-items-help'
import { Link } from '@/i18n/navigation'
import type { BotEditor } from '@/lib/bots/bot-editors'

/** The title of an editor of a bot, with the way back to the bot. */
export function EditorTitle({ bot, editor }: { bot: Bot; editor: BotEditor }): JSX.Element {
  const t = useTranslations('Bots')
  return (
    <header className="grid gap-2">
      <Link
        href={`/app/bots/${bot.id}`}
        data-selectable
        className="tap-line text-sm wrap-anywhere underline-offset-4 hover:underline"
      >
        {t('setup.back', { name: bot.name })}
      </Link>
      <div className="flex items-center gap-1">
        <h1 className="text-2xl font-semibold">{t(`setup.editor.${editor}`)}</h1>
        {editor === 'items' && <FixedItemsHelp />}
      </div>
    </header>
  )
}
