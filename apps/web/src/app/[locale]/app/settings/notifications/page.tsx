import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SharedBotNotices } from '@/components/notifications/shared-bot-notices'
import { NotificationSettingsForm } from '@/components/notifications/notification-settings'
import { Link } from '@/i18n/navigation'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'
import { AREA_PATH, SETTINGS_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The head of the page: an async page cannot use `useTranslations`. */
function NotificationSettingsHead(): JSX.Element {
  const t = useTranslations('NotificationSettings')
  return (
    <div className="grid gap-2">
      <Link href={SETTINGS_PATH} className="tap-line w-fit text-sm underline underline-offset-4">
        {t('back')}
      </Link>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
    </div>
  )
}

export default async function NotificationSettingsPage({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const api = await createServerApi()
  const settings = await answerOf(await api.GET('/notifications/settings'), 'the notification settings')
  const shared = await answerOf(await api.GET('/notifications/shared-bots'), 'the bots shared with the user')
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <NotificationSettingsHead />
      <NotificationSettingsForm initial={settings} />
      <SharedBotNotices bots={shared.bots} />
    </div>
  )
}
