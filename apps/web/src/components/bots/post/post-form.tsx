'use client'

import type { Bot, ReaderLanguageCode } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { useChannelName } from '@/lib/bots/use-channel-name'
import { type JSX, useState } from 'react'
import { SelectField } from '@/components/account/select-field'
import { SaveBar } from '@/components/bots/save-bar'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { editorPath } from '@/lib/bots/bot-editors'
import { type PostDraft, postDraftOf, previewRequestOf, withPost } from '@/lib/bots/post-draft'
import { type PostProblems, postProblemsOf } from '@/lib/bots/post-problems'
import { useBotSave, useProblemFocus } from '@/lib/bots/use-bot-save'
import { RussiaHint } from '@/components/bots/russia-hint'
import { LookCard } from './look-card'
import { PreviewCard } from './preview-card'
import { TemplateCard } from './template-card'
import { usePostText } from './use-post-text'

/** How a bot's posts look: their language and topics, and the template of each channel beside the post it makes. */
export function PostForm({
  bot,
  timeZone,
  readerLanguages
}: {
  bot: Bot
  timeZone: string
  /** The languages of the bot's readers who get its posts, for its owner who may have readers; none for everyone else (task 27.4) */
  readerLanguages?: readonly ReaderLanguageCode[]
}): JSX.Element {
  const t = useTranslations('Bots.post')
  const nameOf = useChannelName()
  const [draft, setDraft] = useState<PostDraft>(() => postDraftOf(bot.configuration))
  const [problems, setProblems] = useState<PostProblems>({})
  const [shownId, setShownId] = useState(draft.destinations[0]?.id)
  const errorOf = usePostText(problems)
  const formRef = useProblemFocus(problems)
  const save = useBotSave(bot, {
    onSaved: (configuration) => {
      setDraft(postDraftOf(configuration))
    }
  })

  const change = (part: Partial<PostDraft>): void => {
    save.touch()
    setDraft((current) => ({ ...current, ...part }))
  }
  const shown = draft.destinations.find(({ id }) => id === shownId)

  return (
    <form
      ref={formRef}
      noValidate
      className="grid items-start gap-6 lg:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        save.touch()
        const changed = withPost(save.configuration, draft)
        const found = postProblemsOf(draft, changed)
        // The template with a wrong field is the one to show
        const wrong = draft.destinations.find(({ id }) =>
          Object.keys(found).some((field) => field.startsWith(`${id}/`))
        )
        if (wrong !== undefined && !Object.keys(found).some((field) => field.startsWith(`${String(shownId)}/`)))
          setShownId(wrong.id)
        setProblems(found)
        if (Object.keys(found).length === 0) save.save(changed)
      }}
    >
      <div className="grid min-w-0 gap-6">
        <LookCard
          draft={draft}
          errorOf={errorOf}
          onChange={change}
          {...(readerLanguages !== undefined && { readerLanguages })}
        />
        <RussiaHint
          botId={bot.id}
          language={draft.language}
          leavesOut={bot.configuration.sources.leaveOutRussia}
          timeZone={timeZone}
        />
        {draft.destinations.length > 1 && (
          <SelectField
            name="destination"
            label={t('channel')}
            value={shownId}
            onChange={(event) => {
              setShownId(event.target.value)
            }}
          >
            {draft.destinations.map(({ id, channel }) => (
              <option key={id} value={id}>
                {nameOf(channel)}
              </option>
            ))}
          </SelectField>
        )}
        {shown === undefined ? (
          <SettingsCard title={t('noChannel')} lead={t('noChannelLead')}>
            <Link
              href={editorPath(bot.id, 'channels')}
              className="tap-line w-fit font-medium underline underline-offset-4"
            >
              {t('addChannel')}
            </Link>
          </SettingsCard>
        ) : (
          <TemplateCard
            key={shown.id}
            destination={shown}
            language={draft.language}
            errorOf={errorOf}
            onChange={(template) => {
              change({
                destinations: draft.destinations.map((other) =>
                  other.id === shown.id ? { ...other, template } : other
                )
              })
            }}
          />
        )}
        <SaveBar save={save} refused={Object.keys(problems).length > 0} />
      </div>
      {shown !== undefined && (
        <div className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
          <PreviewCard request={previewRequestOf(save.configuration, draft, shown)} />
        </div>
      )}
    </form>
  )
}
