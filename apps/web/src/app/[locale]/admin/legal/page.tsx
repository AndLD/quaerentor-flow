import { LEGAL_DOCUMENTS } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { LegalPanel } from '@/components/admin/legal/legal-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readLegalAdmin } from '@/lib/admin/read-admin'
import { readLegalPage } from '@/lib/legal/read-legal'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function LegalTitle(): JSX.Element {
  const t = useTranslations('AdminLegal')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The versions of the terms of use, the privacy policy and the cookie notice, and a new version to publish (task 14.11). */
export default async function LegalPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/legal'))
  const timeZone = await adminTimeZone(locale)
  const legal = await readLegalAdmin()
  const inForce = await Promise.all(
    LEGAL_DOCUMENTS.map(async (document) => {
      const [uk, en] = await Promise.all([readLegalPage(document, 'uk'), readLegalPage(document, 'en')])
      return { document, texts: { uk: uk.text, en: en.text } }
    })
  )
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <LegalTitle />
      <LegalPanel legal={legal} inForce={inForce} timeZone={timeZone} />
    </div>
  )
}
