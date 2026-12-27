'use client'

import { API_KEY_STATE, type ApiKeyProvider, type ApiKeyStatus } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { DeleteKey, KeyForm } from '@/components/keys/key-card'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'

interface BotKeyCardProps {
  readonly botId: string
  readonly provider: ApiKeyProvider
  /** The provider's own name, the same in every language. */
  readonly name: string
  /** The provider's page where a key is made. */
  readonly keysUrl: string
  /** The bot's own key of this provider, if it has one. */
  readonly own: ApiKeyStatus | null
  /** The key of the account, which the bot uses while it has none of its own; a manager is told that there is one and never its hint (task I-233). */
  readonly account: { readonly hint: string | null } | null
}

/** One provider's key for one bot: which key it uses, and the bot's own key to add, replace or remove (I-188). */
export function BotKeyCard({ botId, provider, name, keysUrl, own: read, account }: BotKeyCardProps): JSX.Element {
  const t = useTranslations('Keys.bot')
  const [own, setOwn] = useState(read)
  return (
    <SettingsCard title={name} lead={t('uses.lead')}>
      <div className="grid gap-1 text-sm">
        {own !== null ? (
          <>
            <p className="font-medium">{t('uses.own')}</p>
            <p>{t('kept', { hint: own.hint })}</p>
            <p className={own.state === API_KEY_STATE.Invalid ? 'text-destructive' : 'text-muted-foreground'}>
              {t(`state.${own.state}`)}
            </p>
          </>
        ) : account !== null ? (
          <p>{account.hint === null ? t('uses.accountHidden') : t('uses.account', { hint: account.hint })}</p>
        ) : (
          <p role="status">{t(`uses.none.${provider}`)}</p>
        )}
      </div>
      <Link href="/app/keys" className="tap-line w-fit text-sm underline underline-offset-4">
        {t('toAccount')}
      </Link>
      <a
        href={keysUrl}
        target="_blank"
        rel="noreferrer"
        className="tap-line w-fit text-sm underline underline-offset-4"
      >
        {t('make', { name })}
      </a>
      <KeyForm provider={provider} name={name} botId={botId} replaces={own !== null} onSaved={setOwn} />
      {own !== null && (
        <DeleteKey
          provider={provider}
          name={name}
          botId={botId}
          onDeleted={() => {
            setOwn(null)
          }}
        />
      )}
    </SettingsCard>
  )
}
