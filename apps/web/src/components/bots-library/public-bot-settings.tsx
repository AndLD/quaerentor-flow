import type { PublicBot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Fold, TypedAddress } from './public-bot-fold'
import { PublicFixedItems, PublicSecrets } from './public-bot-requests'
import { PublicSearchSources } from './public-bot-sources'

type Settings = PublicBot['settings']
type Template = Settings['templates'][number]['template']
type Line = Template['header']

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

/** What a public bot gathers, when it posts, how its posts look, its data requests and the sources it reads, laid out to be read and not as a form; the long parts are folded. */
export function PublicBotSettings({ settings }: { settings: Settings }): JSX.Element {
  const t = useTranslations('PublicBot.settings')
  const {
    gathers,
    topics,
    include,
    exclude,
    languageNotes,
    schedule,
    templates,
    sources,
    lookBackHours,
    itemLimit,
    retention
  } = settings
  // Two destinations of one network with one template are one layout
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
                  {topic.itemLimit !== undefined && (
                    <p className="text-sm text-muted-foreground">{t('topicLimit', { count: topic.itemLimit })}</p>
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
      <div className="grid gap-1" data-testid="public-limits">
        <h3 className="font-medium">{t('limits.title')}</h3>
        <p>{t('limits.lookBack', { hours: lookBackHours })}</p>
        <p>{t('limits.items', { count: itemLimit })}</p>
        <p>{retention.enabled ? t('limits.retention', { days: retention.days }) : t('limits.noRetention')}</p>
      </div>
      {exclude.length > 0 && (
        <Fold id="public-exclusions" title={t('exclusions', { count: exclude.length })}>
          {exclude.map((group, index) => (
            <div key={`${group.group}-${String(index)}`} className="grid gap-1">
              <p className="text-sm font-medium break-words">{group.group}</p>
              <Chips words={group.words} />
            </div>
          ))}
        </Fold>
      )}
      {languageNotes.length > 0 && (
        <Fold id="public-notes" title={t('notes', { count: languageNotes.length })}>
          <ul className="grid gap-2">
            {languageNotes.map((note, index) => (
              <li key={`${note}-${String(index)}`} className="break-words whitespace-pre-line">
                {note}
              </li>
            ))}
          </ul>
        </Fold>
      )}
      <PublicFixedItems topics={topics} />
      <PublicSecrets secrets={settings.secrets} />
      {layouts.length > 0 && (
        <div className="grid gap-3">
          <div className="grid gap-1">
            <h3 className="font-medium">{t('layout')}</h3>
            <p className="text-sm text-muted-foreground">{t('layoutNote')}</p>
          </div>
          {layouts.map(({ network, template }, index) => (
            <Fold key={index} id="public-template" title={t(`network.${network}`)}>
              <dl className="grid gap-2">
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
                        {line.prompt !== undefined && (
                          <span className="mt-1 block text-sm break-words whitespace-pre-line text-muted-foreground">
                            {t('footerPrompt', { prompt: line.prompt, fallback: line.fallback ?? '' })}
                          </span>
                        )}
                      </dd>
                    </div>
                  ))}
                {template.media !== undefined && (
                  <p className="text-sm text-muted-foreground">
                    {t('withMedia', { kind: template.media.kind })} <TypedAddress address={template.media.url} />
                  </p>
                )}
              </dl>
            </Fold>
          ))}
        </div>
      )}
      <PublicSearchSources settings={settings} />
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
