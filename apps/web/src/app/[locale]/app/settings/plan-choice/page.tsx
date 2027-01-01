import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { PlanChoiceForm } from '@/components/plans/plan-choice-form'
import { Link } from '@/i18n/navigation'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'
import { AREA_PATH, SETTINGS_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The head of the page: an async page cannot use `useTranslations`. */
function PlanChoiceHead(): JSX.Element {
  const t = useTranslations('PlanChoice')
  return (
    <div className="grid gap-2">
      <Link href={SETTINGS_PATH} className="tap-line w-fit text-sm underline underline-offset-4">
        {t('back')}
      </Link>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
    </div>
  )
}

/** What stays active after the plan shrank (task 17.9): the page the notice of the service leads to, and the page of billing once it is built. */
export default async function PlanChoicePage({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const api = await createServerApi()
  const choice = await answerOf(await api.GET('/billing/plan-choice'), 'what stays active')
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <PlanChoiceHead />
      <PlanChoiceForm choice={choice} />
    </div>
  )
}
