import type { LibrarySource } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { matchesSearch, tagsOf } from '@/lib/bots/library-search'
import { SourceFacts } from './source-facts'

function TagFilter({
  tags,
  chosen,
  onChoose
}: {
  tags: readonly string[]
  chosen: string | null
  onChoose: (tag: string | null) => void
}): JSX.Element | null {
  const t = useTranslations('Bots.sources.library')
  if (tags.length === 0) return null
  return (
    <div role="group" aria-label={t('tags')} className="flex flex-wrap gap-2">
      {tags.map((tag) => (
        <Button
          key={tag}
          size="sm"
          variant={tag === chosen ? 'default' : 'outline'}
          aria-pressed={tag === chosen}
          onClick={() => {
            onChoose(tag === chosen ? null : tag)
          }}
        >
          {tag}
        </Button>
      ))}
    </div>
  )
}

/** The library's sources that the user may see, searched by words and by a tag, each with the way to add it to the bot. */
export function LibraryCard({
  library,
  chosenIds,
  pending,
  onAdd
}: {
  library: readonly LibrarySource[]
  chosenIds: ReadonlySet<string>
  pending: boolean
  onAdd: (source: LibrarySource) => void
}): JSX.Element {
  const t = useTranslations('Bots.sources')
  const [words, setWords] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const found = library.filter((source) => matchesSearch(source, words, tag))
  return (
    <SettingsCard title={t('library.title')} lead={t('library.lead')}>
      {library.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('library.empty')}</p>
      ) : (
        <>
          <TextField
            name="search"
            type="search"
            label={t('library.search')}
            value={words}
            onChange={(event) => {
              setWords(event.target.value)
            }}
          />
          <TagFilter tags={tagsOf(library)} chosen={tag} onChoose={setTag} />
          {found.length === 0 && <p className="text-sm text-muted-foreground">{t('library.nothing')}</p>}
          <ul className="grid gap-4">
            {found.map((source) => (
              <li key={source.id} className="flex flex-wrap items-start justify-between gap-2">
                <SourceFacts
                  kind={source.kind}
                  name={source.name}
                  address={source.address}
                  marks={[
                    ...tagsOf([source]),
                    ...(source.own ? [t(`own.${source.own}`)] : []),
                    ...(source.dead ? [t('dead')] : [])
                  ]}
                />
                {chosenIds.has(source.id) ? (
                  <p className="text-sm text-muted-foreground">{t('library.added')}</p>
                ) : (
                  <Button
                    variant="outline"
                    disabled={pending}
                    aria-label={t('library.addName', { name: source.name })}
                    onClick={() => {
                      onAdd(source)
                    }}
                  >
                    {t('library.add')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </SettingsCard>
  )
}
