import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import type { Testimonial } from '@/lib/site/testimonials'
import { Section } from './section'
import { TestimonialSlider } from './testimonial-slider'

/** The testimonials section of the landing page (task 14.3): a slider of what people say, in the page's language; nothing while there are none. */
export function Testimonials({ entries }: { entries: readonly Testimonial[] }): JSX.Element | null {
  const t = useTranslations('Landing.testimonials')
  const locale = useLocale() === 'uk' ? 'uk' : 'en'
  if (entries.length === 0) return null
  const quotes = entries.map((entry) => ({ name: entry.name[locale], text: entry.text[locale], photo: entry.photo }))
  return (
    <Section id="testimonials" title={t('title')}>
      <TestimonialSlider quotes={quotes} />
    </Section>
  )
}
