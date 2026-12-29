'use client'

import {
  offeredLanguages,
  IDEA_SENTENCE,
  IDEA_STATE,
  SETUP_STEP,
  TEST_RESIDENCE,
  type IdeaAllowance,
  type TestMode,
  type Limit
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState, useSyncExternalStore } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextAreaField } from '@/components/account/text-area-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { allowanceNoteOf, botsLeftOf, mayAsk } from '@/lib/bots/idea-allowance'
import { useIdea } from '@/lib/bots/use-idea'
import { useIdeaAllowance } from '@/lib/bots/use-idea-allowance'
import { markSetup } from '@/lib/setup/mark'
import { forgetExample, keptExample } from '@/lib/site/kept-example'
import { ResidenceQuestion } from '../test/residence-question'
import { IdeaAllowanceNote } from './idea-allowance-note'
import { ProposalForm } from './proposal-form'

interface IdeaCardProps {
  /** What the test mode says of the user, which decides whether the service's key may be spent and whether a test can be run. */
  mode: TestMode
  /** The user saved a key of Gemini of their own, which the request spends. */
  ownKey: boolean
  botLimit: Limit
  /** How many bots the user has now, which with the limit says how many more they may make. */
  botsUsed: number
  /** What the user has left of the suggestions, as the page read it (I-237). */
  allowance: IdeaAllowance
  /** The most characters of the sentence, by the user's plan (I-227). */
  sentenceLimit: number
  /** The time zone of the user's account, which with the browser's tells whether the user is from Ukraine. */
  timeZone: string
  /** The press that makes the bot runs a test of it too, where one can be run: the first setup. */
  offersTest?: boolean
  onCreated?: (botId: string) => void
}

/** The kept example changes only by a press on another page, which loads this one anew. */
const neverChanges = (): (() => void) => () => undefined

/** Whether a key of the service may be spent for the user now, once they said where they live. */
const serviceServes = (mode: TestMode): boolean =>
  !mode.closed && !mode.regionRefused && mode.residence !== TEST_RESIDENCE.Inside && mode.ready

/** Whether a test run can be made now. */
const testOpen = (mode: TestMode): boolean =>
  serviceServes(mode) && mode.leftToday > 0 && mode.serviceOpensAt === undefined

/**
 * A bot set up from one sentence (task 21.9). Where neither the user's key nor the service's may be spent, the card is not shown: the form of
 * a name and a topic beside it makes the bot.
 */
export function IdeaCard({
  mode,
  ownKey,
  botLimit,
  botsUsed,
  allowance: read,
  sentenceLimit,
  timeZone,
  offersTest = false,
  onCreated
}: IdeaCardProps): JSX.Element | null {
  const t = useTranslations('Idea')
  const refusals = useTranslations('Test.refused.kind')
  const examples = useTranslations('Landing.examples')
  // What the person typed, else the sentence of the example they pressed "Make one like this" on over the landing page (task 21.11)
  const [typed, setSentence] = useState<string>()
  const kept = useSyncExternalStore(neverChanges, keptExample, () => undefined)
  const sentence = typed ?? (kept === undefined ? '' : examples(`${kept}.idea`))
  const { idea, pending, failure, ask: send } = useIdea()
  const { allowance, refresh } = useIdeaAllowance(read)
  const note = allowanceNoteOf(allowance, botsLeftOf(botLimit, botsUsed))
  // What is left is read again after each request, the refused one too, so that the line is right with no reload
  const ask = async (...request: Parameters<typeof send>): Promise<void> => {
    await send(...request)
    await refresh()
  }

  if (!ownKey && !serviceServes(mode)) return null
  if (!ownKey && mode.residence === TEST_RESIDENCE.Unanswered) {
    return (
      <SettingsCard title={t('title')} lead={t('lead')}>
        <ResidenceQuestion />
      </SettingsCard>
    )
  }
  const length = sentence.trim().length
  const short = length < IDEA_SENTENCE.min
  // A text over the limit is told and never cut: the field takes all that is typed or pasted
  const over = Math.max(0, length - sentenceLimit)
  const open = mayAsk(note)

  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (short || over > 0 || !open) return
          markSetup(SETUP_STEP.SentenceWritten)
          setSentence(sentence)
          forgetExample()
          void ask(sentence.trim())
        }}
      >
        <TextAreaField
          name="sentence"
          label={t('sentence')}
          hint={`${t('sentenceHint')} ${t('sentenceCount', { used: length, limit: sentenceLimit })}`}
          error={over > 0 ? t('sentenceOver', { over, limit: sentenceLimit }) : undefined}
          rows={5}
          className="max-h-[60vh] min-h-32 overflow-y-auto"
          value={sentence}
          onChange={(event) => {
            setSentence(event.target.value)
          }}
        />
        <IdeaAllowanceNote allowance={allowance} note={note} timeZone={timeZone} />
        <Button type="submit" className="w-fit" disabled={pending || short || over > 0 || !open}>
          <PendingLabel pending={pending} label={t('ask')} pendingLabel={t('asking')} />
        </Button>
      </form>
      {idea?.state === IDEA_STATE.Question && idea.question !== undefined && (
        <div role="group" aria-label={t('question')} className="grid gap-3">
          <p data-selectable>{idea.question.text}</p>
          <div className="flex flex-wrap gap-2">
            {idea.question.examples.map((example) => (
              <Button
                key={example}
                type="button"
                variant="outline"
                size="sm"
                className="h-auto whitespace-normal text-left"
                disabled={!open}
                onClick={() => {
                  setSentence(example)
                  void ask(example)
                }}
              >
                {example}
              </Button>
            ))}
          </div>
        </div>
      )}
      {idea?.state === IDEA_STATE.Language && (
        <div role="group" aria-label={t('whichLanguage')} className="grid gap-3">
          <p>{t('whichLanguage')}</p>
          <div className="flex flex-wrap gap-2">
            {offeredLanguages().map((language) => (
              <Button
                key={language}
                type="button"
                variant="outline"
                disabled={!open}
                onClick={() => void ask(idea.sentence, language)}
              >
                {t(`languages.${language}`)}
              </Button>
            ))}
          </div>
        </div>
      )}
      {idea?.state === IDEA_STATE.Refused && idea.refusal !== undefined && (
        <p role="alert">{refusals(idea.refusal.kind)}</p>
      )}
      {idea?.state === IDEA_STATE.Failed && <p role="alert">{t('failed')}</p>}
      {idea?.state === IDEA_STATE.Ready && idea.proposal !== undefined && (
        <ProposalForm
          key={idea.id}
          proposal={idea.proposal}
          botLimit={botLimit}
          timeZone={timeZone}
          runsTest={offersTest && testOpen(mode)}
          widerOpen={mode.wider}
          languageLocked={!open}
          onLanguage={(language) => void ask(idea.sentence, language)}
          onCreated={onCreated}
        />
      )}
      <FormFailure failure={failure} />
    </SettingsCard>
  )
}
