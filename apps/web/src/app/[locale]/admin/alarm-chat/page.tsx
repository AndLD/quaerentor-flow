import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { AlarmChatPanel } from '@/components/admin/alarm-chat-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readAlarmSwitches } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function AlarmChatTitle(): JSX.Element {
  const t = useTranslations('Admin.alarmChatPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The alarm chat (I-245): each kind of message that goes to the admins' chat, with its switch. */
export default async function AlarmChatPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/alarm-chat'))
  const timeZone = await adminTimeZone(locale)
  const { switches } = await readAlarmSwitches()
  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <AlarmChatTitle />
      <AlarmChatPanel initial={switches} timeZone={timeZone} />
    </div>
  )
}
