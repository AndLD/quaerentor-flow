import type { EmailSending, LegalAdmin, LegalDocument, LegalTexts } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { LegalVersionList } from './legal-version-list'
import { PublishLegalForm } from './publish-legal-form'

/** The text in force of a page, in each language that has one of its own, which the editor of a new version starts from. */
export interface LegalInForce {
  readonly document: LegalDocument
  readonly texts: LegalTexts
}

/** The legal pages in the admin area (task 14.11): for each page its versions, and the editor of a new one. */
export function LegalPanel({
  legal,
  inForce,
  timeZone,
  sending = null
}: {
  legal: LegalAdmin
  inForce: readonly LegalInForce[]
  timeZone: string
  sending?: EmailSending | null
}): JSX.Element {
  const t = useTranslations('AdminLegal')
  return (
    <div className="grid gap-6">
      {legal.documents.map(({ document, accepted, versions }) => (
        <SettingsCard
          key={document}
          title={t(`documents.${document}`)}
          lead={t(accepted ? 'acceptedLead' : 'toldLead')}
        >
          <LegalVersionList
            document={document}
            versions={versions}
            accepted={accepted}
            activeUsers={legal.activeUsers}
            timeZone={timeZone}
          />
          <PublishLegalForm
            document={document}
            start={inForce.find((entry) => entry.document === document)?.texts}
            accepted={accepted}
            activeUsers={legal.activeUsers}
            sending={sending}
          />
        </SettingsCard>
      ))}
    </div>
  )
}
