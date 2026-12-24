import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { KeyCard } from '@/components/keys/key-card'
import { KeysNotes } from '@/components/keys/keys-notes'
import { ServiceKeysNotice } from '@/components/keys/service-keys-notice'
import { Link } from '@/i18n/navigation'
import { KEY_PROVIDERS } from '@/lib/keys/providers'
import { readBotsWithOwnKeys, readKeyList } from '@/lib/keys/read-keys'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The title of the page with the way back: an async page cannot use `useTranslations`. */
function KeysTitle({ lead }: { lead: boolean }): JSX.Element {
  const t = useTranslations('Keys')
  return (
    <header className="grid gap-2">
      <Link href={AREA_PATH.Cabinet} className="tap-line text-sm underline-offset-4 hover:underline">
        {t('back')}
      </Link>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      {lead && <p className="text-muted-foreground">{t('lead')}</p>}
    </header>
  )
}

/** The user's own keys of the search and of the language model. */
export default async function KeysPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [{ keys, serviceKeys }, bots] = await Promise.all([readKeyList(), readBotsWithOwnKeys()])
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <KeysTitle lead={!serviceKeys} />
      {serviceKeys ? <ServiceKeysNotice /> : <KeysNotes />}
      {/* A user on the service's keys is shown only the keys they saved, which they may delete: none is asked for */}
      {KEY_PROVIDERS.filter(({ provider }) => !serviceKeys || keys.some((status) => status.provider === provider)).map(
        (provider) => (
          <KeyCard
            key={provider.provider}
            {...provider}
            ownedBy={bots.filter(({ providers }) => providers.includes(provider.provider))}
            status={keys.find((status) => status.provider === provider.provider) ?? null}
          />
        )
      )}
    </div>
  )
}
