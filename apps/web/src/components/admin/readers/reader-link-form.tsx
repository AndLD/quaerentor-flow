'use client'

import {
  type BotReaderLink,
  type MakeReaderLink,
  makeReaderLinkSchema,
  type ReaderBot,
  OFFERED_LANGUAGES,
  type ReaderLanguageCode,
  type ShownReaderLink
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SelectField } from '@/components/account/select-field'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { ReaderLinkCopy } from './reader-link-copy'

const SERVICE = ''

/**
 * The form of an invitation link (task 27.3): the bot, which is one of the admin's own or the service, and the language of the reader. The language is
 * the bot's as soon as a bot is chosen, and is shown before the link is made; a language that differs is warned of and never stops the form. A bot's
 * page of channels uses it again with the bot fixed (27.4). A made link shows its two buttons.
 */
export function ReaderLinkForm({
  bots,
  adminLanguage,
  fixedBotId,
  initialLanguage,
  workingLinks,
  onMade
}: {
  bots: readonly ReaderBot[]
  /** The language of the admin's own pages, which a link for the service begins with */
  adminLanguage: ReaderLanguageCode
  /** A bot the form is for, which the page of that bot chose: the form does not ask for it */
  fixedBotId?: string
  /** The language to begin with where no bot gives one, such as that of the person the link is for */
  initialLanguage?: ReaderLanguageCode
  /**
   * The links already made for the bot that are not cancelled (a bot's page of channels, 27.4): where one is in the chosen language, it is shown again and
   * none is made, so that a bot has one link for each language and not one for each press.
   */
  workingLinks?: readonly BotReaderLink[]
  onMade?: (link: ShownReaderLink) => void
}): JSX.Element {
  const t = useTranslations('AdminReaders')
  const [api] = useState(() => createApiClient())
  const languageOf = (id: string): ReaderLanguageCode | null => bots.find((bot) => bot.id === id)?.language ?? null
  const [botId, setBotId] = useState(fixedBotId ?? SERVICE)
  const [language, setLanguage] = useState<ReaderLanguageCode>(
    (fixedBotId !== undefined ? languageOf(fixedBotId) : null) ?? initialLanguage ?? adminLanguage
  )
  const [made, setMade] = useState<ShownReaderLink | null>(null)
  // A link of the bot that was made before, shown again by its id
  const [again, setAgain] = useState<string | null>(null)
  const [known, setKnown] = useState<readonly BotReaderLink[]>(workingLinks ?? [])
  const form = useApiForm({
    schema: makeReaderLinkSchema,
    send: (body: MakeReaderLink) => api.POST('/admin/readers/links', { body }),
    onSuccess: (_body, link) => {
      setMade(link)
      setKnown((links) => [...links, { id: link.id, language: link.language }])
      onMade?.(link)
    }
  })
  const botLanguage = botId === SERVICE ? null : languageOf(botId)
  const name = (code: ReaderLanguageCode): string => t(`languages.${code}`)
  const choose = (id: string): void => {
    setBotId(id)
    setMade(null)
    setAgain(null)
    // The language begins as the bot's, and is shown before the link is made
    const own = id === SERVICE ? null : languageOf(id)
    setLanguage(own ?? (id === SERVICE ? (initialLanguage ?? adminLanguage) : language))
  }
  return (
    <div className="grid gap-4">
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          setMade(null)
          setAgain(null)
          const same = workingLinks === undefined ? undefined : known.find((link) => link.language === language)
          if (same !== undefined) {
            setAgain(same.id)
            return
          }
          void form.run({ ...(botId !== SERVICE && { botId }), language })
        }}
      >
        {fixedBotId === undefined && (
          <SelectField
            name="botId"
            label={t('forLabel')}
            value={botId}
            onChange={(event) => {
              choose(event.target.value)
            }}
          >
            <option value={SERVICE}>{t('forService')}</option>
            {bots.map((bot) => (
              <option key={bot.id} value={bot.id}>
                {bot.name}
              </option>
            ))}
          </SelectField>
        )}
        <SelectField
          name="language"
          label={t('languageLabel')}
          hint={t('languageHint')}
          caution={
            botLanguage !== null && botLanguage !== language
              ? t('differs', { bot: name(botLanguage), reader: name(language) })
              : undefined
          }
          value={language}
          onChange={(event) => {
            setLanguage(event.target.value as ReaderLanguageCode)
            setMade(null)
            setAgain(null)
          }}
        >
          {OFFERED_LANGUAGES.map((code) => (
            <option key={code} value={code}>
              {name(code)}
            </option>
          ))}
        </SelectField>
        {botLanguage === language && (
          <p role="status" data-testid="language-note" className="text-sm text-muted-foreground">
            {t('botSpeaks', { language: name(botLanguage) })}
          </p>
        )}
        <div>
          <Button type="submit" disabled={form.pending}>
            <PendingLabel pending={form.pending} label={t('make')} pendingLabel={t('making')} />
          </Button>
        </div>
        <FormFailure failure={form.failure} />
      </form>
      {made !== null && (
        <section aria-label={t('madeTitle')} className="grid gap-3 rounded-lg border p-4">
          <h3 className="font-medium">{t('madeTitle')}</h3>
          <ReaderLinkCopy link={made} />
        </section>
      )}
      {again !== null && (
        <section aria-label={t('workingTitle')} className="grid gap-3 rounded-lg border p-4">
          <h3 className="font-medium">{t('workingTitle')}</h3>
          <p className="text-sm text-muted-foreground">{t('workingLine', { language: name(language) })}</p>
          <ReaderLinkCopy linkId={again} />
        </section>
      )}
    </div>
  )
}
