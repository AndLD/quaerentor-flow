import type { PostPreviewRequest } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { TelegramText } from './telegram-text'
import { usePostPreview } from './use-post-preview'

/** The post that a channel would get, with sample items, as the editor changes it. */
export function PreviewCard({ request }: { request: PostPreviewRequest }): JSX.Element {
  const t = useTranslations('Bots.post')
  const { messages, fault } = usePostPreview(request)
  return (
    <SettingsCard title={t('preview')} lead={t('previewLead')}>
      {messages === null && fault === null && <p className="text-sm text-muted-foreground">{t('previewWaiting')}</p>}
      {fault !== null && (
        <p role="status" className="text-sm text-destructive">
          {t(`previewFault.${fault}`)}
        </p>
      )}
      {messages?.map(({ kind, body }, index) => (
        <div key={index} className="min-w-0 rounded-lg border bg-background p-3">
          {kind === 'text' ? (
            <TelegramText html={body} />
          ) : (
            <p className="text-sm break-all">{t(`previewMedia.${kind}`, { url: body })}</p>
          )}
        </div>
      ))}
    </SettingsCard>
  )
}
