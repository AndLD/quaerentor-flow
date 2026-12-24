import type { PublicBot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

type Settings = PublicBot['settings']
type Line = Settings['templates'][number]['header']

const LINES = ['header', 'subheader', 'summary', 'topic', 'topicNote', 'topicPart'] as const

/** A line of a template as the post writes it: its style, and the words as they are. */
function StyledLine({ line }: { line: Line }): JSX.Element {
  const classes = [
    line.style === 'bold' && 'font-bold',
    line.style === 'italic' && 'italic',
    line.style === 'underline' && 'underline',
    line.style === 'spoiler' && 'rounded bg-accent px-1',
    line.upperCase === true && 'uppercase'
  ]
    .filter(Boolean)
    .join(' ')
  return <span className={`break-words whitespace-pre-line ${classes}`}>{line.text}</span>
}

function Chips({ words }: { words: readonly string[] }): JSX.Element {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {words.map((word, index) => (
        <li key={`${word}-${String(index)}`} className="rounded-full border px-2.5 py-0.5 text-sm break-words">
          {word}
        </li>
      ))}
    </ul>
  )
}

/** What a public bot gathers, when it posts, how its posts look and the library's sources it reads, laid out to be read and not as a form. */
export function PublicBotSettings({ settings }: { settings: Settings }): JSX.Element {
  const t = useTranslations('PublicBot.settings')
  const { gathers, topics, include, schedule, templates, sources } = settings
  // Two destinations with one template are one layout
  const layouts = templates.filter(
    (each, index) => templates.findIndex((other) => JSON.stringify(other) === JSON.stringify(each)) === index
  )
  return (
    <section aria-labelledby="public-bot-settings" className="grid gap-6" data-testid="public-bot-settings">
      <div className="grid gap-1">
        <h2 id="public-bot-settings" className="text-xl font-semibold">
          {t('title')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('lead')}</p>
      </div>
      {gathers !== '' && (
        <div className="grid gap-1">
          <h3 className="font-medium">{t('gathers')}</h3>
          <p className="break-words whitespace-pre-line">{gathers}</p>
        </div>
      )}
      {topics.length > 0 && (
        <div className="grid gap-3">
          <h3 className="font-medium">{t('topics')}</h3>
          <ul className="grid gap-3">
            {topics.map((topic) => {
              const rules = include.filter((rule) => rule.topicId === topic.id)
              return (
                <li key={topic.id} className="grid gap-2 rounded-lg border p-4">
                  <p className="font-medium break-words">
                    {topic.icon !== undefined && <span aria-hidden="true">{topic.icon} </span>}
                    {topic.name}
                  </p>
                  {topic.note !== undefined && (
                    <p className="text-sm break-words text-muted-foreground">{topic.note}</p>
                  )}
                  {topic.parts.length > 0 && (
                    <div className="grid gap-1">
                      <p className="text-sm text-muted-foreground">{t('parts')}</p>
                      <Chips words={topic.parts.map(({ name }) => name)} />
                    </div>
                  )}
                  {rules.map((rule, index) => (
                    <div key={`${rule.partId ?? ''}-${String(index)}`} className="grid gap-2">
                      {rule.partId !== undefined && (
                        <p className="text-sm font-medium break-words">
                          {topic.parts.find(({ id }) => id === rule.partId)?.name}
                        </p>
                      )}
                      {rule.words.length > 0 && (
                        <div className="grid gap-1">
                          <p className="text-sm text-muted-foreground">{t('words')}</p>
                          <Chips words={rule.words} />
                        </div>
                      )}
                      {rule.queries.length > 0 && (
                        <div className="grid gap-1">
                          <p className="text-sm text-muted-foreground">{t('queries')}</p>
                          <Chips words={rule.queries} />
                        </div>
                      )}
                    </div>
                  ))}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <div className="grid gap-1">
        <h3 className="font-medium">{t('schedule')}</h3>
        <p>{t('scheduleText', { times: schedule.times.join(', '), timeZone: schedule.timeZone })}</p>
      </div>
      {layouts.length > 0 && (
        <div className="grid gap-3">
          <div className="grid gap-1">
            <h3 className="font-medium">{t('layout')}</h3>
            <p className="text-sm text-muted-foreground">{t('layoutNote')}</p>
          </div>
          {layouts.map((template, index) => (
            <dl key={index} className="grid gap-2 rounded-lg border p-4">
              {LINES.flatMap((name) => {
                const line = template[name]
                return line === undefined || line.text === ''
                  ? []
                  : [
                      <div key={name} className="grid gap-0.5">
                        <dt className="text-sm text-muted-foreground">{t(`line.${name}`)}</dt>
                        <dd>
                          <StyledLine line={line} />
                        </dd>
                      </div>
                    ]
              })}
              <div className="grid gap-0.5">
                <dt className="text-sm text-muted-foreground">{t('line.item')}</dt>
                <dd>
                  {template.item.emoji !== undefined && <span aria-hidden="true">{template.item.emoji} </span>}
                  <StyledLine line={template.item} />
                </dd>
              </div>
              {template.footer
                .filter((line) => line.text !== '')
                .map((line, position) => (
                  <div key={position} className="grid gap-0.5">
                    <dt className="text-sm text-muted-foreground">{t('line.footer')}</dt>
                    <dd>
                      <StyledLine line={line} />
                    </dd>
                  </div>
                ))}
              {template.media !== undefined && (
                <p className="text-sm text-muted-foreground">{t('withMedia', { kind: template.media.kind })}</p>
              )}
            </dl>
          ))}
        </div>
      )}
      <div className="grid gap-2">
        <h3 className="font-medium">{t('sources')}</h3>
        {sources.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('sourcesNone')}</p>
        ) : (
          <ul className="grid gap-2">
            {sources.map((source, index) => (
              <li key={`${source.address}-${String(index)}`} className="grid gap-0.5 rounded-lg border p-3">
                <p className="font-medium break-words">{source.name}</p>
                <p className="text-sm break-all text-muted-foreground">
                  {t(`kind.${source.kind}`)} · {source.address}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
