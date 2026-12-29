'use client'

import {
  API_ERROR_CODE,
  offeredLanguages,
  type BotLanguage,
  type BotProposal,
  SETUP_STEP,
  type Limit
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { blockedSitesOf, offersLeaveOutRussia, useFromUkraine } from '@/lib/bots/leave-out-russia'
import { botOfProposal } from '@/lib/bots/new-bot'
import { draftOf, type ProposalDraft, proposalOfDraft } from '@/lib/bots/proposal-draft'
import { useApiForm } from '@/lib/forms/use-api-form'
import { markSetup } from '@/lib/setup/mark'
import { BlockedSitesDetails } from '../blocked-sites-details'
import { LeaveOutRussiaField } from '../leave-out-russia-field'
import { LimitNotice } from '../limit-notice'

/** The periods that a run may look back, in hours; the proposed one is offered beside them. */
const PERIODS = [24, 48, 72, 168]

const anyBody = z.custom<ReturnType<typeof botOfProposal>>()

interface ProposalFormProps {
  proposal: BotProposal
  botLimit: Limit
  /** The time zone of the user's account, which with the browser's tells whether the user is from Ukraine. */
  timeZone: string
  /** A test run can be made now, so the press that makes the bot runs it too. */
  runsTest: boolean
  /** A wider search can be made now, which a test run of a bot that the news rarely answer takes. */
  widerOpen: boolean
  /** No suggestion is left, so the model cannot be asked again for another language (I-237). */
  languageLocked?: boolean
  /** Asks the model again for the bot's posts in another language. */
  onLanguage: (language: BotLanguage) => void
  /** Where to go with a bot that is not run at once; its own page when nothing else is asked. */
  onCreated?: ((botId: string) => void) | undefined
}

/** The bot that the model proposes, in plain words, each part open to a change, and the one press that makes it (task 21.9). */
export function ProposalForm({
  proposal,
  botLimit,
  timeZone,
  runsTest,
  widerOpen,
  languageLocked = false,
  onLanguage,
  onCreated
}: ProposalFormProps): JSX.Element {
  const t = useTranslations('Idea')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [draft, setDraft] = useState<ProposalDraft>(() => draftOf(proposal))
  const [invalid, setInvalid] = useState<readonly string[]>([])
  const [limited, setLimited] = useState(false)
  const offersRussia = offersLeaveOutRussia(proposal.language, useFromUkraine(timeZone))
  const [leaveOutRussia, setLeaveOutRussia] = useState(false)
  const [blocked, setBlocked] = useState('')
  const blockedRead = blockedSitesOf(blocked)
  const [blockedWrong, setBlockedWrong] = useState(false)

  const make = useApiForm({
    schema: anyBody,
    send: (body) => api.POST('/bots', { body }),
    onSuccess: async (_body, bot) => {
      markSetup(SETUP_STEP.SettingsAccepted)
      if (!runsTest) {
        if (onCreated === undefined) router.push(`/app/bots/${bot.id}`)
        else onCreated(bot.id)
        return
      }
      const { data } = await api.POST('/bots/{botId}/runs/test', {
        params: { path: { botId: bot.id } },
        body: {
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...(proposal.web && widerOpen && { wider: true })
        }
      })
      // Where the run does not start, the bot's page says why and offers it again
      router.push(data === undefined ? `/app/bots/${bot.id}` : `/app/bots/${bot.id}/runs/${data.id}`)
    },
    onRefused: (failure) => {
      if (failure !== API_ERROR_CODE.BotLimit) return false
      setLimited(true)
      return true
    }
  })

  const change = (next: Partial<ProposalDraft>): void => {
    setDraft((current) => ({ ...current, ...next }))
  }
  const changeAt = <Key extends 'topics' | 'exclude'>(
    key: Key,
    index: number,
    next: Partial<ProposalDraft[Key][number]>
  ): void => {
    setDraft((current) => ({
      ...current,
      [key]: current[key].map((each, at) => (at === index ? { ...each, ...next } : each))
    }))
  }
  const errorOf = (field: string): string | undefined => (invalid.includes(field) ? t('fieldError') : undefined)

  return (
    <form
      noValidate
      aria-label={t('proposal')}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        setLimited(false)
        const read = proposalOfDraft(draft, proposal)
        setInvalid('invalid' in read ? read.invalid : [])
        setBlockedWrong('badLine' in blockedRead)
        if ('proposal' in read && 'sites' in blockedRead) {
          void make.run(
            botOfProposal(read.proposal, { leaveOutRussia: offersRussia && leaveOutRussia, blocked: blockedRead.sites })
          )
        }
      }}
    >
      <p className="font-medium">{t('proposal')}</p>
      {proposal.narrowed && <p className="text-sm text-muted-foreground">{t('narrowed')}</p>}
      {proposal.caveat !== '' && <p data-selectable>{proposal.caveat}</p>}
      {runsTest && proposal.web && (
        <p className="text-sm text-muted-foreground">{widerOpen ? t('searchesWeb') : t('newsOnly')}</p>
      )}
      <TextField
        name="name"
        label={t('name')}
        value={draft.name}
        error={errorOf('name')}
        onChange={(event) => {
          change({ name: event.target.value })
        }}
      />
      <TextAreaField
        name="description"
        label={t('description')}
        value={draft.description}
        error={errorOf('description')}
        onChange={(event) => {
          change({ description: event.target.value })
        }}
      />
      {draft.topics.map((topic, index) => (
        // The topics are changed in place and never moved, so their place is their key
        <fieldset key={index} className="grid gap-3 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">{t('topic', { number: index + 1 })}</legend>
          <TextField
            name={`topic-${String(index)}`}
            label={t('topicName')}
            value={topic.name}
            error={errorOf(`topics.${String(index)}.name`)}
            onChange={(event) => {
              changeAt('topics', index, { name: event.target.value })
            }}
          />
          <TextAreaField
            name={`queries-${String(index)}`}
            label={t('queries')}
            hint={t('onePerLine')}
            value={topic.queries}
            error={errorOf(`topics.${String(index)}.queries`)}
            onChange={(event) => {
              changeAt('topics', index, { queries: event.target.value })
            }}
          />
          <TextAreaField
            name={`words-${String(index)}`}
            label={t('words')}
            hint={t('onePerLine')}
            value={topic.words}
            error={errorOf(`topics.${String(index)}.words`)}
            onChange={(event) => {
              changeAt('topics', index, { words: event.target.value })
            }}
          />
        </fieldset>
      ))}
      {draft.exclude.map((group, index) => (
        <TextAreaField
          key={index}
          name={`exclude-${String(index)}`}
          label={t('leftOut', { group: group.group })}
          hint={t('leftOutHint')}
          value={group.words}
          onChange={(event) => {
            changeAt('exclude', index, { words: event.target.value })
          }}
        />
      ))}
      <SelectField
        name="language"
        label={t('language')}
        value={proposal.language}
        disabled={languageLocked}
        onChange={(event) => {
          onLanguage(event.target.value as BotLanguage)
        }}
      >
        {offeredLanguages().map((language) => (
          <option key={language} value={language}>
            {t(`languages.${language}`)}
          </option>
        ))}
      </SelectField>
      <SelectField
        name="period"
        label={t('period')}
        value={String(draft.lookBackHours)}
        onChange={(event) => {
          change({ lookBackHours: Number(event.target.value) })
        }}
      >
        {[...new Set([...PERIODS, proposal.lookBackHours])]
          .sort((a, b) => a - b)
          .map((hours) => (
            <option key={hours} value={hours}>
              {t('hours', { hours })}
            </option>
          ))}
      </SelectField>
      {offersRussia && <LeaveOutRussiaField checked={leaveOutRussia} onChange={setLeaveOutRussia} />}
      <BlockedSitesDetails
        value={blocked}
        error={blockedWrong && 'badLine' in blockedRead ? t('blockedError', { line: blockedRead.badLine }) : undefined}
        onChange={setBlocked}
      />
      <SubmitButton pending={make.pending} label={runsTest ? t('run') : t('create')} pendingLabel={t('creating')} />
      {limited && <LimitNotice limit={botLimit} />}
      <FormFailure failure={make.failure} />
    </form>
  )
}
