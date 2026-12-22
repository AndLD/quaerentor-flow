import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import type { GuideStep } from '@/lib/guide/steps'

/** What each step looks like in a picture: a few shapes that the step's text explains; the words of the picture are its message. */
const SHAPES: Readonly<Record<string, JSX.Element>> = {
  key: <path d="M20 40a14 14 0 1 1 13 14l-3 3h-5v5h-5v5H12V52z" />,
  digest: <path d="M10 18h44v28H34l-10 10V46H10z" />,
  'telegram-bot': <path d="M32 8v10M16 18h32v26H16zM24 30h4M36 30h4M24 56h16" />,
  channel: <path d="M8 30 52 10v44L8 38zM52 22h8v20h-8" />,
  post: <path d="M12 10h40v44H12zM20 22h24M20 32h24M20 42h14" />,
  schedule: <path d="M32 8a24 24 0 1 0 0 48 24 24 0 0 0 0-48zM32 18v15l10 6" />
}

/** The picture of a step, which tells its words to a reader who does not see it. */
function StepPicture({ id, label }: { id: string; label: string }): JSX.Element {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 64 64"
      className="h-16 w-16 text-muted-foreground"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {SHAPES[id]}
    </svg>
  )
}

/** What a step is, a picture of it, the very page of the other service, and why its check usually fails (task 21.6). */
export function StepHelp({ step }: { step: GuideStep }): JSX.Element {
  const t = useTranslations(`Guide.real.${step.id}`)
  const common = useTranslations('Guide.real')
  return (
    <SettingsCard title={t('title')} lead={t('what')}>
      <div className="flex items-center gap-4">
        <StepPicture id={step.id} label={t('picture')} />
        {step.link !== undefined && (
          <a
            href={step.link}
            target="_blank"
            rel="noreferrer"
            className="font-medium underline underline-offset-4 break-words"
          >
            {t('linkLabel')}
          </a>
        )}
      </div>
      <div className="grid gap-1">
        <p className="text-sm font-medium">{common('whyFails')}</p>
        <ul className="grid list-disc gap-1 pl-5 text-sm">
          {step.reasons.map((reason) => (
            <li key={reason}>{t(`reasons.${reason}`)}</li>
          ))}
        </ul>
      </div>
    </SettingsCard>
  )
}
