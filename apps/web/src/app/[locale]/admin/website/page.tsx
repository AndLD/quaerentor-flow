import { SITE_TEXT_SCOPE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { IntroVideosEditor } from '@/components/admin/website/intro-videos-editor'
import { SamplesEditor } from '@/components/admin/website/samples-editor'
import { QuestionsEditor } from '@/components/admin/website/questions-editor'
import { TestimonialsEditor } from '@/components/admin/website/testimonials-editor'
import { TextsEditor } from '@/components/admin/website/texts-editor'
import { adminPageAt } from '@/lib/admin/pages'
import { readIntroVideos, readSiteContent } from '@/lib/admin/read-admin'
import { editableSections, shippedQuestions } from '@/lib/site/editable-texts'
import { requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function WebsiteTitle(): JSX.Element {
  const t = useTranslations('Admin.websitePage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/**
 * The words of the website in the admin area (task 14.10): the landing page's texts, its questions and answers and its testimonials, and the
 * social project's page's texts, in both languages. What is not set shows the words the web app ships with.
 */
export default async function WebsitePage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/website'))
  const [content, videos] = await Promise.all([readSiteContent(), readIntroVideos()])
  return (
    <div className="mx-auto grid max-w-3xl gap-8">
      <WebsiteTitle />
      <TextsEditor
        scope={SITE_TEXT_SCOPE.Landing}
        sections={editableSections(SITE_TEXT_SCOPE.Landing)}
        set={content.landing.texts}
      />
      <IntroVideosEditor initial={videos} />
      <QuestionsEditor saved={content.landing.questions} shipped={shippedQuestions()} />
      <TestimonialsEditor saved={content.landing.testimonials} />
      <SamplesEditor hidden={content.landing.samplesHidden} />
      <TextsEditor
        scope={SITE_TEXT_SCOPE.SocialProject}
        sections={editableSections(SITE_TEXT_SCOPE.SocialProject)}
        set={content.socialProject.texts}
      />
    </div>
  )
}
