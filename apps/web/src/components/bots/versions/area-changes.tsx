import { type AreaChange, type ChangeItem, CHANGE_ITEM_KEY } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { LOCALE_NAMES } from '@/i18n/locales'

/** One line of what a version removed or added, in words: the key names the line, the value is what the settings hold, and a code is put in words. */
function ChangeLine({ item }: { item: ChangeItem }): JSX.Element {
  const t = useTranslations('BotVersions')
  const value =
    item.key === CHANGE_ITEM_KEY.Language
      ? (Object.entries(LOCALE_NAMES).find(([code]) => code === item.value)?.[1] ?? item.value)
      : item.key === CHANGE_ITEM_KEY.ReviewAtEnd
        ? t(`code.atEnd.${item.value as 'drop' | 'publish'}`)
        : item.value
  return (
    <li className="wrap-anywhere" data-selectable>
      {item.private === true && item.value === '' ? t('privateHidden') : t(`item.${item.key}`, { value })}
      {item.private === true && item.value !== '' && <span className="text-muted-foreground"> ({t('private')})</span>}
      {item.more === true && <span className="block text-xs text-muted-foreground">{t('more')}</span>}
    </li>
  )
}

function Lines({ title, items }: { title: string; items: readonly ChangeItem[] }): JSX.Element {
  const t = useTranslations('BotVersions')
  return (
    <div className="grid gap-1">
      <h4 className="text-sm font-medium">{title}</h4>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <ul className="grid list-disc gap-1 ps-5 text-sm">
          {items.map((item, index) => (
            <ChangeLine key={`${item.key}:${item.value}:${String(index)}`} item={item} />
          ))}
        </ul>
      )}
    </div>
  )
}

/** What each place that a version changed was before it and is after it. A place whose lines are not kept (the name, the public page) says so. */
export function AreaChanges({ changes }: { changes: readonly AreaChange[] }): JSX.Element {
  const t = useTranslations('BotVersions')
  return (
    <div className="grid gap-4" data-testid="version-changes">
      {changes.map(({ area, removed, added, reordered }) => (
        <section key={area} className="grid gap-2 rounded-lg border p-3" data-testid={`version-change-${area}`}>
          <h3 className="font-medium">{t(`area.${area}`)}</h3>
          {removed.length === 0 && added.length === 0 ? (
            <p className="text-sm text-muted-foreground">{reordered === true ? t('reordered') : t('noLines')}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Lines title={t('before')} items={removed} />
              <Lines title={t('after')} items={added} />
            </div>
          )}
          {reordered === true && (removed.length > 0 || added.length > 0) && (
            <p className="text-sm text-muted-foreground">{t('reordered')}</p>
          )}
        </section>
      ))}
    </div>
  )
}
