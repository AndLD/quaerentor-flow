import {
  CONTENT_ACCESS,
  CONTENT_KEY,
  type ContentAccessKind,
  CUSTOM_PLAN_ID,
  type LandingSample,
  type PublicBotCard,
  type SignUpStatus
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SupportLink } from '@/components/support/support-link'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader } from '@/components/ui/card'
import { BotCard } from '@/components/bots-library/bot-card'
import { Link } from '@/i18n/navigation'
import { contentPathOf } from '@/lib/site/content-catalog'
import {
  EXAMPLE_SUBJECTS,
  FEATURES,
  HOW_STEPS,
  hasExamples,
  LANDING_PLANS,
  QUESTIONS,
  SITE_PATH
} from '@/lib/site/pages'
import type { LandingVideo } from '@/lib/site/intro-video'
import type { QuestionText } from '@/lib/site/landing-lists'
import type { Testimonial } from '@/lib/site/testimonials'
import { Intro } from './intro'
import { ExamplePost } from './example-post'
import { JoinButton } from './join-button'
import { Section } from './section'
import { Testimonials } from './testimonials'

/** A titled card with a text: a step, an example, a feature or a plan. */
function Tile({ title, text }: { title: string; text: string }): JSX.Element {
  return (
    <Card className="h-full gap-2 py-5">
      <CardHeader>
        <h3 className="text-lg font-semibold">{title}</h3>
        <CardDescription>{text}</CardDescription>
      </CardHeader>
    </Card>
  )
}

/**
 * The landing page (task 14.1), in the order of the product's website: the promise with the place of the intro video, how it works,
 * the examples (real bots that an admin marked, then the samples written by hand that are not hidden: task 25.8; the section is not on the page with neither), the features, the testimonials (14.3; hidden while their file is empty), the plans, the questions and the links to the
 * documentation and the social project. "Support us" (14.8) closes it while its address is set. The links to the legal pages are the footer of every page (14.5).
 */
