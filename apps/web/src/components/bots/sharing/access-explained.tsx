import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/**
 * What each access allows, said in plain words before the owner invites anyone (task 22.4): that a guest reads the settings whole, a key typed into an
 * address or a header of a request included; what a viewer sees; and that the runs of an editor use the owner's keys and count against the owner's plan. A manager's rights are said with the warning that they publish under the owner's name
 * and that what they give stays with the bot (task I-233).
 */
export function AccessExplained(): JSX.Element {
  const t = useTranslations('Sharing.window.access')
  return (
    <section aria-labelledby="share-access" className="grid gap-2 text-sm" data-testid="access-explained">
      <h3 id="share-access" className="font-medium">
        {t('title')}
      </h3>
      <ul className="grid list-disc gap-1 pl-5">
        <li>
          <strong>{t('viewer')}</strong> {t('viewerWhat')}
        </li>
        <li>
          <strong>{t('editor')}</strong> {t('editorWhat')}
        </li>
        <li>
          <strong>{t('manager')}</strong> {t('managerWhat')}
        </li>
      </ul>
      <p>{t('ownerKeeps')}</p>
      <p role="note" className="rounded-md border border-warning-text/40 p-2" data-testid="manager-publishes">
        {t('managerPublishes')}
      </p>
      <p>{t('managerGives')}</p>
      <p role="note" className="rounded-md border border-warning-text/40 p-2" data-testid="settings-whole">
        {t('settingsWhole')}
      </p>
    </section>
  )
}
