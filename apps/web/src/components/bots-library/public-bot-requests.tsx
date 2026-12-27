import type { PublicBot } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { weekdayList } from '@/lib/bots/weekdays'
import { Fold, Pair, TypedAddress } from './public-bot-fold'

type Settings = PublicBot['settings']
type FixedItem = Settings['topics'][number]['fixedItems'][number]

function Records({
  title,
  record
}: {
  title: string
  record: Readonly<Record<string, string>> | undefined
}): JSX.Element | null {
  const entries = Object.entries(record ?? {})
  if (entries.length === 0) return null
  return (
    <div className="grid gap-1">
      <p className="text-sm font-medium">{title}</p>
      <dl className="grid gap-1">
        {entries.map(([name, value]) => (
          <Pair key={name} name={name} value={<code className="font-mono text-sm break-all">{value}</code>} />
        ))}
      </dl>
    </div>
  )
}

/** The fields of an item and where each is read from. */
function Fields({ item }: { item: FixedItem }): JSX.Element {
  const t = useTranslations('PublicBot.settings.fixed')
  const kinds = useTranslations('Bots.items.fieldType')
  return (
    <div className="grid gap-1">
      <p className="text-sm font-medium">{t('fields')}</p>
      <ul className="grid gap-1 text-sm">
        {item.fields.map((field) => (
          <li key={field.name} className="break-words">
            <code className="font-mono">{field.name}</code> · {kinds(field.type)}
            {'path' in field && field.path !== undefined && (
              <>
                {' '}
                · <code className="font-mono break-all">{field.path}</code>
              </>
            )}
            {'selector' in field && field.selector !== undefined && (
              <>
                {' '}
                · <code className="font-mono break-all">{field.selector}</code>
              </>
            )}
            {'description' in field && <> · {field.description}</>}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** One fixed item of a topic, with its data requests as their author typed them, never a value of a secret. */
function FixedItem({ item }: { item: FixedItem }): JSX.Element {
  const t = useTranslations('PublicBot.settings.fixed')
  const locale = useLocale()
  return (
    <div className="grid gap-3 rounded-lg border p-3" data-testid="public-fixed-item">
      <p className="font-medium break-words">
        {item.emoji !== undefined && <span aria-hidden="true">{item.emoji} </span>}
        {item.kind === 'api' ? item.label : item.query}
      </p>
      <p className="text-sm break-words text-muted-foreground">{item.text}</p>
      {item.weekdays !== undefined && (
        <p className="text-sm">
          {t('weekdays', { count: item.weekdays.length, days: weekdayList(locale, item.weekdays) })}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t('position', { position: item.position })}</p>
      {item.kind === 'api' ? (
        <>
          <div className="grid gap-1">
            <p className="text-sm font-medium">{t('link')}</p>
            <TypedAddress address={item.link} />
          </div>
          {item.requests.map((request) => (
            <div key={request.id} className="grid gap-2 rounded-md bg-muted/40 p-3" data-testid="public-request">
              <p className="text-sm font-medium break-words">
                {request.method} · {request.id}
              </p>
              <TypedAddress address={request.url} />
              <Records title={t('query')} record={request.query} />
              <Records title={t('headers')} record={request.headers} />
              <Records title={t('body')} record={request.body} />
            </div>
          ))}
        </>
      ) : (
        <>
          <p className="text-sm break-words">{item.description}</p>
          {item.sources.length > 0 && (
            <p className="text-sm break-words">{t('sources', { sources: item.sources.join(', ') })}</p>
          )}
        </>
      )}
      <Fields item={item} />
    </div>
  )
}

/** The fixed items of every topic, folded: their requests may be long. */
export function PublicFixedItems({ topics }: { topics: Settings['topics'] }): JSX.Element | null {
  const t = useTranslations('PublicBot.settings.fixed')
  const items = topics.flatMap(({ name, fixedItems }) => fixedItems.map((item) => ({ topic: name, item })))
  if (items.length === 0) return null
  return (
    <Fold id="public-fixed-items" title={t('title', { count: items.length })}>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      <ul className="grid gap-3">
        {items.map(({ topic, item }) => (
          <li key={`${topic}-${item.id}`} className="grid gap-1">
            <p className="text-sm text-muted-foreground">{topic}</p>
            <FixedItem item={item} />
          </li>
        ))}
      </ul>
    </Fold>
  )
}

/** The secrets of the bot's requests by name, and the hosts that their values go to: a copy asks for each value, and fills in none. */
export function PublicSecrets({ secrets }: { secrets: Settings['secrets'] }): JSX.Element | null {
  const t = useTranslations('PublicBot.settings.secrets')
  if (secrets.length === 0) return null
  return (
    <Fold id="public-secrets" title={t('title', { count: secrets.length })}>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      <ul className="grid gap-2">
        {secrets.map(({ name, hosts }) => (
          <li key={name} className="text-sm break-words">
            <code className="font-mono">{name}</code> → {hosts.join(', ')}
          </li>
        ))}
      </ul>
    </Fold>
  )
}
