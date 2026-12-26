import { z } from 'zod'
import file from '@/content/testimonials.json'

const text = z.string().trim().min(1)
/** Ukrainian and English are always written, each other language where it was: the lists that admins saved before it have none (I-91, 26.5). */
const perLanguage = z.object({
  uk: text,
  en: text,
  ru: text.optional(),
  fr: text.optional(),
  de: text.optional(),
  pl: text.optional()
})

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