export function Landing({
  status,
  supportUrl,
  socialProject,
  botsLibrary,
  bots,
  samplesHidden,
  questions,
  testimonials,
  introVideo = null,
  contactSalesShown = false
}: {
  status: SignUpStatus
  /** Whether an admin shows the card "Contact sales" (task 17.10): while it is hidden, the plans of the page are the other three. */
  contactSalesShown?: boolean
  supportUrl: string | null
  /** The questions and answers that an admin set (task 14.10), in the page's language; none: the shipped ones. */
  questions: readonly QuestionText[] | null
  /** The testimonials to show, those of the file or those that an admin set; the section is not on the page while there are none. */
  testimonials: readonly Testimonial[]
  /** How the visitor may open the social project's page: none while it is hidden from them, whose card is then not there at all. */
  socialProject: ContentAccessKind | null
  /** How the visitor may open the bots library: none while it is hidden from them, whose card is then not there at all (task 25.3). */
  botsLibrary: ContentAccessKind | null
  /** The real bots that an admin marked for this page, in their order; empty while the library is hidden from the visitor (task 25.8). */
  bots: readonly PublicBotCard[]
  /** The samples written by hand that an admin hid (task 25.8). */
  samplesHidden: readonly LandingSample[]
  /** The intro video that the page's language shows (I-166); none: the figure shows its picture. */
  introVideo?: LandingVideo | null
}): JSX.Element {
  const site = useTranslations('Site')
  const t = useTranslations('Landing')
  const support = useTranslations('Support')
  const hidden = useTranslations('HiddenContent')
  const samples = EXAMPLE_SUBJECTS.filter((subject) => !samplesHidden.includes(subject))
  const shipped = QUESTIONS.map((id) => ({
    question: t(`questions.${id}.question`),
    answer: t(`questions.${id}.answer`)
  }))
  return (
    <div className="flex flex-col gap-16">
      <section className="flex flex-col items-center gap-6 text-center">
        <h1 className="text-brand text-4xl sm:text-5xl">{site('title')}</h1>
        <p className="max-w-2xl text-lg text-muted-foreground">{site('lead')}</p>
        <JoinButton status={status} />
        <Intro video={introVideo} />
      </section>

      <Section id="how" title={t('how.title')}>
        <ol className="grid gap-4 sm:grid-cols-3">
          {HOW_STEPS.map((step, index) => (
            <li key={step}>
              <Tile title={`${String(index + 1)}. ${t(`how.${step}.title`)}`} text={t(`how.${step}.text`)} />
            </li>
          ))}
        </ol>
      </Section>

      {hasExamples(bots.length, samplesHidden) && (
        <Section id="examples" title={t('examples.title')} lead={t('examples.lead')}>
          {bots.length > 0 && (
            <div className="flex flex-col gap-4" data-testid="landing-bots">
              {samples.length > 0 && <h3 className="text-xl font-semibold">{t('examples.botsTitle')}</h3>}
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {bots.map((bot) => (
                  <li key={bot.id} className="min-w-0">
                    <BotCard bot={bot} />
                  </li>
                ))}
              </ul>
              {botsLibrary === CONTENT_ACCESS.Preview && (
                <p className="text-sm font-medium" data-testid="hidden-content-tag">
                  {hidden('tag')}
                </p>
              )}
              <Link
                href={contentPathOf(CONTENT_KEY.BotsLibrary)}
                className="w-fit underline underline-offset-4"
                data-testid="landing-bots-all"
              >
                {t('examples.allBots')}
              </Link>
            </div>
          )}
          {samples.length > 0 && (
            <div className="flex flex-col gap-4" data-testid="landing-samples">
              {bots.length > 0 && <h3 className="text-xl font-semibold">{t('examples.samplesTitle')}</h3>}
              <ul className="grid gap-4 lg:grid-cols-3">
                {samples.map((subject) => (
                  <li key={subject} className="flex min-w-0 flex-col gap-3">
                    <Tile title={t(`examples.${subject}.title`)} text={t(`examples.${subject}.text`)} />
                    <ExamplePost subject={subject} signUpOpen={status.open} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>
      )}

      <Section id="features" title={t('features.title')}>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <li key={feature}>
              <Tile title={t(`features.${feature}.title`)} text={t(`features.${feature}.text`)} />
            </li>
          ))}
        </ul>
      </Section>

      <Testimonials entries={testimonials} />

      <Section id="plans" title={t('plans.title')} lead={t('plans.lead')}>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {LANDING_PLANS.filter((plan) => plan !== CUSTOM_PLAN_ID || contactSalesShown).map((plan) => (
            <li key={plan}>
              <Tile title={t(`plans.${plan}.title`)} text={t(`plans.${plan}.text`)} />
            </li>
          ))}
        </ul>
        <Link href={SITE_PATH.Plans} className="w-fit underline underline-offset-4">
          {t('plans.seeAll')}
        </Link>
      </Section>

      <Section id="questions" title={t('questions.title')}>
        <div className="flex flex-col gap-2">
          {(questions ?? shipped).map(({ question, answer }, index) => (
            <details key={index} className="rounded-lg border px-4 py-3">
              <summary className="min-h-6 cursor-pointer font-medium">{question}</summary>
              <p className="pt-2 text-muted-foreground">{answer}</p>
            </details>
          ))}
        </div>
      </Section>

      <Section id="more" title={t('more.title')}>
        <ul className="grid gap-4 sm:grid-cols-2">
          <li>
            <Link href={SITE_PATH.Docs} className="block rounded-lg border p-5 underline-offset-4 hover:underline">
              <span className="block text-lg font-semibold">{t('more.docs.title')}</span>
              <span className="block text-sm text-muted-foreground">{t('more.docs.text')}</span>
            </Link>
          </li>
          {botsLibrary !== null && (
            <li>
              <Link
                href={contentPathOf(CONTENT_KEY.BotsLibrary)}
                className="block rounded-lg border p-5 underline-offset-4 hover:underline"
              >
                <span className="block text-lg font-semibold">{t('more.library.title')}</span>
                <span className="block text-sm text-muted-foreground">{t('more.library.text')}</span>
                {botsLibrary === CONTENT_ACCESS.Preview && (
                  <span className="mt-2 block text-sm font-medium" data-testid="hidden-content-tag">
                    {hidden('tag')}
                  </span>
                )}
              </Link>
            </li>
          )}
          {socialProject !== null && (
            <li>
              <Link
                href={contentPathOf(CONTENT_KEY.SocialProject)}
                className="block rounded-lg border p-5 underline-offset-4 hover:underline"
              >
                <span className="block text-lg font-semibold">{t('more.social.title')}</span>
                <span className="block text-sm text-muted-foreground">{t('more.social.text')}</span>
                {socialProject === CONTENT_ACCESS.Preview && (
                  <span className="mt-2 block text-sm font-medium" data-testid="hidden-content-tag">
                    {hidden('tag')}
                  </span>
                )}
              </Link>
            </li>
          )}
        </ul>
      </Section>

      {supportUrl === null ? null : (
        <Section id="support" title={support('title')} lead={support('lead')}>
          <Button asChild variant="outline">
            <SupportLink url={supportUrl} />
          </Button>
        </Section>
      )}
    </div>
  )
}
