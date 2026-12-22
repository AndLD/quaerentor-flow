import { LEGAL_VERSIONS, type LegalDocument, type LegalOwner } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import type { LegalContent } from '@/lib/legal/legal-content'

/** Who answers for the service, as the deployment names them (the postal address only when it sets one); or the line that the service is not open yet. */
function Owner({ owner }: { owner: LegalOwner | null }): JSX.Element {
  const t = useTranslations('Legal.owner')
  if (owner === null) {
    return (
      <p role="status" className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        {t('notOpen')}
      </p>
    )
  }
  return (
    <Card>
      <CardHeader>
        <h2 className="text-base font-semibold">{t('title')}</h2>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-1 text-sm sm:grid-cols-[max-content_1fr] sm:gap-x-4">
          <dt className="text-muted-foreground">{t('name')}</dt>
          <dd className="break-words">{owner.name}</dd>
          {owner.address === null ? null : (
            <>
              <dt className="text-muted-foreground">{t('address')}</dt>
              <dd className="break-words">{owner.address}</dd>
            </>
          )}
          <dt className="text-muted-foreground">{t('email')}</dt>
          <dd className="break-words">
            <a href={`mailto:${owner.email}`} className="underline underline-offset-4">
              {owner.email}
            </a>
          </dd>
        </dl>
      </CardContent>
    </Card>
  )
}

/**
 * A legal page (task 14.5): who answers for the service, the text in the page's language and the version in force. The text is a draft for the
 * owner to read; it says so, and never that a lawyer has checked it.
 */
export function LegalPage({
  document,
  content,
  owner
}: {
  document: LegalDocument
  content: LegalContent
  owner: LegalOwner | null
}): JSX.Element {
  const t = useTranslations('Legal')
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl sm:text-4xl">{content.title}</h1>
        <p className="text-sm text-muted-foreground">{t('version', { version: LEGAL_VERSIONS[document] })}</p>
        <p className="text-muted-foreground">{content.lead}</p>
      </header>
      <Owner owner={owner} />
      <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t('draft')}</p>
      {content.sections.map((section) => (
        <section key={section.heading} className="flex flex-col gap-3">
          <h2 className="text-xl">{section.heading}</h2>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {section.items === undefined ? null : (
            <ul className="flex list-disc flex-col gap-2 pl-6">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </article>
  )
}
