import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { FixedItemsHelp } from '@/components/bots/fixed-items-help'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { BOT_EDITORS, editorPath } from '@/lib/bots/bot-editors'

/** The ways to the editors of a bot's configuration. */
/** The keys are the owner's and the manager's: another guest is led to the editors that show them something. */
export function SetupCard({ botId, guest = false }: { botId: string; guest?: boolean }): JSX.Element {
  const t = useTranslations('Bots.setup')
  return (
    <SettingsCard title={t('title')}>
      <ul className="grid gap-4">
        {BOT_EDITORS.filter((editor) => !guest || editor !== 'keys').map((editor) => (
          <li key={editor} className="grid gap-1">
            <div className="flex items-center gap-1">
              <Link href={editorPath(botId, editor)} className="font-medium">
                {t(`editor.${editor}`)}
              </Link>
              {editor === 'items' && <FixedItemsHelp />}
            </div>
            <p className="text-sm text-muted-foreground">{t(`about.${editor}`)}</p>
          </li>
        ))}
      </ul>
    </SettingsCard>
  )
}
