import { PERMISSION } from '@quaerentor/contracts'
import type { LimitPreset, Permission, ServiceDefaults, StarterSets, TestLimits } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { LimitsForm } from '@/components/admin/service/limits-form'
import { Link } from '@/i18n/navigation'
import { KeptElsewhere } from './kept-elsewhere'
import { NewBotSearchForm } from './new-bot-search-form'
import { PlanLimitsForm } from './plan-limits-form'
import { PresetsSection } from './presets-section'
import { ScheduleDefaultForm } from './schedule-default-form'
import { ScrollToSection } from './scroll-to-section'
import { StarterSetsSection } from './starter-sets-section'

/**
 * What the server read for the page, each part for the admin who may change it and none for another: a part that is null is not shown, and its
 * route was not asked.
 */
export interface DefaultsParts {
  /** The schedule and the search services of a new bot, and the limits of the plans (`defaults.manage`). */
  readonly defaults: ServiceDefaults | null
  /** The starter set of sources of each language (`defaults.manage`, 28.9). */
  readonly starterSets?: StarterSets | null
  /** The presets of limits (`users.limits`). */
  readonly presets: readonly LimitPreset[] | null
  /** The limits of the test mode (`defaults.manage`, and the dashboard's route that reads them: `dashboard.view`). */
  readonly testLimits: TestLimits | null
}

/** The section "New bots": what a bot starts with when it is made: the schedule, the search services (28.7) and the starter sets of sources (28.9). */
function NewBotsSection({
  defaults,
  starterSets
}: {
  defaults: ServiceDefaults
  starterSets: StarterSets | null
}): JSX.Element {
  const t = useTranslations('AdminDefaults.newBots')
  return (
    <section id="new-bots" aria-labelledby="defaults-new-bots" className="grid scroll-mt-4 gap-4">
      <h2 id="defaults-new-bots" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-muted-foreground">{t('lead')}</p>
      <ScheduleDefaultForm times={defaults.schedule.times} />
      <NewBotSearchForm search={defaults.newBotSearch} />
      {starterSets !== null && <StarterSetsSection first={starterSets} />}
    </section>
  )
}

/** The section "Plans and presets": the limits of each plan (`defaults.manage`) and the presets of limits (`users.limits`), each by its own anchor. */
function PlansSection({ parts }: { parts: DefaultsParts }): JSX.Element {
  const t = useTranslations('AdminDefaults')
  const names = useTranslations('Limits.plans')
  const { defaults, presets } = parts
  return (
    <section aria-labelledby="defaults-plans-and-presets" className="grid gap-6">
      <h2 id="defaults-plans-and-presets" className="text-xl font-semibold">
        {t('plansAndPresets.title')}
      </h2>
      {defaults !== null && (
        <section id="plans" aria-labelledby="defaults-plans" className="grid scroll-mt-4 gap-4">
          <h3 id="defaults-plans" className="text-base font-semibold">
            {t('plans.title')}
          </h3>
          <p className="text-muted-foreground">{t('plans.lead')}</p>
          {defaults.plans.map(({ id, limits }) => (
            <PlanLimitsForm key={id} id={id} name={names.has(id) ? names(id) : id} limits={limits} />
          ))}
        </section>
      )}
      {presets !== null && <PresetsSection first={presets} />}
    </section>
  )
}

/** The section "Free tests": the limits of the test mode, which were on the dashboard; what the tests have used stays there (I-241). */
function FreeTestsSection({ limits, opensDashboard }: { limits: TestLimits; opensDashboard: boolean }): JSX.Element {
  const t = useTranslations('AdminDefaults.freeTests')
  return (
    <section id="free-tests" aria-labelledby="defaults-free-tests" className="grid scroll-mt-4 gap-4">
      <h2 id="defaults-free-tests" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-muted-foreground">{t('lead')}</p>
      <LimitsForm limits={limits} />
      {opensDashboard && (
        <p className="text-sm">
          {t('usedBefore')}{' '}
          <Link href="/admin/dashboard" className="font-medium underline underline-offset-4">
            {t('usedLink')}
          </Link>
        </p>
      )}
    </section>
  )
}

/**
 * The defaults of the service (tasks 13.14, 21.7 and 13.19, put together by I-241): what a new bot starts with, the limits of the plans and the
 * presets of limits, and the limits of the free tests, each section by an address of its own, then links to the settings that are kept elsewhere.
 * `holds` are the permissions of the admin; a section shows when its data was read, which the page did for who may change it.
 */
export function DefaultsPanel({ parts, holds }: { parts: DefaultsParts; holds: readonly Permission[] }): JSX.Element {
  const { defaults, presets, testLimits, starterSets = null } = parts
  return (
    <div className="grid gap-10">
      <ScrollToSection />
      {defaults !== null && <NewBotsSection defaults={defaults} starterSets={starterSets} />}
      {(defaults !== null || presets !== null) && <PlansSection parts={parts} />}
      {testLimits !== null && (
        <FreeTestsSection limits={testLimits} opensDashboard={holds.includes(PERMISSION.DashboardView)} />
      )}
      <KeptElsewhere holds={holds} />
    </div>
  )
}
