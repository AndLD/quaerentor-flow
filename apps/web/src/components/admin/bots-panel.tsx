'use client'

import { type AdminBotList, adminBotSearchSchema } from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The bots of every user: a search by the bot's name, its owner's email or an id, and the list the newest first, a page at a time. */
export function BotsPanel({ first }: { first: AdminBotList }): JSX.Element {
  const t = useTranslations('AdminBots')
  const format = useFormatter()
  const [api] = useState(() => createApiClient())
  const [search, setSearch] = useState('')
  // The search that the list below answers: "show more" asks for the next page of it, not of what is being typed
  const [searched, setSearched] = useState<string | undefined>('')
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: adminBotSearchSchema,
    send: (body) => api.POST('/admin/bots/search', { body }),
    onSuccess: ({ search: asked }, answer) => {
      setSearched(asked)
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: adminBotSearchSchema,
    send: (body) => api.POST('/admin/bots/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ bots: [...current.bots, ...answer.bots], next: answer.next }))
    }
  })
  return (
    <div className="grid gap-6">
      <form
        noValidate
        role="search"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void found.run({ search })
        }}
      >
        <TextField
          name="search"
          type="search"
          label={t('searchLabel')}
          autoComplete="off"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
        />
        <SubmitButton pending={found.pending} label={t('search')} pendingLabel={t('searching')} />
        <FormFailure failure={found.failure} />
      </form>
      {list.bots.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <ul className="grid gap-3">
          {list.bots.map((bot) => (
            <li key={bot.id}>
              <SettingsCard title={bot.name} lead={bot.owner.email ?? t('noEmail')}>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <span>
                    {t(`state.${bot.state}`)}
                    {bot.pauseReason !== undefined && `, ${t(`pausedBy.${bot.pauseReason}`)}`}
                  </span>
                  <span>
                    {t('created', {
                      date: format.dateTime(new Date(bot.createdAt), { dateStyle: 'medium', timeZone: 'UTC' })
                    })}
                  </span>
                </p>
                <Link
                  href={`/admin/bots/${bot.id}`}
                  className="text-sm underline-offset-4 hover:underline"
                  aria-label={t('openBot', { name: bot.name })}
                >
                  {t('open')}
                </Link>
              </SettingsCard>
            </li>
          ))}
        </ul>
      )}
      {list.next !== null && (
        <div className="grid gap-2">
          <Button
            variant="outline"
            disabled={more.pending}
            onClick={() => {
              void more.run({ search: searched, after: list.next })
            }}
          >
            {more.pending ? t('loading') : t('more')}
          </Button>
          <FormFailure failure={more.failure} />
        </div>
      )}
    </div>
  )
}
