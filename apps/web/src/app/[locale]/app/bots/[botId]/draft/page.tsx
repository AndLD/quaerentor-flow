import { configurationChanges } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { ChangeList } from '@/components/bots/draft/change-list'
import { DraftActions } from '@/components/bots/draft/draft-actions'
import { TrySettingsCard } from '@/components/bots/draft/try-settings-card'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { readBotSetup } from '@/lib/bots/read-bots'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { readBotDraft } from '@/lib/bots/read-draft'
import { mayEdit, readStanding } from '@/lib/bots/read-standing'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** What the draft of a bot's settings changes, and the ways to publish it or to discard it (task 21.15). */
export default async function DraftPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [bot, standing] = await Promise.all([readBotSetup(botId), readStanding(botId)])
  // The draft is read by those who may edit; a viewer has none to see (task 22.4)
  if (bot === null || standing === null || !mayEdit(standing)) notFound()
  const found = await readBotDraft(botId)
  if (found === null) notFound()
  const { draft, live, base } = found
  const behind = draft !== null && draft.baseVersion !== live.version
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <DraftTitle botId={bot.id} name={bot.name} />
      <GuestFrame botId={bot.id} standing={standing} />
      {draft === null || base === null ? (
        <NoDraft />
      ) : (
        <>
          <Changes
            draftChanges={configurationChanges(base, draft.configuration)}
            liveChanges={behind ? configurationChanges(base, live.configuration) : []}
          />
          <DraftActions botId={bot.id} revision={draft.revision} behind={behind} />
          <SettingsCard title={bot.name}>
            <TrySettingsCard botId={bot.id} />
            <div className="flex flex-wrap gap-x-4">
              {(['search', 'sources', 'items', 'post', 'schedule'] as const).map((editor) => (
                <EditorLink key={editor} botId={bot.id} editor={editor} />
              ))}
            </div>
          </SettingsCard>
        </>
      )}
    </div>
  )
}

function DraftTitle({ botId, name }: { botId: string; name: string }): JSX.Element {
  const t = useTranslations('Bots.draft')
  return (
    <header className="grid gap-2">
      <Link href={`/app/bots/${botId}`} className="tap-line text-sm wrap-anywhere underline-offset-4 hover:underline">
        {t('back', { name })}
      </Link>
      <h1 data-selectable className="text-2xl font-semibold wrap-anywhere">
        {t('title', { name })}
      </h1>
    </header>
  )
}

function NoDraft(): JSX.Element {
  const t = useTranslations('Bots.draft')
  return (
    <SettingsCard title={t('cardTitle')}>
      <p role="status">{t('none')}</p>
    </SettingsCard>
  )
}

function EditorLink({ botId, editor }: { botId: string; editor: string }): JSX.Element {
  const t = useTranslations('Bots.setup.editor')
  return (
    <Link href={`/app/bots/${botId}/${editor}`} className="tap-line underline underline-offset-4">
      {t(editor as 'search' | 'sources' | 'items' | 'post' | 'schedule')}
    </Link>
  )
}

function Changes({
  draftChanges,
  liveChanges
}: {
  draftChanges: Parameters<typeof ChangeList>[0]['changes']
  liveChanges: Parameters<typeof ChangeList>[0]['changes']
}): JSX.Element {
  const t = useTranslations('Bots.draft')
  return (
    <>
      <SettingsCard title={t('changesTitle')} lead={t('changesLead')}>
        {draftChanges.length === 0 ? (
          <p className="text-sm">{t('noChanges')}</p>
        ) : (
          <ChangeList changes={draftChanges} label={t('changesTitle')} />
        )}
      </SettingsCard>
      {liveChanges.length > 0 && (
        <SettingsCard title={t('liveMovedTitle')} lead={t('liveMovedLead')}>
          <ChangeList changes={liveChanges} label={t('liveMovedTitle')} />
        </SettingsCard>
      )}
    </>
  )
}
