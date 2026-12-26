'use client'

import { API_ERROR_CODE, type CopyCheck, COPY_LIMIT, copyPublicBotSchema, UNLIMITED } from '@quaerentor/contracts'
import { CopyIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** What the page knows of the visitor and of the copy before it is made. */
type Standing =
  | { readonly kind: 'checking' }
  /** Nobody is signed in: the button leads to the sign-in, which brings them back here. */
  | { readonly kind: 'visitor' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'gone' }
  | { readonly kind: 'known'; readonly check: CopyCheck }

const CHECKING: Standing = { kind: 'checking' }

/** A button whose words may take two lines, so that a long one in another language never makes the page wider than a phone. */
const WRAPPING_BUTTON = 'h-auto min-h-9 max-w-full whitespace-normal'

/** The words of the messages that tell each limit a copy may pass, beside the number of bots. */
const LIMIT_WORDS = {
  [COPY_LIMIT.Bots]: 'bots',
  [COPY_LIMIT.TopicsPerBot]: 'topics',
  [COPY_LIMIT.FixedItemsPerBot]: 'fixedItems',
  [COPY_LIMIT.RetentionDays]: 'retention'
} as const

const HTTP_UNAUTHORIZED = 401
const HTTP_NOT_FOUND = 404

/** The path of the public page of a bot, which a visitor who signs in comes back to. */
const botPagePath = (botId: string): string => `/bots-library/${botId}`

/** The path of the cabinet's page of a bot, which the copy is taken to. */
const copyPagePath = (botId: string): string => `/app/bots/${botId}?copied=1`

/**
 * The button that copies a public bot to the visitor's own account (task 25.6). It asks the API first what the visitor's plan says of the copy, so that what
 * does not fit is told before anything is made; a visitor who is not signed in is led to the sign-in and brought back here. The press carries an id that this
 * button made once, so that two presses of it make one copy.
 */
export function CopyBotAction({ botId }: { botId: string }): JSX.Element {
  const t = useTranslations('PublicBotCopy')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [standing, setStanding] = useState<Standing>(CHECKING)
  const [gone, setGone] = useState(false)
  const [copyId] = useState(() => crypto.randomUUID())

  useEffect(() => {
    let current = true
    void api
      .GET('/bots-library/bots/{botId}/copy', { params: { path: { botId } } })
      .then(({ data, response }) => {
        if (!current) return
        if (data !== undefined) setStanding({ kind: 'known', check: data })
        else if (response.status === HTTP_UNAUTHORIZED) setStanding({ kind: 'visitor' })
        else if (response.status === HTTP_NOT_FOUND) setStanding({ kind: 'gone' })
        else setStanding({ kind: 'unavailable' })
      })
      .catch(() => {
        if (current) setStanding({ kind: 'unavailable' })
      })
    return () => {
      current = false
    }
  }, [api, botId])

  const form = useApiForm({
    schema: copyPublicBotSchema,
    send: (body) => api.POST('/bots-library/bots/{botId}/copy', { params: { path: { botId } }, body }),
    onSuccess: (_body, copied) => {
      router.push(copyPagePath(copied.botId))
    },
    onRefused: (failure) => {
      // The bot stopped being public while the page was open: it answers as one that does not exist
      if (failure !== API_ERROR_CODE.NotFound) return false
      setGone(true)
      return true
    }
  })

  if (standing.kind === 'gone' || gone) {
    return (
      <p role="status" className="text-sm" data-testid="copy-gone">
        {t('gone')}{' '}
        <Link href="/bots-library" className="font-medium underline underline-offset-4">
          {t('goneLink')}
        </Link>
      </p>
    )
  }
  if (standing.kind === 'visitor') {
    return (
      <div className="grid gap-1">
        <Button asChild className={WRAPPING_BUTTON}>
          <Link href={`/sign-in?next=${encodeURIComponent(botPagePath(botId))}`} data-testid="copy-sign-in">
            <CopyIcon aria-hidden="true" />
            {t('signIn')}
          </Link>
        </Button>
        <p className="text-sm text-muted-foreground">{t('note')}</p>
      </div>
    )
  }
  if (standing.kind === 'known' && standing.check.own) {
    return (
      <p className="text-sm" data-testid="copy-own">
        {t('own')}{' '}
        <Link href={`/app/bots/${botId}`} className="font-medium underline underline-offset-4">
          {t('ownLink')}
        </Link>
      </p>
    )
  }
  const check = standing.kind === 'known' ? standing.check : null
  const breaches = check?.breaches ?? []
  return (
    <div className="grid max-w-xl gap-2">
      <div>
        <Button
          data-testid="copy-button"
          className={WRAPPING_BUTTON}
          disabled={
            standing.kind === 'checking' || standing.kind === 'unavailable' || !(check?.fits ?? false) || form.pending
          }
          onClick={() => {
            void form.run({ id: copyId })
          }}
        >
          <CopyIcon aria-hidden="true" />
          <PendingLabel pending={form.pending} label={t('button')} pendingLabel={t('working')} />
        </Button>
      </div>
      {standing.kind === 'unavailable' && (
        <p role="alert" className="text-sm text-destructive">
          {t('unavailable')}
        </p>
      )}
      {breaches.map(({ limit, needed, allowed }) => (
        <p key={limit} role="alert" data-testid={`copy-limit-${limit}`} className="text-sm text-destructive">
          {limit === COPY_LIMIT.Bots
            ? t('limit.bots', { allowed: allowed === UNLIMITED ? 0 : allowed })
            : t(`limit.${LIMIT_WORDS[limit]}`, { needed, allowed: allowed === UNLIMITED ? 0 : allowed })}
        </p>
      ))}
      {check !== null && check.secrets.length > 0 && (
        <div className="grid gap-1 rounded-md border p-3 text-sm" data-testid="copy-secrets">
          <p className="font-medium">{t('secrets.title')}</p>
          <p className="text-muted-foreground">{t('secrets.lead')}</p>
          <ul className="grid gap-1">
            {check.secrets.map(({ name, hosts }) => (
              <li key={name} className="break-words">
                {t('secrets.item', { name, hosts: hosts.join(', ') })}
              </li>
            ))}
          </ul>
        </div>
      )}
      {breaches.length === 0 && <p className="text-sm text-muted-foreground">{t('note')}</p>}
      <FormFailure failure={form.failure} />
    </div>
  )
}
