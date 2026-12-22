import { z } from 'zod'
import { LOCALES } from '@/i18n/locales'
import file from '@/content/testimonials.json'

const text = z.string().trim().min(1)
const perLanguage = z.object(
  Object.fromEntries(LOCALES.map((locale) => [locale, text])) as Record<(typeof LOCALES)[number], typeof text>
)

/** A testimonial: who said it and what, in each language, and the person's photo as a path under `public/`, by habit `/testimonials/<file>` (none: the initial shows). */
const testimonialSchema = z.object({
  name: perLanguage,
  text: perLanguage,
  photo: z
    .string()
    .regex(/^(\/[\w.-]+)+$/)
    .optional()
})

export type Testimonial = z.infer<typeof testimonialSchema>

/** Checks the content file's data; a malformed entry fails the build and the unit test, never the page. */
export function parseTestimonials(raw: unknown): readonly Testimonial[] {
  return z.array(testimonialSchema).parse(raw)
}

/**
 * The testimonials of the landing page: the content of `src/content/testimonials.json`, which a pull request edits (an entry with the name
 * and the text in each language, and a photo under `public/testimonials/`). While it is empty the page shows no section.
 */
export const TESTIMONIALS: readonly Testimonial[] = parseTestimonials(file)
