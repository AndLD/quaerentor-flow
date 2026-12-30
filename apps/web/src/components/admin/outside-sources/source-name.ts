import { useTranslations } from 'next-intl'

/** The name of a source in the page's language: the sources that have a name come from one list and are named in the messages, any other (a host) is shown as it is. */
export function useSourceName(): (id: string) => string {
  const t = useTranslations('AdminOutsideSources.names')
  return (id) => (t.has(id) ? t(id) : id)
}
