import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { inLanguage } from '@/lib/site/in-language'
import type { Testimonial } from '@/lib/site/testimonials'
import { localeOf } from '@/i18n/locales'
import { Section } from './section'
import { TestimonialSlider } from './testimonial-slider'

/** The testimonials section of the landing page (task 14.3): a slider of what people say, in the page's language; nothing while there are none. */
export function Testimonials({ entries }: { entries: readonly Testimonial[] }): JSX.Element | null {
  const t = useTranslations('Landing.testimonials')
  const locale = localeOf(useLocale())
  if (entries.length === 0) return null
  const quotes = entries.map((entry) => ({
    name: inLanguage(entry.name, locale),
    text: inLanguage(entry.text, locale),
    photo: entry.photo
  }))
  return (
    <Section id="testimonials" title={t('title')}>
      <TestimonialSlider quotes={quotes} />
    </Section>
  )
}
