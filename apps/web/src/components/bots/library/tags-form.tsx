'use client'

import { type Bot, MAX_TAG_LENGTH, MAX_TAGS_OF_A_BOT } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { TextField } from '@/components/account/text-field'
import { SaveBar } from '@/components/bots/save-bar'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { TAG_PROBLEM, type TagProblem, suggestionsFor, withTag } from '@/lib/bots/library/tags-draft'
import { useBotSave } from '@/lib/bots/use-bot-save'

/** The tags in a bot's settings: the words that the bots library finds it by, with the tags that other public bots use suggested. */
export function TagsForm({ bot, suggested }: { bot: Bot; suggested: readonly string[] }): JSX.Element {
  const t = useTranslations('Bots.library.tags')
  const [tags, setTags] = useState<readonly string[]>(bot.configuration.tags)
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState<TagProblem | null>(null)
  const save = useBotSave(bot, {
    onSaved: (configuration) => {
      setTags(configuration.tags)
    }
  })

  const add = (word: string): void => {
    save.touch()
    const added = withTag(tags, word)
    if ('problem' in added) {
      setProblem(added.problem)
      return
    }
    setProblem(null)
    setTyped('')
    setTags(added.tags)
  }
  // A bot that has all the tags it may have is offered no more
  const shown = tags.length >= MAX_TAGS_OF_A_BOT ? [] : suggestionsFor(suggested, tags, typed)

  return (
    <form
      noValidate
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        save.touch()
        save.save({ ...save.configuration, tags: [...tags] })
      }}
    >
      <SettingsCard title={t('title')} lead={t('lead', { max: MAX_TAGS_OF_A_BOT })}>
        {tags.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label={t('current')}>
            {tags.map((tag) => (
              <li
                key={tag}
                className="flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 ps-3 pe-1 text-sm"
              >
                <span data-selectable className="wrap-anywhere">
                  {tag}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 rounded-full"
                  aria-label={t('remove', { tag })}
                  onClick={() => {
                    save.touch()
                    setTags(tags.filter((other) => other !== tag))
                  }}
                >
                  ×
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t('none')}</p>
        )}
        <TextField
          name="tag"
          label={t('label')}
          hint={t('hint', { length: MAX_TAG_LENGTH })}
          error={
            problem === null ? undefined : t(`problem.${problem}`, { max: MAX_TAGS_OF_A_BOT, length: MAX_TAG_LENGTH })
          }
          value={typed}
          maxLength={MAX_TAG_LENGTH + 10}
          disabled={tags.length >= MAX_TAGS_OF_A_BOT && problem !== TAG_PROBLEM.TooMany}
          onChange={(event) => {
            setProblem(null)
            setTyped(event.target.value)
          }}
          onKeyDown={(event) => {
            // Enter adds the tag; the settings are saved by the button below
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (typed.trim() !== '') add(typed)
          }}
          action={
            <Button
              type="button"
              variant="outline"
              disabled={typed.trim() === ''}
              onClick={() => {
                add(typed)
              }}
            >
              {t('add')}
            </Button>
          }
        />
        {shown.length > 0 && (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">{t('suggested')}</p>
            <ul className="flex flex-wrap gap-2">
              {shown.map((tag) => (
                <li key={tag}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      add(tag)
                    }}
                  >
                    + {tag}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </SettingsCard>
      <SaveBar save={save} refused={false} />
    </form>
  )
}
